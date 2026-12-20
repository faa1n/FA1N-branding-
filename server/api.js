// JSON API under /api. Every write needs the same-origin header (see security.js) and most need a session.
import express from 'express';
import multer from 'multer';
import { config } from './config.js';
import {
  endSession,
  hashPassword,
  isAdmin,
  isConfirmed,
  requireConfirmed,
  requireUser,
  spendPasswordTime,
  startSession,
  verifyPassword,
} from './auth.js';
import { checkEmailAddress } from './emailcheck.js';
import { googleEnabled } from './google.js';
import { mailEnabled, sendEmailConfirmation, sendPasswordReset } from './mail.js';
import { removeImage, sameShape, sniffImage, storeImage } from './images.js';
import { cleanLinks, parseLinks } from './links.js';
import { authorOf, findActiveUser, findVisibleWork, mePayload, profilePayload, workPayload } from './payloads.js';
import { hit, rateLimit, sameOriginGuard } from './security.js';
import { analyticsName, turnstileEnabled, verifyHuman } from './thirdparty.js';
import {
  checkPassword,
  checkUsername,
  cleanLine,
  cleanText,
  cleanWebsite,
  fail,
  newId,
  newToken,
  normalizeEmail,
  sha256,
} from './util.js';

const HOUR = 3600 * 1000;

export function createApi({ repo }) {
  const api = express.Router();
  api.use(express.json({ limit: '64kb' }));
  api.use(sameOriginGuard);

  const signedIn = (req, res, next) => {
    requireUser(req);
    next();
  };

  const memory = multer.memoryStorage();
  const workUpload = multer({
    storage: memory,
    limits: { fileSize: config.limits.originalBytes, files: 4, fields: 12, fieldSize: 8 * 1024, parts: 20 },
  }).fields([
    { name: 'original', maxCount: 1 },
    { name: 'display', maxCount: 1 },
    { name: 'thumb', maxCount: 1 },
    { name: 'small', maxCount: 1 },
  ]);
  const avatarUpload = multer({
    storage: memory,
    limits: { fileSize: config.limits.avatarBytes, files: 1, fields: 4, parts: 6 },
  }).single('avatar');

  const author = (u) => authorOf(repo, u);
  const meDto = (u) => mePayload(repo, u);
  const activeUserByName = (name) => findActiveUser(repo, name);
  const visibleWork = (id) => findVisibleWork(repo, id);

  // Sends a fresh confirmation link to the account's current address (when the site asks for confirmation).
  function sendConfirmation(user) {
    if (!config.verifyEmail || user.email_verified_at) return;
    const token = newToken(32);
    repo.insertConfirmation(sha256(token), user.id, user.email, Date.now() + 3 * 24 * HOUR);
    const link = `${config.publicUrl}/confirm-email?token=${token}`;
    // Not awaited: a slow mail server must not hold up sign-up.
    sendEmailConfirmation(user, link).catch((err) => console.error('[mail] e-mail confirmation failed:', err.message));
  }

  // ───────────── Site ─────────────

  api.get('/config', (req, res) => {
    res.json({
      siteName: config.siteName,
      siteSign: config.siteSign,
      allowSignups: config.allowSignups,
      emailEnabled: mailEnabled(),
      confirmEmail: config.verifyEmail,
      turnstile: turnstileEnabled() ? config.turnstile.siteKey : null,
      google: googleEnabled(),
      analytics: analyticsName() || null,
    });
  });

  // ───────────── Accounts ─────────────

  api.get('/auth/me', (req, res) => {
    res.json({ user: req.user ? meDto(req.user) : null });
  });

  // Per-IP limits stay generous: on mobile data many people share one address (carrier NAT), and a launch
  // brings them all at once. Bots are stopped by Turnstile and the per-account limits instead.
  api.post('/auth/signup', rateLimit('signup', 30, HOUR), async (req, res) => {
    if (!config.allowSignups) fail(403, 'signups_closed', 'New accounts are closed for now.');
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const name = checkUsername(body.username);
    const passwordError = checkPassword(body.password);
    const displayName = cleanLine(body.displayName, 48) || name.username;

    const fields = {};
    if (!email) fields.email = 'Enter a valid e-mail address.';
    if (!name.ok) fields.username = name.reason;
    if (passwordError) fields.password = passwordError;
    if (email && !fields.username && !fields.password) {
      const emailProblem = await checkEmailAddress(email);
      if (emailProblem) fields.email = emailProblem;
    }
    if (Object.keys(fields).length) fail(400, 'invalid', 'Check the highlighted fields.', fields);

    // The bot check runs after the fields are valid, so a typo does not use up the visitor's check.
    const human = await verifyHuman(body.turnstileToken, req.ip);
    if (human === null) fail(503, 'check_unavailable', 'We could not run the sign-up check just now. Try again in a moment.');
    if (!human) fail(400, 'not_human', 'The check that you are a person did not pass. Try again.');

    if (repo.userByEmail(email)) {
      fail(409, 'email_taken', 'That e-mail already has an account.', { email: 'That e-mail already has an account. Sign in instead.' });
    }
    if (repo.userByUsername(name.username)) {
      fail(409, 'username_taken', 'That username is taken.', { username: 'That username is taken.' });
    }

    const passwordHash = await hashPassword(String(body.password));
    let user;
    try {
      user = repo.createUser({
        email,
        username: name.username,
        displayName,
        passwordHash,
        // Admin rights from ADMIN_EMAILS start once the address is confirmed (see isAdmin), never at sign-up.
        role: 'user',
      });
    } catch (err) {
      if (/UNIQUE/i.test(err.message)) fail(409, 'taken', 'That e-mail or username was just taken. Try another.');
      throw err;
    }
    user = repo.setLang(user.id, req.lang);
    startSession(repo, res, user.id, req.get('user-agent') || '');
    sendConfirmation(user);
    res.status(201).json({ user: meDto(user), emailEnabled: mailEnabled() });
  });

  api.post('/auth/signin', rateLimit('signin', 60, 15 * 60 * 1000), async (req, res) => {
    const body = req.body || {};
    const login = String(body.login ?? body.email ?? '').trim().toLowerCase().replace(/^@/, '');
    const password = String(body.password ?? '');
    if (!login || !password) fail(400, 'invalid', 'Enter your e-mail or username, and your password.');

    const user = login.includes('@') ? repo.userByEmail(login) : repo.userByUsername(login);
    if (!user) {
      await spendPasswordTime(password);
      fail(401, 'bad_credentials', 'That e-mail, username or password is not right.');
    }
    if (!hit(`signin-account:${user.id}`, 10, 15 * 60 * 1000).ok) {
      fail(429, 'rate_limited', 'Too many attempts on this account. Wait 15 minutes or reset your password.');
    }
    if (!(await verifyPassword(password, user.password_hash))) {
      fail(401, 'bad_credentials', 'That e-mail, username or password is not right.');
    }
    if (user.status !== 'active') fail(403, 'suspended', 'This account is suspended.');

    startSession(repo, res, user.id, req.get('user-agent') || '');
    res.json({ user: meDto(user) });
  });

  api.post('/auth/signout', (req, res) => {
    endSession(repo, req, res);
    res.json({ ok: true });
  });

  api.post('/auth/forgot', rateLimit('forgot', 20, HOUR), (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) fail(400, 'invalid', 'Enter a valid e-mail address.', { email: 'Enter a valid e-mail address.' });

    const user = repo.userByEmail(email);
    if (user && user.status === 'active' && repo.recentResets(user.id, 15 * 60 * 1000) < 3) {
      const token = newToken(32);
      repo.insertReset(sha256(token), user.id, Date.now() + HOUR);
      const link = `${config.publicUrl}/reset-password?token=${token}`;
      // Not awaited: the answer must take the same time whether or not the account exists.
      sendPasswordReset(user, link).catch((err) => console.error('[mail] password reset failed:', err.message));
    }
    res.json({ ok: true, emailEnabled: mailEnabled() });
  });

  api.post('/auth/reset', rateLimit('reset', 12, HOUR), async (req, res) => {
    const body = req.body || {};
    const passwordError = checkPassword(body.password);
    if (passwordError) fail(400, 'invalid', passwordError, { password: passwordError });
    const token = String(body.token || '');
    const reset = token.length > 20 && token.length < 100 ? repo.validReset(sha256(token)) : null;
    if (!reset) fail(400, 'bad_token', 'This link has expired or was already used. Ask for a new one.');
    const user = repo.userById(reset.user_id);
    if (!user || user.status !== 'active') fail(400, 'bad_token', 'This link is no longer valid.');

    repo.setPassword(user.id, await hashPassword(String(body.password)));
    repo.consumeReset(reset.id, user.id);
    repo.deleteUserSessions(user.id);
    startSession(repo, res, user.id, req.get('user-agent') || '');
    res.json({ user: meDto(user) });
  });

  api.get('/users/check', rateLimit('check', 120, 60 * 1000), (req, res) => {
    const name = checkUsername(req.query.username, { staff: isAdmin(req.user) });
    if (req.user && name.username === req.user.username) return res.json({ available: true, username: name.username });
    if (!name.ok) return res.json({ available: false, username: name.username, reason: name.reason });
    const taken = Boolean(repo.userByUsername(name.username));
    res.json({ available: !taken, username: name.username, reason: taken ? 'That username is taken.' : undefined });
  });

  // ───────────── My account ─────────────

  // Another confirmation link, for when the first one got lost or expired.
  api.post('/me/confirm-email', signedIn, rateLimit('confirm-mail', 6, HOUR, (req) => req.user.id), (req, res) => {
    const me = req.user;
    if (isConfirmed(me)) return res.json({ ok: true, confirmed: true });
    if (repo.recentConfirmations(me.id, 15 * 60 * 1000) >= 3) {
      fail(429, 'rate_limited', 'We just sent a few links. Check your inbox (and spam), or wait 15 minutes.');
    }
    sendConfirmation(me);
    res.json({ ok: true, confirmed: false, emailEnabled: mailEnabled() });
  });

  api.patch('/me/profile', signedIn, (req, res) => {
    const me = req.user;
    const body = req.body || {};
    const fields = {};

    const displayName = cleanLine(body.displayName ?? me.display_name, 48);
    if (!displayName) fields.displayName = 'Add the name people will see.';

    let username = me.username;
    if (body.username !== undefined && String(body.username).trim().replace(/^@/, '').toLowerCase() !== me.username) {
      const name = checkUsername(body.username, { staff: isAdmin(me) });
      if (!name.ok) fields.username = name.reason;
      else if (repo.userByUsername(name.username)) fields.username = 'That username is taken.';
      else username = name.username;
    }

    const bio = cleanText(body.bio ?? me.bio, 280, 6);
    const location = cleanLine(body.location ?? me.location, 48);
    const website = cleanWebsite(body.website ?? me.website);
    if (website === null) fields.website = 'Enter a full web address, like https://example.com';

    // Social links: only the networks sent are changed; an empty value removes one.
    let links = parseLinks(me.links);
    if (body.links && typeof body.links === 'object') {
      const cleaned = cleanLinks(body.links);
      Object.assign(fields, cleaned.errors);
      for (const key of Object.keys(body.links)) delete links[key];
      links = { ...links, ...cleaned.links };
    }

    if (Object.keys(fields).length) fail(400, 'invalid', 'Check the highlighted fields.', fields);
    const user = repo.updateProfile(me.id, { displayName, username, bio, website, location, links });
    res.json({ user: meDto(user) });
  });

  api.patch('/me/preferences', signedIn, (req, res) => {
    const body = req.body || {};
    let user = req.user;
    if (typeof body.notifyEmail === 'boolean') user = repo.setNotifyEmail(user.id, body.notifyEmail);
    if (body.lang === 'ar' || body.lang === 'en') user = repo.setLang(user.id, body.lang);
    res.json({ user: meDto(user) });
  });

  // ───────────── Notifications ─────────────

  api.get('/me/notifications', signedIn, (req, res) => {
    const list = repo.listNotifications(req.user.id, { cursor: req.query.cursor, limit: req.query.limit });
    res.json({ ...list, unread: repo.unreadCount(req.user.id) });
  });

  api.post('/me/notifications/read', signedIn, (req, res) => {
    repo.markNotificationsRead(req.user.id);
    res.json({ ok: true, unread: 0 });
  });

  // The unsubscribe link in the weekly e-mail. It needs no sign-in: the token in the link is enough.
  api.post('/unsubscribe', rateLimit('unsubscribe', 30, HOUR), (req, res) => {
    const token = String(req.body?.token || '');
    const user = token.length > 20 && token.length < 100 ? repo.userByEmailToken(token) : null;
    if (!user) fail(400, 'bad_token', 'This link is not valid anymore. Turn e-mails off in Settings instead.');
    repo.setNotifyEmail(user.id, false);
    res.json({ ok: true });
  });

  // ───────────── Arranging a profile ─────────────

  api.get('/me/collections', signedIn, (req, res) => {
    res.json({ collections: repo.collectionsOf(req.user.id, true) });
  });

  api.get('/me/arrangement', signedIn, (req, res) => {
    res.json(repo.arrangement(req.user.id));
  });

  api.put('/me/arrangement', signedIn, rateLimit('arrange', 60, HOUR, (req) => req.user.id), (req, res) => {
    const me = req.user;
    const body = req.body || {};
    if (!Array.isArray(body.collections) || !Array.isArray(body.works)) fail(400, 'invalid', 'The arrangement did not arrive in full.');
    if (body.collections.length > 30) fail(400, 'invalid', 'Thirty collections at most.');

    const keys = new Set();
    const collections = body.collections.map((c, i) => {
      const key = String(c?.key || '').slice(0, 40);
      const title = cleanLine(c?.title, 48);
      if (!key || keys.has(key)) fail(400, 'invalid', 'The arrangement did not arrive in full.');
      if (!title) fail(400, 'invalid', `Collection ${i + 1} needs a name.`, { [`collection-${i}`]: 'Give it a name.' });
      keys.add(key);
      return { key, title };
    });

    const current = repo.arrangement(me.id).works;
    const mine = new Set(current.map((w) => w.id));
    const seen = new Set();
    const works = body.works.map((w) => {
      const id = String(w?.id || '');
      if (!mine.has(id) || seen.has(id)) fail(400, 'invalid', 'You can only arrange your own works.');
      seen.add(id);
      const collection = w.collection ? String(w.collection) : null;
      if (collection && !keys.has(collection)) fail(400, 'invalid', 'A work points to a collection that is not in the list.');
      return { id, collection };
    });
    if (works.length !== mine.size) {
      fail(409, 'changed', 'Your works changed while you arranged them (a new one was published, or one was deleted). Open Arrange again.');
    }

    repo.saveArrangement(me.id, { collections, works });
    res.json(repo.arrangement(me.id));
  });

  api.post('/me/avatar', signedIn, rateLimit('avatar', 30, HOUR, (req) => req.user.id), avatarUpload, (req, res) => {
    const me = req.user;
    if (!req.file) fail(400, 'missing_file', 'Choose an image for your profile picture.');
    const info = sniffImage(req.file.buffer);
    if (!info) fail(415, 'bad_image', 'Use a PNG, JPEG or WebP image.');
    if (info.width < 32 || info.height < 32 || info.width > 4096 || info.height > 4096) {
      fail(400, 'bad_size', 'Use an image between 32 and 4096 pixels on each side.');
    }
    const key = storeImage(`avatars/${me.id}`, req.file.buffer, info, 'avatar');
    const user = repo.setAvatar(me.id, key);
    removeImage(me.avatar_key);
    res.json({ user: meDto(user) });
  });

  api.delete('/me/avatar', signedIn, (req, res) => {
    const me = req.user;
    const user = repo.setAvatar(me.id, null);
    removeImage(me.avatar_key);
    res.json({ user: meDto(user) });
  });

  api.patch('/me/email', signedIn, rateLimit('email', 10, HOUR, (req) => req.user.id), async (req, res) => {
    const me = req.user;
    const email = normalizeEmail(req.body?.email);
    if (!email) fail(400, 'invalid', 'Enter a valid e-mail address.', { email: 'Enter a valid e-mail address.' });
    // An account that only signs in with Google has no password to ask for; its session is the proof.
    if (me.has_password && !(await verifyPassword(String(req.body?.password ?? ''), me.password_hash))) {
      fail(401, 'bad_password', 'That password is not right.', { password: 'That password is not right.' });
    }
    if (email === me.email.toLowerCase()) return res.json({ user: meDto(me), changed: false });
    const emailProblem = await checkEmailAddress(email);
    if (emailProblem) fail(400, 'invalid', emailProblem, { email: emailProblem });
    const other = repo.userByEmail(email);
    if (other && other.id !== me.id) fail(409, 'email_taken', 'That e-mail already has an account.', { email: 'That e-mail already has an account.' });
    // The new address has to be confirmed again.
    const user = repo.setEmail(me.id, email);
    sendConfirmation(user);
    res.json({ user: meDto(user), changed: true, emailEnabled: mailEnabled() });
  });

  api.post('/me/password', signedIn, rateLimit('password', 10, HOUR, (req) => req.user.id), async (req, res) => {
    const me = req.user;
    const body = req.body || {};
    // A Google-only account sets its first password without a current one.
    if (me.has_password && !(await verifyPassword(String(body.currentPassword ?? ''), me.password_hash))) {
      fail(401, 'bad_password', 'Your current password is not right.', { currentPassword: 'Your current password is not right.' });
    }
    const passwordError = checkPassword(body.newPassword);
    if (passwordError) fail(400, 'invalid', passwordError, { newPassword: passwordError });
    repo.setPassword(me.id, await hashPassword(String(body.newPassword)));
    repo.deleteOtherSessions(me.id, req.sessionId);
    res.json({ ok: true });
  });

  api.delete('/me', signedIn, rateLimit('delete-account', 5, HOUR, (req) => req.user.id), async (req, res) => {
    const me = req.user;
    if (me.has_password) {
      if (!(await verifyPassword(String(req.body?.password ?? ''), me.password_hash))) {
        fail(401, 'bad_password', 'That password is not right.', { password: 'That password is not right.' });
      }
    } else if (String(req.body?.username ?? '').trim().replace(/^@/, '').toLowerCase() !== me.username) {
      // No password to ask for: typing the username shows it is meant.
      fail(400, 'confirm_username', 'Type your username to confirm.', { username: 'Type your username to confirm.' });
    }
    const { workKeys, avatarKey } = repo.deleteUser(me.id);
    for (const w of workKeys) [w.original_key, w.display_key, w.thumb_key, w.small_key].forEach(removeImage);
    removeImage(avatarKey);
    endSession(repo, req, res);
    res.json({ ok: true });
  });

  api.put('/me/pinned', signedIn, (req, res) => {
    const me = req.user;
    const workId = req.body?.workId ? String(req.body.workId) : null;
    if (workId) {
      const w = repo.workById(workId);
      if (!w || w.user_id !== me.id) fail(404, 'not_found', 'You can only feature your own work.');
    }
    const user = repo.setPinned(me.id, workId);
    res.json({ user: meDto(user) });
  });

  // ───────────── Profiles ─────────────

  api.get('/users/:username', (req, res) => {
    res.json(profilePayload(repo, activeUserByName(req.params.username), req.user));
  });

  api.get('/users/:username/works', (req, res) => {
    const user = activeUserByName(req.params.username);
    const isSelf = Boolean(req.user && req.user.id === user.id);
    const collectionId = typeof req.query.collection === 'string' && req.query.collection ? req.query.collection : null;
    res.json(
      repo.listWorks({
        sort: 'profile',
        userId: user.id,
        collectionId,
        includeUnlisted: isSelf,
        viewerId: req.user?.id,
        cursor: req.query.cursor,
        limit: req.query.limit,
      }),
    );
  });

  async function follow(req, res, on) {
    const me = requireUser(req);
    const user = activeUserByName(req.params.username);
    if (user.id === me.id) fail(400, 'self', 'You cannot follow yourself.');
    if (on) requireConfirmed(me, 'Confirm your e-mail to follow people: the link is in your inbox. You can send it again from Settings.');
    if (!hit(`follow:${me.id}`, 120, HOUR).ok) fail(429, 'rate_limited', 'Slow down a little.');
    const was = repo.isFollowing(me.id, user.id);
    repo.setFollow(me.id, user.id, on);
    if (on && !was) repo.notify(user.id, me.id, 'follow');
    if (!on) repo.unnotify(user.id, me.id, 'follow');
    res.json({ following: on, stats: repo.stats(user.id, false) });
  }
  api.post('/users/:username/follow', (req, res) => follow(req, res, true));
  api.delete('/users/:username/follow', (req, res) => follow(req, res, false));

  // ───────────── Works ─────────────

  // Explore is for people with an account. A work's own page and a profile stay open to anyone with the link.
  api.get('/explore', (req, res) => {
    const me = requireUser(req);
    const sort = ['latest', 'top', 'following'].includes(req.query.sort) ? req.query.sort : 'latest';
    if (sort === 'following') {
      return res.json(
        repo.listWorks({ sort: 'latest', followingOf: me.id, viewerId: me.id, confirmedOnly: config.verifyEmail, cursor: req.query.cursor, limit: req.query.limit }),
      );
    }
    // Explore shows only people who confirmed their e-mail, so throwaway accounts cannot fill it.
    res.json(repo.listWorks({ sort, viewerId: me.id, confirmedOnly: config.verifyEmail, cursor: req.query.cursor, limit: req.query.limit }));
  });

  // The daily caps are checked before the upload is read: the files are held in memory, so a request that
  // will be refused anyway must not get to send them.
  const canPublish = (req, res, next) => {
    const me = req.user;
    if (repo.worksToday(me.id) >= config.limits.worksPerDay) {
      fail(429, 'rate_limited', `You can publish ${config.limits.worksPerDay} works a day. Try again tomorrow.`);
    }
    const unconfirmedCap = Math.min(config.limits.worksPerDay, config.limits.unconfirmedWorksPerDay);
    if (!isConfirmed(me) && repo.worksToday(me.id) >= unconfirmedCap) {
      fail(403, 'unconfirmed', `Confirm your e-mail to publish more than ${unconfirmedCap} works a day: the link is in your inbox.`);
    }
    next();
  };

  api.post('/works', signedIn, rateLimit('publish', 30, HOUR, (req) => req.user.id), canPublish, workUpload, (req, res) => {
    const me = req.user;

    const files = req.files || {};
    const original = files.original?.[0];
    const display = files.display?.[0];
    const thumb = files.thumb?.[0];
    // The small copy for phones is optional, so a page loaded before it existed can still publish.
    const small = files.small?.[0];
    if (!original || !display || !thumb) fail(400, 'missing_files', 'The poster did not arrive in full. Try again.');
    if (display.size > config.limits.displayBytes || thumb.size > config.limits.thumbBytes || (small && small.size > config.limits.thumbBytes)) {
      fail(413, 'too_large', 'The preview images are too large.');
    }

    const oi = sniffImage(original.buffer);
    const di = sniffImage(display.buffer);
    const ti = sniffImage(thumb.buffer);
    const si = small ? sniffImage(small.buffer) : null;
    if (!oi || !di || !ti || (small && !si)) fail(415, 'bad_image', 'Only PNG, JPEG and WebP images can be published.');
    if (oi.width > config.limits.maxSide || oi.height > config.limits.maxSide) fail(413, 'too_large', 'The poster is too large.');
    if (oi.width < 64 || oi.height < 64) fail(400, 'too_small', 'The poster is too small.');
    if (di.width > oi.width || di.height > oi.height || !sameShape(oi, di) || !sameShape(oi, ti)) {
      fail(400, 'mismatch', 'The preview does not match the poster.');
    }
    if (si && (si.width > ti.width || si.height > ti.height || !sameShape(oi, si))) {
      fail(400, 'mismatch', 'The preview does not match the poster.');
    }

    const body = req.body || {};
    let collectionId = null;
    if (body.collection) {
      const c = repo.collectionById(String(body.collection));
      if (!c || c.user_id !== me.id) fail(400, 'invalid', 'That collection is not yours.');
      collectionId = c.id;
    }
    const id = newId(10);
    const folder = `works/${id}`;
    const stored = [];
    try {
      const originalKey = storeImage(folder, original.buffer, oi, 'original');
      stored.push(originalKey);
      const displayKey = storeImage(folder, display.buffer, di, 'display');
      stored.push(displayKey);
      const thumbKey = storeImage(folder, thumb.buffer, ti, 'thumb');
      stored.push(thumbKey);
      const smallKey = si ? storeImage(folder, small.buffer, si, 'small') : null;
      if (smallKey) stored.push(smallKey);

      const work = repo.createWork({
        id,
        userId: me.id,
        title: cleanLine(body.title, 80) || 'Untitled',
        caption: cleanText(body.caption, 1000, 20),
        visibility: body.visibility === 'unlisted' ? 'unlisted' : 'public',
        width: oi.width,
        height: oi.height,
        tone: /^#[0-9a-f]{6}$/i.test(String(body.tone || '')) ? String(body.tone).toLowerCase() : null,
        originalKey,
        displayKey,
        thumbKey,
        smallKey,
        originalBytes: original.size,
        collectionId,
      });
      if (body.pin === 'true' || body.pin === '1') repo.setPinned(me.id, id);
      res.status(201).json({ work: repo.workDto(work, author(me)) });
    } catch (err) {
      stored.forEach(removeImage);
      throw err;
    }
  });

  api.get('/works/:id', (req, res) => {
    res.json(workPayload(repo, visibleWork(req.params.id), req.user, req.ip));
  });

  api.patch('/works/:id', signedIn, (req, res) => {
    const row = visibleWork(req.params.id);
    if (row.user_id !== req.user.id) fail(403, 'forbidden', 'Only the author can edit this work.');
    const body = req.body || {};
    const work = repo.updateWork(row.id, {
      title: body.title !== undefined ? cleanLine(body.title, 80) || 'Untitled' : row.title,
      caption: body.caption !== undefined ? cleanText(body.caption, 1000, 20) : row.caption,
      visibility: body.visibility === undefined ? row.visibility : body.visibility === 'unlisted' ? 'unlisted' : 'public',
    });
    res.json({ work: repo.workDto(work, author(req.user)) });
  });

  api.delete('/works/:id', signedIn, (req, res) => {
    const row = repo.workById(String(req.params.id));
    if (!row) fail(404, 'not_found', 'This work is not here anymore.');
    if (row.user_id !== req.user.id && !isAdmin(req.user)) fail(403, 'forbidden', 'Only the author can delete this work.');
    repo.deleteWork(row.id);
    [row.original_key, row.display_key, row.thumb_key, row.small_key].forEach(removeImage);
    res.json({ ok: true });
  });

  async function like(req, res, on) {
    const me = requireUser(req);
    const row = visibleWork(req.params.id);
    if (row.user_id === me.id) fail(400, 'self', 'You cannot appreciate your own work.');
    if (on) requireConfirmed(me, 'Confirm your e-mail to appreciate works: the link is in your inbox. You can send it again from Settings.');
    if (!hit(`like:${me.id}`, 240, HOUR).ok) fail(429, 'rate_limited', 'Slow down a little.');
    const was = repo.hasLike(me.id, row.id);
    const likes = repo.setLike(me.id, row.id, on);
    if (on && !was) repo.notify(row.user_id, me.id, 'like', row.id);
    if (!on) repo.unnotify(row.user_id, me.id, 'like', row.id);
    res.json({ liked: on, likes });
  }
  api.post('/works/:id/like', (req, res) => like(req, res, true));
  api.delete('/works/:id/like', (req, res) => like(req, res, false));

  api.post('/works/:id/report', signedIn, rateLimit('report', 20, HOUR, (req) => req.user.id), (req, res) => {
    const row = visibleWork(req.params.id);
    const reason = cleanText(req.body?.reason, 500, 8);
    if (!reason) fail(400, 'invalid', 'Tell us what is wrong with this work.', { reason: 'Tell us what is wrong.' });
    repo.insertReport(row.id, req.user.id, reason);
    res.status(201).json({ ok: true });
  });

  // ───────────── Moderation ─────────────

  const adminOnly = (req, res, next) => {
    requireUser(req);
    if (!isAdmin(req.user)) fail(403, 'forbidden', 'Admins only.');
    next();
  };

  api.get('/admin/reports', adminOnly, (req, res) => {
    res.json({ items: repo.reportQueue() });
  });

  // The numbers the site keeps itself. Visitors and countries live in the analytics provider's dashboard.
  api.get('/admin/overview', adminOnly, (req, res) => {
    res.json({ ...repo.siteNumbers(), confirmEmail: config.verifyEmail, analytics: analyticsName() || null });
  });

  // Every account and every work, for admins. ?q= searches, ?offset= pages on.
  const page = (req) => ({ q: String(req.query.q || '').slice(0, 80), offset: Math.max(0, Math.min(1e6, Number.parseInt(req.query.offset, 10) || 0)) });
  api.get('/admin/users', adminOnly, (req, res) => {
    res.json(repo.adminUsers(page(req)));
  });
  api.get('/admin/works', adminOnly, (req, res) => {
    res.json(repo.adminWorks(page(req)));
  });

  api.post('/admin/works/:id/resolve', adminOnly, (req, res) => {
    repo.resolveReports(String(req.params.id));
    res.json({ ok: true });
  });

  api.post('/admin/users/:username/status', adminOnly, (req, res) => {
    const user = repo.userByUsername(String(req.params.username).toLowerCase());
    if (!user) fail(404, 'not_found', 'No such user.');
    if (user.id === req.user.id) fail(400, 'self', 'You cannot suspend yourself.');
    const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
    repo.setStatus(user.id, status);
    if (status === 'suspended') repo.deleteUserSessions(user.id);
    res.json({ ok: true, status });
  });

  api.use((req, res) => fail(404, 'not_found', 'Unknown API route.'));

  return api;
}

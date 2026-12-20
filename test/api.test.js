// End-to-end checks of the server: accounts, profiles, publishing, appreciations, follows, pages and security.
// Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { client, makePng, tempDataDir, workForm } from './helpers.js';

const dataDir = tempDataDir();
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAILS = 'admin@example.com, chief@example.com, boss@example.com, warden@example.com, keeper@example.com';

const { createApp } = await import('../server/app.js');
const { openDatabase } = await import('../server/db.js');
const { resetRateLimits } = await import('../server/security.js');
const { config } = await import('../server/config.js');
const { outbox } = await import('../server/mail.js');
const { runDigest } = await import('../server/digest.js');
const { googleEndpoints } = await import('../server/google.js');
const http = await import('node:http');
const { emailDns, forgetEmailChecks } = await import('../server/emailcheck.js');

let server;
let base;
let db;
let repo;

before(async () => {
  db = openDatabase(path.join(dataDir, 'test.db'));
  const app = createApp({ db });
  repo = app.locals.repo;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(() => resetRateLimits());

// Signs up and (unless told otherwise) marks the e-mail confirmed, as if the link had been opened.
async function signup(c, username, { confirm = true, ...extra } = {}) {
  const res = await c.post('/api/auth/signup', {
    json: { email: `${username}@example.com`, username, displayName: username.toUpperCase(), password: 'correct horse battery', ...extra },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  if (confirm) db.prepare('UPDATE users SET email_verified_at = ? WHERE username = ?').run(Date.now(), username);
  return res.data.user;
}

// The newest link sent to an address while SMTP is off.
function lastLink(to, path) {
  const mail = outbox.findLast((m) => m.to === to && m.link.includes(path));
  assert.ok(mail, `a ${path} link was sent to ${to}`);
  return mail.link;
}

describe('accounts', () => {
  test('a visitor has no session', async () => {
    const c = client(base);
    const res = await c.get('/api/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.data.user, null);
  });

  test('writes need the same-origin header', async () => {
    const c = client(base);
    const res = await c.post('/api/auth/signup', { json: { email: 'x@example.com' }, origin: false });
    assert.equal(res.status, 403);
    const evil = await c.post('/api/auth/signup', {
      json: { email: 'x@example.com' },
      origin: false,
      headers: { origin: 'https://evil.example', 'x-requested-with': 'fa1n' },
    });
    assert.equal(evil.status, 403);
  });

  test('sign-up validates every field', async () => {
    const c = client(base);
    const res = await c.post('/api/auth/signup', { json: { email: 'nope', username: 'a', password: '123' } });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.fields.email);
    assert.ok(res.data.error.fields.username);
    assert.ok(res.data.error.fields.password);
    const reserved = await c.post('/api/auth/signup', { json: { email: 'r@example.com', username: 'explore', password: 'long enough pw' } });
    assert.equal(reserved.status, 400);
  });

  test('sign up, see yourself, sign out, sign in by username and by e-mail', async () => {
    const c = client(base);
    const user = await signup(c, 'layla');
    assert.equal(user.username, 'layla');
    assert.equal(user.email, 'layla@example.com');
    assert.ok(!('password_hash' in user));
    assert.match(c.cookie, /fa1n_session=/);

    const me = await c.get('/api/auth/me');
    assert.equal(me.data.user.username, 'layla');

    const dup = await c.post('/api/auth/signup', { json: { email: 'LAYLA@example.com', username: 'other', password: 'correct horse battery' } });
    assert.equal(dup.status, 409);

    await c.post('/api/auth/signout');
    assert.equal((await c.get('/api/auth/me')).data.user, null);

    const bad = await c.post('/api/auth/signin', { json: { login: 'layla', password: 'wrong password' } });
    assert.equal(bad.status, 401);
    const byName = await c.post('/api/auth/signin', { json: { login: '@Layla', password: 'correct horse battery' } });
    assert.equal(byName.status, 200);
    await c.post('/api/auth/signout');
    const byMail = await c.post('/api/auth/signin', { json: { login: 'Layla@Example.com', password: 'correct horse battery' } });
    assert.equal(byMail.status, 200);
    assert.equal(byMail.data.user.username, 'layla');
  });

  test('sign-in attempts are rate limited', async () => {
    const c = client(base);
    await signup(c, 'limited');
    let last;
    for (let i = 0; i < 12; i += 1) last = await c.post('/api/auth/signin', { json: { login: 'limited', password: 'nope nope nope' } });
    assert.equal(last.status, 429);
  });

  test('username availability', async () => {
    const c = client(base);
    await signup(c, 'taken.name');
    assert.equal((await c.get('/api/users/check?username=taken.name')).data.available, true, 'your own name counts as available');
    const anon = client(base);
    assert.equal((await anon.get('/api/users/check?username=taken.name')).data.available, false);
    assert.equal((await anon.get('/api/users/check?username=fresh_name')).data.available, true);
    assert.equal((await anon.get('/api/users/check?username=no..dots')).data.available, false);
    // At least 3 characters, with a letter among them (numbers alone are not a name)
    assert.equal((await anon.get('/api/users/check?username=ab')).data.available, false);
    assert.equal((await anon.get('/api/users/check?username=1234')).data.reason, 'Include at least one letter.');
    assert.equal((await anon.get('/api/users/check?username=n12')).data.available, true);
  });

  test('password reset by e-mail link', async () => {
    const c = client(base);
    await signup(c, 'forgetful');
    const res = await c.post('/api/auth/forgot', { json: { email: 'forgetful@example.com' } });
    assert.equal(res.status, 200);
    const unknown = await c.post('/api/auth/forgot', { json: { email: 'nobody@example.com' } });
    assert.equal(unknown.status, 200, 'unknown addresses get the same answer');
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(!outbox.some((m) => m.to === 'nobody@example.com'), 'no mail for addresses without an account');
    const token = new URL(lastLink('forgetful@example.com', '/reset-password?token=')).searchParams.get('token');

    const weak = await c.post('/api/auth/reset', { json: { token, password: 'short' } });
    assert.equal(weak.status, 400);
    const ok = await c.post('/api/auth/reset', { json: { token, password: 'a brand new password' } });
    assert.equal(ok.status, 200);
    const again = await c.post('/api/auth/reset', { json: { token, password: 'another new password' } });
    assert.equal(again.status, 400, 'links work once');

    const fresh = client(base);
    assert.equal((await fresh.post('/api/auth/signin', { json: { login: 'forgetful', password: 'a brand new password' } })).status, 200);
  });
});

describe('profiles', () => {
  test('edit profile and avatar', async () => {
    const c = client(base);
    await signup(c, 'samir');
    const res = await c.patch('/api/me/profile', {
      json: { displayName: '  Samir   Haddad ', bio: 'Posters\n\n\n\nfrom Beirut', website: 'samir.design', location: 'Beirut' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.user.displayName, 'Samir Haddad');
    assert.equal(res.data.user.bio, 'Posters\n\nfrom Beirut');
    assert.equal(res.data.user.website, 'https://samir.design/');

    const badSite = await c.patch('/api/me/profile', { json: { website: 'javascript:alert(1)' } });
    assert.equal(badSite.status, 400);

    const rename = await c.patch('/api/me/profile', { json: { username: 'samir.h' } });
    assert.equal(rename.data.user.username, 'samir.h');

    const form = new FormData();
    form.append('avatar', new Blob([makePng(256, 256)], { type: 'image/png' }), 'a.png');
    const av = await c.post('/api/me/avatar', { form });
    assert.equal(av.status, 200, JSON.stringify(av.data));
    assert.match(av.data.user.avatarUrl, /^\/media\/avatars\//);

    const img = await c.get(av.data.user.avatarUrl, { raw: true });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');

    const fake = new FormData();
    fake.append('avatar', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'x.png');
    assert.equal((await c.post('/api/me/avatar', { form: fake })).status, 415);

    const profile = await client(base).get('/api/users/samir.h');
    assert.equal(profile.status, 200);
    assert.equal(profile.data.user.displayName, 'Samir Haddad');
    assert.ok(!('email' in profile.data.user), 'e-mail never appears on a public profile');
  });
});

describe('works', () => {
  test('publish, view, edit, pin, delete', async () => {
    const c = client(base);
    await signup(c, 'maya');

    const res = await c.post('/api/works', { form: workForm({ title: 'Blue Visor, remeasured', caption: 'First try' }) });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const work = res.data.work;
    assert.equal(work.width, 400);
    assert.equal(work.height, 500);
    assert.equal(work.author.username, 'maya');

    for (const key of ['original', 'display', 'thumb']) {
      const r = await c.get(work.images[key], { raw: true });
      assert.equal(r.status, 200, key);
      assert.match(r.headers.get('cache-control'), /immutable/);
    }

    const page = await client(base).get(`/api/works/${work.id}`);
    assert.equal(page.status, 200);
    assert.equal(page.data.work.views, 1);
    assert.equal(page.data.viewer.isOwner, false);

    const stranger = client(base);
    await signup(stranger, 'stranger');
    assert.equal((await stranger.patch(`/api/works/${work.id}`, { json: { title: 'mine now' } })).status, 403);
    assert.equal((await stranger.del(`/api/works/${work.id}`)).status, 403);

    const edited = await c.patch(`/api/works/${work.id}`, { json: { title: 'Blue Visor', visibility: 'unlisted' } });
    assert.equal(edited.data.work.title, 'Blue Visor');
    assert.equal(edited.data.work.visibility, 'unlisted');

    const pin = await c.put('/api/me/pinned', { json: { workId: work.id } });
    assert.equal(pin.data.user.pinnedWorkId, work.id);
    assert.equal((await stranger.put('/api/me/pinned', { json: { workId: work.id } })).status, 404, 'cannot feature someone else\'s work');

    const del = await c.del(`/api/works/${work.id}`);
    assert.equal(del.status, 200);
    // Files are removed in the background, a moment after the answer.
    let gone = 0;
    for (let i = 0; i < 20 && gone !== 404; i += 1) {
      gone = (await c.get(work.images.original, { raw: true })).status;
      if (gone !== 404) await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(gone, 404);
    assert.equal((await c.get('/api/auth/me')).data.user.pinnedWorkId, null);
  });

  test('uploads are checked by their bytes and shape', async () => {
    const c = client(base);
    await signup(c, 'checker');

    const mismatch = new FormData();
    mismatch.append('original', new Blob([makePng(400, 500)]), 'o.png');
    mismatch.append('display', new Blob([makePng(300, 100)]), 'd.png');
    mismatch.append('thumb', new Blob([makePng(100, 125)]), 't.png');
    assert.equal((await c.post('/api/works', { form: mismatch })).status, 400);

    const notImage = new FormData();
    notImage.append('original', new Blob(['hello world, this is not a png file at all']), 'o.png');
    notImage.append('display', new Blob([makePng(200, 250)]), 'd.png');
    notImage.append('thumb', new Blob([makePng(100, 125)]), 't.png');
    assert.equal((await c.post('/api/works', { form: notImage })).status, 415);

    const missing = new FormData();
    missing.append('original', new Blob([makePng(400, 500)]), 'o.png');
    assert.equal((await c.post('/api/works', { form: missing })).status, 400);

    assert.equal((await client(base).post('/api/works', { form: workForm() })).status, 401, 'guests cannot publish');
  });

  test('a small copy for phones is kept when sent, checked, and removed with the work', async () => {
    const c = client(base);
    await signup(c, 'smallish');

    const without = await c.post('/api/works', { form: workForm() });
    assert.equal(without.status, 201);
    assert.equal(without.data.work.images.small, null, 'works published without one fall back to the thumbnail');

    const res = await c.post('/api/works', { form: workForm({ small: true }) });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const work = res.data.work;
    assert.match(work.images.small, /^\/media\/works\/.+-small\.png$/);
    assert.equal((await c.get(work.images.small, { raw: true })).status, 200);
    const listed = (await client(base).get('/api/users/smallish/works')).data.works.find((w) => w.id === work.id);
    assert.equal(listed.images.small, work.images.small);

    const odd = workForm();
    odd.append('small', new Blob([makePng(90, 30)]), 's.png');
    assert.equal((await c.post('/api/works', { form: odd })).status, 400, 'a small copy of another shape is refused');
    const big = workForm();
    big.append('small', new Blob([makePng(200, 250)]), 's.png');
    assert.equal((await c.post('/api/works', { form: big })).status, 400, 'a small copy larger than the thumbnail is refused');

    assert.equal((await c.del(`/api/works/${work.id}`)).status, 200);
    assert.equal((await c.get(work.images.small, { raw: true })).status, 404);
  });

  test('appreciations, follows, explore and the following feed', async () => {
    const artist = client(base);
    const fan = client(base);
    await signup(artist, 'artist');
    await signup(fan, 'fan');

    const a = (await artist.post('/api/works', { form: workForm({ title: 'One' }) })).data.work;
    const b = (await artist.post('/api/works', { form: workForm({ title: 'Two', w: 600, h: 400 }) })).data.work;
    const hidden = (await artist.post('/api/works', { form: workForm({ title: 'Hidden', visibility: 'unlisted' }) })).data.work;

    assert.equal((await artist.post(`/api/works/${a.id}/like`)).status, 400, 'no self-appreciation');
    const liked = await fan.post(`/api/works/${a.id}/like`);
    assert.deepEqual(liked.data, { liked: true, likes: 1 });
    assert.equal((await fan.post(`/api/works/${a.id}/like`)).data.likes, 1, 'liking twice counts once');

    const top = await fan.get('/api/explore?sort=top');
    assert.equal(top.data.works[0].id, a.id);
    assert.equal(top.data.works[0].liked, true);

    assert.equal((await client(base).get('/api/explore')).status, 401, 'Explore is for people with an account');
    const latest = await fan.get('/api/explore');
    const ids = latest.data.works.map((w) => w.id);
    assert.ok(ids.includes(b.id));
    assert.ok(!ids.includes(hidden.id), 'unlisted works stay out of Explore');

    assert.equal((await client(base).get(`/api/works/${hidden.id}`)).status, 200, 'unlisted works open by link');

    const ownList = await artist.get('/api/users/artist/works');
    assert.ok(ownList.data.works.some((w) => w.id === hidden.id), 'the author sees unlisted work on their profile');
    const publicList = await client(base).get('/api/users/artist/works');
    assert.ok(!publicList.data.works.some((w) => w.id === hidden.id));

    assert.equal((await client(base).get('/api/explore?sort=following')).status, 401);
    const follow = await fan.post('/api/users/artist/follow');
    assert.equal(follow.data.following, true);
    assert.equal(follow.data.stats.followers, 1);
    const feed = await fan.get('/api/explore?sort=following');
    assert.deepEqual(new Set(feed.data.works.map((w) => w.id)), new Set([a.id, b.id]));
    assert.equal((await artist.post('/api/users/artist/follow')).status, 400, 'no self-follow');

    const profile = await fan.get('/api/users/artist');
    assert.equal(profile.data.stats.works, 2);
    assert.equal(profile.data.stats.appreciations, 1);
    assert.equal(profile.data.viewer.following, true);

    const unliked = await fan.del(`/api/works/${a.id}/like`);
    assert.deepEqual(unliked.data, { liked: false, likes: 0 });
    assert.equal((await fan.del('/api/users/artist/follow')).data.stats.followers, 0);
  });

  test('pagination walks every work exactly once', async () => {
    const c = client(base);
    await signup(c, 'prolific');
    for (let i = 0; i < 7; i += 1) await c.post('/api/works', { form: workForm({ title: `P${i}`, w: 120, h: 160 }) });
    const seen = [];
    let cursor = '';
    do {
      const res = await c.get(`/api/users/prolific/works?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...res.data.works.map((w) => w.title));
      cursor = res.data.nextCursor;
    } while (cursor);
    assert.deepEqual(seen, ['P6', 'P5', 'P4', 'P3', 'P2', 'P1', 'P0']);
  });

  test('reports reach admins, and admins can remove work', async () => {
    const author = client(base);
    const admin = client(base);
    await signup(author, 'edgy');
    await signup(admin, 'boss', { email: 'admin@example.com' });
    const w = (await author.post('/api/works', { form: workForm() })).data.work;

    assert.equal((await admin.post(`/api/works/${w.id}/report`, { json: { reason: 'Not theirs' } })).status, 201);
    assert.equal((await author.get('/api/admin/reports')).status, 403);
    const reports = await admin.get('/api/admin/reports');
    const item = reports.data.items.find((i) => i.work.id === w.id);
    assert.ok(item, 'the reported work is in the queue');
    assert.equal(item.reports[0].reason, 'Not theirs');
    assert.equal(item.reports[0].reporter, 'boss');
    assert.equal(item.work.author.username, 'edgy');
    assert.ok((await admin.get('/api/auth/me')).data.user.openReports >= 1, 'admins see how many works wait');
    assert.equal((await author.get('/api/auth/me')).data.user.openReports, undefined, 'others do not');
    assert.equal((await admin.del(`/api/works/${w.id}`)).status, 200);
    assert.ok(!(await admin.get('/api/admin/reports')).data.items.some((i) => i.work.id === w.id), 'removing the work closes its reports');
  });

  test('admins keep a reported work or suspend its author; the moderation page is theirs alone', async () => {
    const author = client(base);
    const admin = client(base);
    const reader = client(base);
    await signup(author, 'loud');
    await signup(admin, 'chief', { email: 'chief@example.com' });
    await signup(reader, 'reader');
    const w = (await author.post('/api/works', { form: workForm() })).data.work;
    assert.equal((await reader.post(`/api/works/${w.id}/report`, { json: { reason: 'Looks copied' } })).status, 201);

    assert.equal((await admin.get('/admin', { raw: true, origin: false })).status, 200);
    assert.equal((await reader.get('/admin', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/admin', { raw: true, origin: false })).headers.get('location'), '/signin?next=/admin');

    // Suspending hides the author and their work; restoring brings both back.
    assert.equal((await admin.post('/api/admin/users/loud/status', { json: { status: 'suspended' } })).data.status, 'suspended');
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 404);
    assert.equal((await author.get('/api/auth/me')).data.user, null, 'the author is signed out');
    const queued = (await admin.get('/api/admin/reports')).data.items.find((i) => i.work.id === w.id);
    assert.equal(queued.authorStatus, 'suspended');
    assert.equal((await admin.post('/api/admin/users/loud/status', { json: { status: 'active' } })).data.status, 'active');
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 200);

    // Keeping the work closes its reports and leaves it up.
    assert.equal((await admin.post(`/api/admin/works/${w.id}/resolve`)).status, 200);
    assert.ok(!(await admin.get('/api/admin/reports')).data.items.some((i) => i.work.id === w.id));
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 200);
  });

  test('admins see every account and every work, and can search them', async () => {
    const admin = client(base);
    const member = client(base);
    await signup(admin, 'keeper', { email: 'keeper@example.com' });
    await signup(member, 'listed.one');
    const w = (await member.post('/api/works', { form: workForm() })).data.work;

    assert.equal((await member.get('/api/admin/users')).status, 403);
    assert.equal((await member.get('/api/admin/works')).status, 403);
    const users = (await admin.get('/api/admin/users?q=listed.one')).data;
    assert.equal(users.items.length, 1);
    assert.equal(users.items[0].username, 'listed.one');
    assert.equal(users.items[0].email, 'listed.one@example.com');
    assert.equal(users.items[0].works, 1);
    assert.ok((await admin.get('/api/admin/users?q=%25')).data.items.length === 0, 'a % is searched as itself');
    const works = (await admin.get('/api/admin/works?q=listed.one')).data;
    assert.ok(works.items.some((x) => x.work.id === w.id));
    assert.ok(works.items[0].work.images.original);
  });
});

describe('account removal', () => {
  test('changing password signs out other devices; deleting the account removes everything', async () => {
    const phone = client(base);
    const laptop = client(base);
    await signup(phone, 'leaver');
    await laptop.post('/api/auth/signin', { json: { login: 'leaver', password: 'correct horse battery' } });
    const w = (await phone.post('/api/works', { form: workForm() })).data.work;

    const change = await phone.post('/api/me/password', { json: { currentPassword: 'correct horse battery', newPassword: 'even better password' } });
    assert.equal(change.status, 200);
    assert.equal((await laptop.get('/api/auth/me')).data.user, null, 'the other device is signed out');
    assert.equal((await phone.get('/api/auth/me')).data.user.username, 'leaver', 'this device stays in');

    assert.equal((await phone.del('/api/me', { json: { password: 'wrong' } })).status, 401);
    assert.equal((await phone.del('/api/me', { json: { password: 'even better password' } })).status, 200);
    assert.equal((await phone.get('/api/auth/me')).data.user, null);
    assert.equal((await client(base).get('/api/users/leaver')).status, 404);
    assert.equal((await client(base).get(`/api/works/${w.id}`)).status, 404);
    assert.equal((await client(base).get(w.images.original, { raw: true })).status, 404);
  });
});

describe('pages', () => {
  test('pages render with link previews and boot data', async () => {
    const c = client(base);
    await signup(c, 'pagey');
    const w = (await c.post('/api/works', { form: workForm({ title: 'Garage <Rider>' }) })).data.work;

    const home = await c.get('/', { raw: true, origin: false });
    assert.equal(home.status, 200);
    const homeHtml = await home.text();
    assert.match(homeHtml, /og:title/);
    assert.match(homeHtml, /window\.__FA1N__=/);
    assert.match(homeHtml, /"username":"pagey"/);

    const profile = await client(base).get('/@pagey', { raw: true, origin: false });
    assert.equal(profile.status, 200);
    const profileHtml = await profile.text();
    assert.match(profileHtml, /<title>PAGEY \(@pagey\)/);
    assert.match(profileHtml, /og:image" content="http[^"]+\/media\/works\//);

    const work = await client(base).get(`/p/${w.id}`, { raw: true, origin: false });
    const workHtml = await work.text();
    assert.equal(work.status, 200);
    assert.match(workHtml, /Garage &lt;Rider&gt; by PAGEY/);
    assert.doesNotMatch(workHtml, /Garage <Rider>/, 'titles are escaped everywhere, including the boot data');

    const dl = await client(base).get(`/p/${w.id}/download`, { raw: true, origin: false });
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition'), /attachment; filename="?garage-rider-fa1n\.png"?/);

    assert.equal((await client(base).get('/@nobody-here', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/p/doesnotexist', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/explore.html', { raw: true, origin: false })).status, 404);
    const settings = await client(base).get('/settings', { raw: true, origin: false });
    assert.equal(settings.status, 302);
    assert.equal(settings.headers.get('location'), '/signin?next=/settings');
    assert.equal((await c.get('/signin', { raw: true, origin: false })).status, 302, 'signed-in visitors skip the sign-in page');

    const sitemap = await (await client(base).get('/sitemap.xml', { raw: true, origin: false })).text();
    assert.match(sitemap, /\/@pagey/);
    assert.match(sitemap, new RegExp(`/p/${w.id}`));

    const headers = (await client(base).get('/', { raw: true, origin: false })).headers;
    assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/);
  });

  test('the site installs as an app: manifest, icons, service worker and offline page', async () => {
    const home = await (await client(base).get('/explore', { raw: true, origin: false })).text();
    assert.match(home, /<link rel="manifest" href="\/manifest\.webmanifest">/);
    assert.match(home, /apple-mobile-web-app-title" content="FA1N"/);

    const manifest = await client(base).get('/manifest.webmanifest', { raw: true, origin: false });
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
    const m = await manifest.json();
    assert.equal(m.name, 'FA1N');
    assert.equal(m.display, 'standalone');
    assert.equal(m.start_url, '/');
    for (const icon of m.icons) assert.equal((await client(base).get(icon.src, { raw: true, origin: false })).status, 200, icon.src);
    assert.ok(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));

    const sw = await client(base).get('/sw.js', { raw: true, origin: false });
    assert.equal(sw.status, 200);
    assert.equal(sw.headers.get('cache-control'), 'no-cache', 'a new worker reaches installed apps at once');
    assert.match(sw.headers.get('content-type'), /javascript/);

    const signedIn = client(base);
    await signup(signedIn, 'offliner');
    const offline = await signedIn.get('/offline', { raw: true, origin: false });
    assert.equal(offline.status, 200);
    const offlineHtml = await offline.text();
    assert.match(offlineHtml, /You are offline/);
    assert.doesNotMatch(offlineHtml, /offliner|__FA1N__/, 'the kept page carries no account data');
  });
});

describe('e-mail confirmation, the sign-up check and visitor counts', () => {
  const page = async (url, c = client(base)) => (await c.get(url, { raw: true, origin: false })).text();
  const pathOf = (link) => {
    const u = new URL(link);
    return u.pathname + u.search;
  };
  let viewer = null;
  const explore = async () => {
    if (!viewer) {
      viewer = client(base);
      await signup(viewer, 'wallwatcher');
    }
    return (await viewer.get('/api/explore?limit=60')).data.works.map((w) => w.id);
  };

  test('a new account confirms its e-mail before it reaches Explore, appreciates or follows', async () => {
    const host = client(base);
    await signup(host, 'host');
    const theirs = (await host.post('/api/works', { form: workForm({ title: 'Host work' }) })).data.work;

    const fresh = client(base);
    const user = await signup(fresh, 'newcomer', { confirm: false });
    assert.equal(user.emailConfirmed, false);
    const mine = (await fresh.post('/api/works', { form: workForm({ title: 'Not in Explore yet' }) })).data.work;

    assert.ok(!(await explore()).includes(mine.id), 'unconfirmed work stays out of Explore');
    assert.ok((await client(base).get('/api/users/newcomer/works')).data.works.some((w) => w.id === mine.id), 'but it is on the profile');
    const like = await fresh.post(`/api/works/${theirs.id}/like`);
    assert.equal(like.status, 403);
    assert.equal(like.data.error.code, 'unconfirmed');
    assert.equal((await fresh.post('/api/users/host/follow')).status, 403);
    assert.match(await page('/@newcomer'), /<meta name="robots" content="noindex">/, 'search engines wait too');
    assert.match(await page(`/p/${mine.id}`), /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(await page('/sitemap.xml'), /\/@newcomer/);

    // The link from the e-mail, opened on another device.
    const link = pathOf(lastLink('newcomer@example.com', '/confirm-email?token='));
    assert.match(await page(link), /"state":"confirmed"/);
    assert.match(await page(link), /"state":"invalid"/, 'a link works once');
    assert.equal((await fresh.get('/api/auth/me')).data.user.emailConfirmed, true);
    assert.ok((await explore()).includes(mine.id));
    assert.equal((await fresh.post(`/api/works/${theirs.id}/like`)).status, 200);
    assert.equal((await fresh.post('/api/me/confirm-email')).data.confirmed, true, 'nothing to resend once confirmed');
    assert.match(await page('/sitemap.xml'), /\/@newcomer/);
  });

  test('a new address is confirmed again, and links for an old address stop working', async () => {
    const c = client(base);
    await signup(c, 'mover');
    const password = 'correct horse battery';
    const moved = await c.patch('/api/me/email', { json: { email: 'mover2@example.com', password } });
    assert.equal(moved.data.changed, true);
    assert.equal(moved.data.user.emailConfirmed, false);
    const same = await c.patch('/api/me/email', { json: { email: 'MOVER2@example.com', password } });
    assert.equal(same.data.changed, false, 'the same address is not a change');

    assert.equal((await c.post('/api/me/confirm-email')).data.confirmed, false);
    const stale = pathOf(lastLink('mover2@example.com', '/confirm-email?token='));
    await c.patch('/api/me/email', { json: { email: 'mover3@example.com', password } });
    assert.match(await page(stale, c), /"state":"invalid"/, 'a link for the previous address does not confirm the new one');
    assert.match(await page(pathOf(lastLink('mover3@example.com', '/confirm-email?token=')), c), /"state":"confirmed"/);
    assert.equal((await c.get('/api/auth/me')).data.user.emailConfirmed, true);
  });

  test('until the e-mail is confirmed, an account publishes a few works a day', async () => {
    const c = client(base);
    await signup(c, 'eager', { confirm: false });
    const cap = config.limits.unconfirmedWorksPerDay;
    for (let i = 0; i < cap; i += 1) {
      assert.equal((await c.post('/api/works', { form: workForm({ w: 80, h: 100 }) })).status, 201);
    }
    const over = await c.post('/api/works', { form: workForm({ w: 80, h: 100 }) });
    assert.equal(over.status, 403);
    assert.equal(over.data.error.code, 'unconfirmed');
  });

  test('with Turnstile keys set, sign-up needs a passing check', async () => {
    const realFetch = globalThis.fetch;
    const asked = [];
    globalThis.fetch = async (url, opts) => {
      if (String(url).startsWith('https://challenges.cloudflare.com/')) {
        const form = new URLSearchParams(opts.body);
        asked.push(Object.fromEntries(form));
        if (form.get('response') === 'down') throw new Error('network down');
        return Response.json({ success: form.get('response') === 'good', action: 'signup', hostname: 'localhost' });
      }
      return realFetch(url, opts);
    };
    config.turnstile.siteKey = 'site-key-for-tests';
    config.turnstile.secretKey = 'secret-for-tests';
    try {
      const body = (username, turnstileToken) => ({
        json: { email: `${username}@example.com`, username, displayName: 'Maybe a bot', password: 'correct horse battery', turnstileToken },
      });
      const none = await client(base).post('/api/auth/signup', body('nocheck'));
      assert.equal(none.status, 400);
      assert.equal(none.data.error.code, 'not_human');
      assert.equal((await client(base).post('/api/auth/signup', body('badcheck', 'bad'))).status, 400);
      const down = await client(base).post('/api/auth/signup', body('downcheck', 'down'));
      assert.equal(down.status, 503);
      assert.match(down.data.error.message, /sign-up check/, 'says what went wrong, not a generic error');
      assert.equal((await client(base).post('/api/auth/signup', body('person', 'good'))).status, 201);
      assert.equal(asked.at(-1).secret, 'secret-for-tests');

      const signupPage = await client(base).get('/signup', { raw: true, origin: false });
      assert.match(signupPage.headers.get('content-security-policy'), /frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
      assert.match(await signupPage.text(), /"turnstile":"site-key-for-tests"/);
      assert.match(await page('/privacy'), /The sign-up check/);
    } finally {
      globalThis.fetch = realFetch;
      config.turnstile.siteKey = '';
      config.turnstile.secretKey = '';
    }
    assert.doesNotMatch((await client(base).get('/signup', { raw: true, origin: false })).headers.get('content-security-policy'), /challenges/);
  });

  test('visitor counting is off until set, never runs on pages with secret links, and admins see the site numbers', async () => {
    assert.doesNotMatch(await page('/'), /cloudflareinsights/);
    assert.doesNotMatch(await page('/privacy'), /Counting visits/);
    config.analytics.cloudflareToken = 'cf-token-for-tests';
    try {
      const home = await client(base).get('/', { raw: true, origin: false });
      assert.match(await home.text(), /static\.cloudflareinsights\.com\/beacon\.min\.js/);
      assert.match(home.headers.get('content-security-policy'), /connect-src 'self' https:\/\/cloudflareinsights\.com/);
      assert.doesNotMatch(await page('/reset-password?token=secret'), /cloudflareinsights/);
      assert.doesNotMatch(await page('/confirm-email?token=secret'), /cloudflareinsights/);
      assert.match(await page('/privacy'), /We count visits with Cloudflare Web Analytics/);

      const admin = client(base);
      await signup(admin, 'overseer', { email: 'boss@example.com' });
      const overview = await admin.get('/api/admin/overview');
      assert.equal(overview.status, 200);
      assert.ok(overview.data.numbers.accounts >= 1);
      assert.ok(overview.data.numbers.confirmed >= 1);
      assert.equal(overview.data.analytics, 'Cloudflare Web Analytics');
      assert.ok(Array.isArray(overview.data.mostViewed));
      assert.equal((await client(base).get('/api/admin/overview')).status, 401);
      const someone = client(base);
      await signup(someone, 'someone');
      assert.equal((await someone.get('/api/admin/overview')).status, 403);
    } finally {
      config.analytics.cloudflareToken = '';
    }
  });
});

describe('notifications, the weekly e-mail, arranging a profile and social links', () => {
  const DAY = 24 * 3600 * 1000;
  const unread = async (c) => (await c.get('/api/auth/me')).data.user.unreadNotifications;

  test('follows and appreciations notify the author once, and opening them marks them read', async () => {
    const nadia = client(base);
    const omar = client(base);
    const rana = client(base);
    await signup(nadia, 'nadia');
    await signup(omar, 'omar');
    await signup(rana, 'rana');
    const work = (await nadia.post('/api/works', { form: workForm({ title: 'Salt Flats' }) })).data.work;

    assert.equal(await unread(nadia), 0);
    await omar.post(`/api/works/${work.id}/like`);
    await omar.post(`/api/works/${work.id}/like`);
    await omar.post('/api/users/nadia/follow');
    await rana.post(`/api/works/${work.id}/like`);
    assert.equal(await unread(nadia), 3, 'two appreciations and a follow; liking twice counts once');

    // Taking it back before it was seen takes the notification away too.
    await rana.del(`/api/works/${work.id}/like`);
    assert.equal(await unread(nadia), 2);
    await rana.post(`/api/works/${work.id}/like`);
    assert.equal(await unread(nadia), 3);

    const list = await nadia.get('/api/me/notifications');
    assert.equal(list.status, 200);
    assert.equal(list.data.unread, 3);
    assert.equal(list.data.items.length, 3);
    const likes = list.data.items.filter((n) => n.type === 'like');
    assert.deepEqual(new Set(likes.map((n) => n.actor.username)), new Set(['omar', 'rana']));
    assert.equal(likes[0].work.title, 'Salt Flats');
    assert.equal(likes[0].work.url, `/p/${work.id}`);
    assert.ok(list.data.items.every((n) => !n.read));
    assert.equal(list.data.items.find((n) => n.type === 'follow').work, null);

    assert.equal((await nadia.post('/api/me/notifications/read')).status, 200);
    assert.equal(await unread(nadia), 0);
    assert.ok((await nadia.get('/api/me/notifications')).data.items.every((n) => n.read));

    // Once seen, unliking and liking again does not ping a second time.
    await rana.del(`/api/works/${work.id}/like`);
    await rana.post(`/api/works/${work.id}/like`);
    assert.equal(await unread(nadia), 0);
    assert.equal((await nadia.get('/api/me/notifications')).data.items.length, 3);

    // Only the people involved are notified, and nobody about their own actions.
    assert.equal(await unread(omar), 0);
    assert.equal((await client(base).get('/api/me/notifications')).status, 401);
    const pageRes = await client(base).get('/notifications', { raw: true, origin: false });
    assert.equal(pageRes.status, 302);
    assert.match(pageRes.headers.get('location'), /^\/signin/);
    assert.equal((await nadia.get('/notifications', { raw: true, origin: false })).status, 200);
  });

  test('the weekly e-mail sums up what is unread, once a week, and stops from its link', async () => {
    const sami = client(base);
    const tala = client(base);
    const umar = client(base);
    await signup(sami, 'sami');
    await signup(tala, 'tala');
    await signup(umar, 'umar');
    const work = (await sami.post('/api/works', { form: workForm({ title: 'Night Market' }) })).data.work;
    await tala.post('/api/users/sami/follow');
    await tala.post(`/api/works/${work.id}/like`);
    const digests = () => outbox.filter((m) => m.to === 'sami@example.com' && /Your week on/.test(m.subject));

    await runDigest(repo, Date.now());
    assert.equal(digests().length, 0, 'nothing is mailed while the news is less than a day old');

    const t = Date.now();
    await runDigest(repo, t + 2 * DAY);
    assert.equal(digests().length, 1);
    const mail = digests()[0];
    assert.match(mail.subject, /1 new follower, 1 appreciation/);
    assert.ok(mail.lines.some((l) => /TALA started following you/.test(l)));
    assert.ok(mail.lines.some((l) => /Night Market/.test(l)));
    assert.match(mail.link, /\/notifications$/);
    assert.match(mail.unsubscribeUrl, /\/unsubscribe\?token=/);
    assert.equal(db.prepare('SELECT digest_sent_at FROM users WHERE username = ?').get('sami').digest_sent_at, t + 2 * DAY);

    await runDigest(repo, t + 3 * DAY);
    assert.equal(digests().length, 1, 'one e-mail a week at most');

    // Next week's e-mail only tells what is new since the last one.
    db.prepare('UPDATE users SET digest_sent_at = ? WHERE username = ?').run(Date.now() - 1, 'sami');
    await umar.post('/api/users/sami/follow');
    await runDigest(repo, Date.now() + 8 * DAY);
    assert.equal(digests().length, 2);
    assert.ok(digests()[1].lines.some((l) => /UMAR started following you/.test(l)));
    assert.ok(!digests()[1].lines.some((l) => /TALA/.test(l)));

    // The link asks first (mail scanners open links), then the button turns the e-mail off.
    const token = new URL(mail.unsubscribeUrl).searchParams.get('token');
    const pageRes = await client(base).get(`/unsubscribe?token=${encodeURIComponent(token)}`, { raw: true, origin: false });
    assert.equal(pageRes.status, 200);
    assert.match(await pageRes.text(), /noindex/);
    assert.equal(db.prepare('SELECT notify_email FROM users WHERE username = ?').get('sami').notify_email, 1);
    assert.equal((await client(base).post('/api/unsubscribe', { json: { token: 'x'.repeat(30) } })).status, 400);
    assert.equal((await client(base).post('/api/unsubscribe', { json: { token } })).status, 200);
    assert.equal((await sami.get('/api/auth/me')).data.user.notifyEmail, false);

    db.prepare('UPDATE users SET digest_sent_at = NULL WHERE username = ?').run('sami');
    await runDigest(repo, Date.now() + 30 * DAY);
    assert.equal(digests().length, 2, 'no e-mail after unsubscribing');

    const back = await sami.patch('/api/me/preferences', { json: { notifyEmail: true } });
    assert.equal(back.data.user.notifyEmail, true);
  });

  test('a profile is arranged: order, collections, filters, and publishing into a collection', async () => {
    const kenzo = client(base);
    const lena = client(base);
    await signup(kenzo, 'kenzo');
    await signup(lena, 'lena');
    const publish = async (c, title, extra = {}) => {
      const form = workForm({ title });
      for (const [k, v] of Object.entries(extra)) form.append(k, v);
      return c.post('/api/works', { form });
    };
    const a = (await publish(kenzo, 'A')).data.work;
    const b = (await publish(kenzo, 'B')).data.work;
    const c = (await publish(kenzo, 'C')).data.work;
    const titles = async (url, who = client(base)) => (await who.get(url)).data.works.map((w) => w.title);

    assert.deepEqual(await titles('/api/users/kenzo/works'), ['C', 'B', 'A'], 'newest first until arranged');
    const start = await kenzo.get('/api/me/arrangement');
    assert.deepEqual(start.data.works.map((w) => w.title), ['C', 'B', 'A']);
    assert.deepEqual(start.data.collections, []);

    const saved = await kenzo.put('/api/me/arrangement', {
      json: {
        collections: [{ key: 'new-1', title: '  Series one ' }],
        works: [
          { id: a.id, collection: 'new-1' },
          { id: c.id, collection: null },
          { id: b.id, collection: 'new-1' },
        ],
      },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.deepEqual(saved.data.works.map((w) => w.title), ['A', 'C', 'B']);
    const series = saved.data.collections[0];
    assert.equal(series.title, 'Series one');
    assert.equal(series.count, 2);

    assert.deepEqual(await titles('/api/users/kenzo/works'), ['A', 'C', 'B']);
    assert.deepEqual(await titles(`/api/users/kenzo/works?collection=${series.id}`), ['A', 'B']);
    const profile = await client(base).get('/api/users/kenzo');
    assert.deepEqual(profile.data.collections, [{ id: series.id, title: 'Series one', count: 2 }]);

    // A new work goes to the top, and can be filed into a collection as it is published.
    const d = await publish(kenzo, 'D', { collection: series.id });
    assert.equal(d.status, 201, JSON.stringify(d.data));
    assert.deepEqual(await titles('/api/users/kenzo/works'), ['D', 'A', 'C', 'B']);
    assert.deepEqual(await titles(`/api/users/kenzo/works?collection=${series.id}`), ['D', 'A', 'B']);
    assert.deepEqual((await client(base).get(`/api/works/${d.data.work.id}`)).data.work.collection, { id: series.id, title: 'Series one' });
    assert.equal((await publish(lena, 'Not yours', { collection: series.id })).status, 400);

    // The page must send every work: if one appeared meanwhile, nothing is saved.
    const stale = await kenzo.put('/api/me/arrangement', {
      json: { collections: [], works: [a, b, c].map((w) => ({ id: w.id, collection: null })) },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.data.error.code, 'changed');
    assert.equal((await lena.put('/api/me/arrangement', { json: { collections: [], works: [{ id: a.id, collection: null }] } })).status, 400);
    const unnamed = await kenzo.put('/api/me/arrangement', { json: { collections: [{ key: series.id, title: '   ' }], works: [] } });
    assert.equal(unnamed.status, 400);
    assert.ok(unnamed.data.error.fields['collection-0']);

    // An empty collection shows to its owner only.
    const all = (await kenzo.get('/api/me/arrangement')).data.works.map((w) => ({ id: w.id, collection: w.collectionId }));
    const withEmpty = await kenzo.put('/api/me/arrangement', {
      json: { collections: [{ key: series.id, title: 'Series one' }, { key: 'new-2', title: 'Later' }], works: all },
    });
    assert.equal(withEmpty.status, 200);
    assert.equal((await kenzo.get('/api/users/kenzo')).data.collections.length, 2);
    assert.equal((await client(base).get('/api/users/kenzo')).data.collections.length, 1);

    // Removing a collection keeps its works on the profile.
    const cleared = await kenzo.put('/api/me/arrangement', { json: { collections: [], works: all.map((w) => ({ id: w.id, collection: null })) } });
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.data.collections, []);
    assert.deepEqual(await titles('/api/users/kenzo/works'), ['D', 'A', 'C', 'B']);
    assert.equal((await client(base).get(`/api/works/${d.data.work.id}`)).data.work.collection, null);
  });

  test('social links keep only the handle and always point at the network itself', async () => {
    const c = client(base);
    await signup(c, 'yara');
    const res = await c.patch('/api/me/profile', {
      json: { links: { instagram: 'https://www.instagram.com/yara.makes/?hl=en', x: '@yara_x', linkedin: 'linkedin.com/in/yara-n', behance: '' } },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.deepEqual(
      res.data.user.links.map((l) => [l.network, l.handle, l.url]),
      [
        ['instagram', 'yara.makes', 'https://www.instagram.com/yara.makes/'],
        ['x', 'yara_x', 'https://x.com/yara_x'],
        ['linkedin', 'yara-n', 'https://www.linkedin.com/in/yara-n'],
      ],
    );

    for (const bad of [{ instagram: 'https://evil.example/yara' }, { x: 'javascript:alert(1)' }, { linkedin: 'https://linkedin.com/company/x' }, { tiktok: 'a b' }]) {
      const r = await c.patch('/api/me/profile', { json: { links: bad } });
      assert.equal(r.status, 400, JSON.stringify(bad));
      assert.ok(r.data.error.fields[`link-${Object.keys(bad)[0]}`]);
    }

    // Only the networks sent change; an empty one is removed; other edits leave links alone.
    await c.patch('/api/me/profile', { json: { links: { x: '' } } });
    await c.patch('/api/me/profile', { json: { bio: 'Posters from Beirut.' } });
    const profile = await client(base).get('/api/users/yara');
    assert.deepEqual(profile.data.user.links.map((l) => l.network), ['instagram', 'linkedin']);
  });
});

describe('audit fixes', () => {
  test('an ADMIN_EMAILS address gives moderation rights only once it is confirmed', async () => {
    const c = client(base);
    await signup(c, 'warden', { email: 'warden@example.com', confirm: false });
    assert.equal((await c.get('/api/admin/reports')).status, 403, 'whoever signs up first with the address is not an admin yet');
    db.prepare('UPDATE users SET email_verified_at = ? WHERE username = ?').run(Date.now(), 'warden');
    assert.equal((await c.get('/api/admin/reports')).status, 200);
  });

  test('a new account is never made admin by what it sends', async () => {
    const c = client(base);
    await signup(c, 'sneaky', { role: 'admin' });
    assert.equal((await c.get('/api/admin/reports')).status, 403);
  });

  test('sign-in pages follow ?next= only inside the site', async () => {
    const c = client(base);
    await signup(c, 'traveller');
    const where = async (next) => (await c.get(`/signin?next=${encodeURIComponent(next)}`, { raw: true })).headers.get('location');
    assert.equal(await where('/explore'), '/explore');
    for (const bad of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', '/\n/evil.example']) {
      const loc = await where(bad);
      assert.equal(loc, '/@traveller', `${JSON.stringify(bad)} went to ${loc}`);
    }
  });

  test('the daily cap answers before the upload is read', async () => {
    const c = client(base);
    await signup(c, 'capped', { confirm: false });
    for (let i = 0; i < config.limits.unconfirmedWorksPerDay; i += 1) {
      assert.equal((await c.post('/api/works', { form: workForm({ w: 80, h: 100 }) })).status, 201);
    }
    const form = new FormData();
    form.append('title', 'No image at all');
    const over = await c.post('/api/works', { form });
    assert.equal(over.status, 403, 'refused for the cap, not for the missing file');
    assert.equal(over.data.error.code, 'unconfirmed');
  });

  test('a tampered page cursor is ignored, not a server error', async () => {
    const c = client(base);
    await signup(c, 'cursorpoker');
    for (const value of [[{ a: 1 }, 'x'], [null, null], ['x'], 'nope', [1e400, 'x']]) {
      const cursor = Buffer.from(JSON.stringify(value)).toString('base64url');
      for (const url of [`/api/explore?cursor=${cursor}`, `/api/users/traveller/works?cursor=${cursor}`]) {
        const res = await c.get(url);
        assert.equal(res.status, 200, `${url} → ${res.status}`);
      }
    }
  });
});

describe('sign in with Google', () => {
  let fake;
  const profiles = new Map();
  const saved = { ...googleEndpoints };

  before(async () => {
    // A stand-in for Google: the code we send back is the key of a profile in `profiles`.
    fake = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/token') {
          const form = new URLSearchParams(body);
          if (form.get('client_secret') !== 'g-secret' || !form.get('code_verifier')) return res.writeHead(400).end('{}');
          return res.end(JSON.stringify({ access_token: form.get('code') }));
        }
        const profile = profiles.get(String(req.headers.authorization).replace('Bearer ', ''));
        if (!profile) return res.writeHead(401).end('{}');
        res.end(JSON.stringify(profile));
      });
    });
    await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
    const at = `http://127.0.0.1:${fake.address().port}`;
    Object.assign(googleEndpoints, { auth: `${at}/auth`, token: `${at}/token`, userinfo: `${at}/userinfo` });
    config.google.clientId = 'g-client';
    config.google.clientSecret = 'g-secret';
  });

  after(() => {
    fake.close();
    Object.assign(googleEndpoints, saved);
    config.google.clientId = '';
    config.google.clientSecret = '';
  });

  // Walks the whole round trip like a browser would, and returns where it ended and the session cookie.
  async function googleSignIn(profile, { next = '', tamper = false } = {}) {
    const key = `code-${Math.random().toString(36).slice(2)}`;
    profiles.set(key, profile);
    const start = await fetch(`${base}/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    const toGoogle = new URL(start.headers.get('location'));
    assert.equal(toGoogle.searchParams.get('client_id'), 'g-client');
    assert.equal(toGoogle.searchParams.get('code_challenge_method'), 'S256');
    const flow = start.headers.getSetCookie().find((c) => c.startsWith('fa1n_google=')).split(';')[0];
    const state = tamper ? 'not-the-state' : toGoogle.searchParams.get('state');
    const back = await fetch(`${base}/auth/google/callback?code=${key}&state=${state}`, { redirect: 'manual', headers: { cookie: flow } });
    const session = back.headers.getSetCookie().find((c) => /^fa1n_session=[^;]/.test(c));
    return { location: back.headers.get('location'), cookie: session ? session.split(';')[0] : null };
  }
  const meWith = async (cookie) => (await fetch(`${base}/api/auth/me`, { headers: { cookie } })).json();

  test('the button shows only once the keys are set', async () => {
    const page = await (await fetch(`${base}/signin`)).text();
    assert.match(page, /"google":true/);
  });

  test('a new person gets a confirmed account with a free username, and comes back to it next time', async () => {
    const profile = { sub: 'g-1001', email: 'Noor.Designs@gmail.com', email_verified: true, name: 'Noor Haddad' };
    const first = await googleSignIn(profile, { next: '/explore' });
    assert.equal(first.location, '/explore');
    const me = (await meWith(first.cookie)).user;
    assert.equal(me.username, 'noor.designs');
    assert.equal(me.displayName, 'Noor Haddad');
    assert.equal(me.emailConfirmed, true);
    assert.equal(me.hasPassword, false);
    const again = await googleSignIn(profile);
    assert.equal(again.location, '/@noor.designs');
    assert.equal((await meWith(again.cookie)).user.id, me.id);
  });

  test('an existing confirmed account is joined by its e-mail and keeps its password', async () => {
    const c = client(base);
    await signup(c, 'hasmail');
    const res = await googleSignIn({ sub: 'g-2002', email: 'hasmail@example.com', email_verified: true, name: 'Someone' });
    assert.equal(res.location, '/@hasmail');
    assert.equal((await meWith(res.cookie)).user.hasPassword, true);
    assert.equal((await c.get('/api/auth/me')).data.user.username, 'hasmail', 'its other sessions stay signed in');
  });

  test('an unconfirmed account taken over by Google loses the password someone else may have set', async () => {
    const squatter = client(base);
    await signup(squatter, 'victim', { confirm: false });
    const res = await googleSignIn({ sub: 'g-3003', email: 'victim@example.com', email_verified: true, name: 'Real Owner' });
    const me = (await meWith(res.cookie)).user;
    assert.equal(me.emailConfirmed, true);
    assert.equal(me.hasPassword, false);
    assert.equal((await squatter.get('/api/auth/me')).data.user, null, 'the earlier session is signed out');
    const tryOld = await client(base).post('/api/auth/signin', { json: { login: 'victim', password: 'correct horse battery' } });
    assert.equal(tryOld.status, 401);
  });

  test('Google must vouch for the e-mail, and the state must match', async () => {
    assert.equal((await googleSignIn({ sub: 'g-4004', email: 'x@example.com', email_verified: false })).location, '/signin?error=google_email');
    const tampered = await googleSignIn({ sub: 'g-4005', email: 'y@example.com', email_verified: true }, { tamper: true });
    assert.equal(tampered.location, '/signin?error=google_failed');
    assert.equal(tampered.cookie, null);
    assert.equal((await googleSignIn({ sub: 'g-4006', email: 'z@example.com', email_verified: true }, { next: '/\\evil.example' })).location.startsWith('/@z'), true);
  });

  test('the Studio Google window ends on a page that tells the Studio tab', async () => {
    const res = await googleSignIn({ sub: 'g-6006', email: 'studio@example.com', email_verified: true, name: 'Studio' }, { next: '/auth/google/done' });
    assert.equal(res.location, '/auth/google/done');
    const done = await (await fetch(`${base}/auth/google/done`, { headers: { cookie: res.cookie } })).text();
    assert.match(done, /You are signed in/);
    assert.match(done, /BroadcastChannel\('fa1n-auth'\)/);
    const signedOut = await (await fetch(`${base}/auth/google/done`)).text();
    assert.match(signedOut, /did not finish/);
  });

  test('a Google-only account adds a password, and deletes itself by typing its username', async () => {
    const res = await googleSignIn({ sub: 'g-5005', email: 'leaver@example.com', email_verified: true, name: 'Leaver' });
    const headers = { cookie: res.cookie, origin: base, 'x-requested-with': 'fa1n', 'content-type': 'application/json' };
    const del = (body) => fetch(`${base}/api/me`, { method: 'DELETE', headers, body: JSON.stringify(body) });
    assert.equal((await del({ username: 'someone-else' })).status, 400);
    const pw = await fetch(`${base}/api/me/password`, { method: 'POST', headers, body: JSON.stringify({ newPassword: 'a fresh long secret' }) });
    assert.equal(pw.status, 200);
    assert.equal((await meWith(res.cookie)).user.hasPassword, true);
    assert.equal((await del({ username: 'leaver' })).status, 401, 'with a password set, the password is asked for again');
    assert.equal((await del({ password: 'a fresh long secret' })).status, 200);
  });
});

describe('e-mail addresses', () => {
  const join = (email, username) =>
    client(base).post('/api/auth/signup', { json: { email, username, displayName: 'X', password: 'correct horse battery' } });

  test('a typo of a big provider gets a suggestion, not an account', async () => {
    const res = await join('lina@gmial.com', 'lina');
    assert.equal(res.status, 400);
    assert.equal(res.data.error.fields.email, 'Did you mean lina@gmail.com?');
  });

  test('throwaway inboxes are refused', async () => {
    for (const email of ['spam@mailinator.com', 'x@yopmail.com', 'y@sub.guerrillamail.com']) {
      const res = await join(email, `t${Math.random().toString(36).slice(2, 8)}`);
      assert.equal(res.status, 400, email);
      assert.match(res.data.error.fields.email, /Throwaway/);
    }
  });

  test('online, the domain must be able to receive mail', async () => {
    const saved = { ...emailDns };
    config.checkEmailDomains = true;
    forgetEmailChecks();
    const nx = (code) => Object.assign(new Error(code), { code });
    emailDns.resolveMx = async (d) => {
      if (d === 'real-studio.test') return [{ exchange: 'mx.real-studio.test', priority: 10 }];
      if (d === 'nomail.test') return [{ exchange: '.', priority: 0 }];
      if (d === 'webonly.test') throw nx('ENODATA');
      if (d === 'slow.test') throw nx('ETIMEOUT');
      throw nx('ENOTFOUND');
    };
    emailDns.resolveAddress = async (d) => d === 'webonly.test';
    try {
      assert.equal((await join('a@real-studio.test', 'realone')).status, 201);
      assert.equal((await join('b@webonly.test', 'webonly')).status, 201, 'no MX but an address: mail still arrives');
      assert.equal((await join('c@slow.test', 'slowdns')).status, 201, 'a DNS hiccup never turns someone away');
      for (const [email, name] of [['d@nomail.test', 'nomail'], ['e@no-such-domain-xyz.test', 'nosuch']]) {
        const res = await join(email, name);
        assert.equal(res.status, 400, email);
        assert.match(res.data.error.fields.email, /cannot receive e-mail/);
      }
    } finally {
      Object.assign(emailDns, saved);
      config.checkEmailDomains = false;
      forgetEmailChecks();
    }
  });

  test('changing to a throwaway address is refused too', async () => {
    const c = client(base);
    await signup(c, 'relocator');
    const res = await c.patch('/api/me/email', { json: { email: 'relocator@yopmail.com', password: 'correct horse battery' } });
    assert.equal(res.status, 400);
    assert.match(res.data.error.fields.email, /Throwaway/);
  });
});

describe('Arabic', () => {
  test('the browser language picks the site language, and a saved choice wins', async () => {
    const { langFromHeader } = await import('../server/i18n.js');
    assert.equal(langFromHeader('ar-SY,ar;q=0.9,en;q=0.8'), 'ar');
    assert.equal(langFromHeader('en-US,en;q=0.9,ar;q=0.8'), 'en');
    assert.equal(langFromHeader('fr-FR,fr;q=0.9,ar;q=0.5'), 'ar', 'the first language we have');
    assert.equal(langFromHeader('fr-FR'), 'en');
    assert.equal(langFromHeader(''), 'en');

    const arabic = await client(base).get('/explore', { headers: { 'accept-language': 'ar' }, origin: false });
    assert.match(arabic.data, /<html lang="ar" dir="rtl"/);
    assert.match(arabic.data, /<title>استكشف · /);

    const chosen = await client(base).get('/explore', { headers: { 'accept-language': 'ar', cookie: 'fa1n_lang=en' }, origin: false });
    assert.match(chosen.data, /<html lang="en"/);
    assert.doesNotMatch(chosen.data, /dir="rtl"/);

    const terms = await client(base).get('/terms', { headers: { cookie: 'fa1n_lang=ar' }, origin: false });
    assert.match(terms.data, /<html lang="ar" dir="rtl"/);
    assert.match(terms.data, /الشروط/);
  });

  test('an account keeps its language, and its e-mails are written in it', async () => {
    const c = client(base);
    const res = await c.post('/api/auth/signup', {
      json: { email: 'arabicreader@example.com', username: 'arabicreader', displayName: 'Arabic reader', password: 'correct horse battery' },
      headers: { 'accept-language': 'ar' },
    });
    assert.equal(res.status, 201);
    assert.equal((await c.get('/api/auth/me')).data.user.lang, 'ar');
    const mail = outbox.findLast((m) => m.to === 'arabicreader@example.com');
    assert.match(mail.subject, /أكّد|تأكيد/);

    assert.equal((await c.patch('/api/me/preferences', { json: { lang: 'en' } })).status, 200);
    assert.equal((await c.get('/api/auth/me')).data.user.lang, 'en');
  });

  test('every Arabic sentence keeps the {names} its English one fills in', async () => {
    const { words } = await import('../public/platform/i18n/ar.js');
    for (const [en, ar] of Object.entries(words)) {
      for (const name of en.match(/\{\w+\}/g) || []) assert.ok(ar.includes(name), `${en} → ${ar} is missing ${name}`);
    }
  });
});

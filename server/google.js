// Sign in with Google (OpenID Connect, authorization-code flow with PKCE). No extra packages: two requests to
// Google from the server, after the person picks their account on Google's own page.
//
//   /auth/google            → sends the visitor to Google with a one-time state (kept in a short cookie)
//   /auth/google/callback   → Google sends them back; we swap the code for their profile and sign them in
//
// Who is who: an account is matched by Google's id for the person (google_sub) first, then by e-mail. Google
// only counts when it says it checked the address (email_verified).
import crypto from 'node:crypto';
import express from 'express';
import { config } from './config.js';
import { hashPassword, startSession } from './auth.js';
import { rateLimit } from './security.js';
import { checkUsername, cleanLine, newToken, normalizeEmail, parseCookies, safeNext } from './util.js';

// Google's addresses. Tests point these at a stand-in server.
export const googleEndpoints = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  userinfo: 'https://openidconnect.googleapis.com/v1/userinfo',
};

export const googleEnabled = () => Boolean(config.google.clientId && config.google.clientSecret);

const COOKIE = 'fa1n_google';
const COOKIE_PATH = '/auth/google';
const redirectUri = () => `${config.publicUrl}/auth/google/callback`;
const b64url = (buf) => Buffer.from(buf).toString('base64url');

function flowCookie(value, maxAge) {
  // SameSite=Lax: Google sends the visitor back with a top-level GET, which Lax cookies come along with.
  const parts = [`${COOKIE}=${value}`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (config.secureCookies) parts.push('Secure');
  return parts.join('; ');
}

function sameText(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// A free username from the address ("sara.k@gmail.com" → "sara.k", then "sara.k4821" if that is taken).
function freeUsername(repo, email, name) {
  const fromText = (text) =>
    String(text || '')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9._]/g, '')
      .replace(/[._]{2,}/g, '.')
      .replace(/^[._]+|[._]+$/g, '')
      .slice(0, 18);
  const free = (u) => checkUsername(u).ok && !repo.userByUsername(u);
  for (const base of [fromText(email.split('@')[0]), fromText(name)]) {
    if (base.length >= 3 && free(base)) return base;
    const stem = base.length >= 3 ? base : `${base}user`.replace(/^[._]+/, '');
    for (let i = 0; i < 8; i += 1) {
      const candidate = `${stem}${crypto.randomInt(1000, 10000)}`;
      if (free(candidate)) return candidate;
    }
  }
  for (;;) {
    const candidate = `user${crypto.randomInt(100000, 1000000)}`;
    if (free(candidate)) return candidate;
  }
}

async function exchange(code, verifier) {
  const tokenRes = await fetch(googleEndpoints.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
  const { access_token: accessToken } = await tokenRes.json();
  if (!accessToken) throw new Error('no access token');
  const infoRes = await fetch(googleEndpoints.userinfo, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!infoRes.ok) throw new Error(`userinfo ${infoRes.status}`);
  return infoRes.json();
}

export function createGoogleRoutes({ repo }) {
  const router = express.Router();
  const back = (res, error) => res.redirect(302, `/signin?error=${error}`);

  router.get('/auth/google', rateLimit('google', 60, 15 * 60 * 1000), (req, res) => {
    if (!googleEnabled()) return back(res, 'google_off');
    const state = newToken(24);
    const verifier = newToken(48);
    const next = safeNext(req.query.next) || '';
    res.append('Set-Cookie', flowCookie([state, verifier, b64url(next)].join('.'), 600));
    const url = new URL(googleEndpoints.auth);
    url.search = new URLSearchParams({
      client_id: config.google.clientId,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    res.redirect(302, url.toString());
  });

  router.get('/auth/google/callback', rateLimit('google', 60, 15 * 60 * 1000), async (req, res) => {
    res.append('Set-Cookie', flowCookie('', 0));
    if (!googleEnabled()) return back(res, 'google_off');
    // The person pressed Cancel on Google's page.
    if (req.query.error) return res.redirect(302, '/signin');

    const [state, verifier, nextB64] = String(parseCookies(req.headers.cookie)[COOKIE] || '').split('.');
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!state || !verifier || !code || !sameText(state, req.query.state || '')) return back(res, 'google_failed');

    let info;
    try {
      info = await exchange(code, verifier);
    } catch (err) {
      console.error('[google] sign-in failed:', err.message);
      return back(res, 'google_failed');
    }
    const sub = typeof info.sub === 'string' && info.sub.length < 100 ? info.sub : '';
    const email = normalizeEmail(info.email);
    if (!sub || !email || info.email_verified !== true) return back(res, 'google_email');

    let user = repo.userByGoogle(sub);
    let isNew = false;
    if (!user) {
      const existing = repo.userByEmail(email);
      if (existing) {
        if (existing.status !== 'active') return back(res, 'suspended');
        if (!existing.email_verified_at) {
          // Nobody proved they own this address yet, so whoever chose its password may not be its owner.
          // Google just proved who is: the old password and any open sessions stop working.
          repo.setPassword(existing.id, await hashPassword(newToken(32)), false);
          repo.deleteUserSessions(existing.id);
          repo.markEmailConfirmed(existing.id);
        }
        user = repo.setGoogle(existing.id, sub);
      } else {
        if (!config.allowSignups) return back(res, 'signups_closed');
        const username = freeUsername(repo, email, info.name);
        try {
          user = repo.createUser({
            email,
            username,
            displayName: cleanLine(info.name, 48) || username,
            passwordHash: await hashPassword(newToken(32)),
            role: 'user',
          });
        } catch (err) {
          if (/UNIQUE/i.test(err.message)) return back(res, 'google_failed');
          throw err;
        }
        repo.setPassword(user.id, user.password_hash, false);
        repo.markEmailConfirmed(user.id);
        user = repo.setGoogle(user.id, sub);
        isNew = true;
      }
    }
    if (user.status !== 'active') return back(res, 'suspended');

    startSession(repo, res, user.id, req.get('user-agent') || '');
    let next = '';
    try {
      next = safeNext(Buffer.from(nextB64 || '', 'base64url').toString('utf8')) || '';
    } catch {
      next = '';
    }
    res.redirect(302, next || `/@${user.username}${isNew ? '?welcome=1' : ''}`);
  });

  return router;
}

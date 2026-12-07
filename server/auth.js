// Passwords are hashed with scrypt; sessions are random tokens kept in an HttpOnly cookie.
// The database stores only a SHA-256 of each token, so a leaked database cannot be used to sign in.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { fail, newToken, parseCookies, sha256 } from './util.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const DAY = 24 * 3600 * 1000;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(String(password).normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// A hash of a random password, used to spend the same time when an account does not exist.
let decoyHash = null;
export async function spendPasswordTime(password) {
  if (!decoyHash) decoyHash = await hashPassword(newToken(12));
  await verifyPassword(password, decoyHash);
}

function cookieHeader(value, maxAgeSeconds) {
  const parts = [`${config.sessionCookie}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (config.secureCookies) parts.push('Secure');
  return parts.join('; ');
}

export function startSession(repo, res, userId, userAgent = '') {
  const token = newToken(32);
  const expiresAt = Date.now() + config.sessionDays * DAY;
  repo.insertSession(sha256(token), userId, expiresAt, userAgent);
  res.append('Set-Cookie', cookieHeader(token, config.sessionDays * 24 * 3600));
  return sha256(token);
}

export function endSession(repo, req, res) {
  if (req.sessionId) repo.deleteSession(req.sessionId);
  res.append('Set-Cookie', cookieHeader('', 0));
}

// Reads the session cookie on every request and puts the signed-in user (if any) on req.user.
export function sessionMiddleware(repo) {
  return (req, res, next) => {
    req.user = null;
    req.sessionId = null;
    const token = parseCookies(req.headers.cookie)[config.sessionCookie];
    if (!token || token.length > 100) return next();

    const id = sha256(token);
    const row = repo.sessionWithUser(id);
    if (!row) {
      res.append('Set-Cookie', cookieHeader('', 0));
      return next();
    }
    if (row.status !== 'active') {
      repo.deleteSession(id);
      res.append('Set-Cookie', cookieHeader('', 0));
      return next();
    }

    // Sliding expiry: an active visitor stays signed in; refresh at most once a day.
    if (Date.now() - row.last_seen_at > DAY) {
      const expiresAt = Date.now() + config.sessionDays * DAY;
      repo.touchSession(id, expiresAt);
      res.append('Set-Cookie', cookieHeader(token, config.sessionDays * 24 * 3600));
    }

    const { session_id: _s, expires_at: _e, last_seen_at: _l, ...user } = row;
    req.user = user;
    req.sessionId = id;
    next();
  };
}

export function requireUser(req) {
  if (!req.user) fail(401, 'auth_required', 'Sign in to continue.');
  return req.user;
}

// Counts as confirmed when confirmation is switched off for the whole site.
export function isConfirmed(user) {
  return Boolean(user && (!config.verifyEmail || user.email_verified_at));
}

export function requireConfirmed(user, message = 'Confirm your e-mail first: the link is in your inbox. You can send it again from Settings.') {
  if (!isConfirmed(user)) fail(403, 'unconfirmed', message);
}

// An address in ADMIN_EMAILS counts only once its owner has confirmed it; otherwise whoever signed up first
// with that address (without owning it) would get moderation rights.
export function isAdmin(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return config.adminEmails.includes(String(user.email).toLowerCase()) && isConfirmed(user);
}

import crypto from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function newId(length = 12) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

export function newToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export const now = () => Date.now();

export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const fail = (status, code, message, fields) => {
  throw new HttpError(status, code, message, fields);
};

// ───────────── Text input ─────────────

// Control characters, zero-width marks and bidi overrides: never useful in names, and they enable spoofing.
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

export function cleanLine(value, max) {
  return String(value ?? '')
    .replace(INVISIBLE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

export function cleanText(value, max, maxLines = 12) {
  const lines = String(value ?? '')
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd());
  // Collapse runs of blank lines and cap the number of lines.
  const kept = [];
  for (const line of lines) {
    if (line.trim() === '' && (kept.length === 0 || kept[kept.length - 1].trim() === '')) continue;
    kept.push(line);
  }
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  return kept.slice(0, maxLines).join('\n').trim().slice(0, max);
}

// ───────────── Accounts ─────────────

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

export const RESERVED_USERNAMES = new Set([
  'about', 'account', 'accounts', 'admin', 'administrator', 'api', 'app', 'assets', 'auth', 'blog', 'contact',
  'calligraphy', 'dashboard', 'delete', 'download', 'edit', 'explore', 'fa1n', 'faq', 'feed', 'follow', 'followers', 'following',
  'fonts', 'forgot', 'help', 'home', 'image-assets-ys', 'index', 'legal', 'login', 'logout', 'me', 'media', 'mod',
  'moderator', 'new', 'news', 'nour', 'null', 'official', 'p', 'platform', 'popular', 'presets', 'privacy', 'profile', 'publish',
  'register', 'reset', 'root', 'search', 'security', 'settings', 'signin', 'signout', 'signup', 'sitemap', 'staff',
  'static', 'status', 'studio', 'support', 'system', 'team', 'terms', 'undefined', 'upload', 'user', 'users', 'vendor', 'work',
  'works', 'www',
]);

// staff: the site's admins may take a short name, or one of numbers only (like @1); everyone else needs
// at least 3 characters with a letter among them.
export function checkUsername(value, { staff = false } = {}) {
  const username = String(value ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!username) return { ok: false, username, reason: 'At least 3 characters.' };
  if (!staff && username.length < 3) return { ok: false, username, reason: 'At least 3 characters.' };
  if (username.length > 24) return { ok: false, username, reason: 'At most 24 characters.' };
  if (!/^[a-z0-9._]+$/.test(username)) return { ok: false, username, reason: 'Use letters, numbers, dots and underscores.' };
  if (!/^[a-z0-9]/.test(username) || !/[a-z0-9]$/.test(username)) {
    return { ok: false, username, reason: 'Start and end with a letter or number.' };
  }
  if (/[._]{2,}/.test(username)) return { ok: false, username, reason: 'No two dots or underscores in a row.' };
  if (!staff && !/[a-z]/.test(username)) return { ok: false, username, reason: 'Include at least one letter.' };
  if (RESERVED_USERNAMES.has(username)) return { ok: false, username, reason: 'That name is reserved.' };
  return { ok: true, username };
}

const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop',
  '11111111', '00000000', 'iloveyou', 'abcdefgh', 'abc12345', 'letmein1', 'welcome1', 'admin123', 'passw0rd',
]);

export function checkPassword(value) {
  const password = String(value ?? '');
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 200) return 'Use at most 200 characters.';
  if (/^(.)\1+$/.test(password) || COMMON_PASSWORDS.has(password.toLowerCase())) return 'That password is too easy to guess.';
  return null;
}

export function cleanWebsite(value) {
  let url = String(value ?? '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) return null;
    if (parsed.username || parsed.password) return null;
    const out = parsed.toString();
    return out.length > 200 ? null : out;
  } catch {
    return null;
  }
}

// ───────────── Cookies ─────────────

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (!key || key in out) continue;
    const raw = part.slice(i + 1).trim().replace(/^"(.*)"$/, '$1');
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

// ───────────── Cursors (keyset pagination) ─────────────

export function encodeCursor(values) {
  return Buffer.from(JSON.stringify(values)).toString('base64url');
}

// A ?next= target is followed only when it stays on this site. Browsers read "/\host" like "//host" and drop
// tabs and newlines, so a plain "starts with one slash" test lets an attacker send people to another site.
export function safeNext(value) {
  if (typeof value !== 'string' || value.length > 500 || !value.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value, 'http://fa1n.invalid');
    return url.origin === 'http://fa1n.invalid' && !value.startsWith('//') ? value : null;
  } catch {
    return null;
  }
}

export function decodeCursor(value, length) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8'));
    // Only plain strings and finite numbers: anything else would reach SQL as a bad parameter (a 500).
    const ok = (v) => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
    if (Array.isArray(parsed) && parsed.length === length && parsed.every(ok)) return parsed;
  } catch {
    /* fall through */
  }
  return null;
}

// ───────────── HTML ─────────────

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// JSON that is safe inside an inline <script>.
export function scriptJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

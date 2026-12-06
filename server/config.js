// Every setting lives here and is read from the environment (or a .env file next to package.json).
// See .env.example for what each one does.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const port = Number(env.PORT || 3000);

function list(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value));
}

// "1" means one proxy hop; "true"/"false" turn trust on or off; anything else is a list of addresses.
function trustSetting(value, fallback) {
  if (value === undefined || value === '') return fallback;
  if (/^\d+$/.test(value)) return Number(value);
  if (/^(true|false)$/i.test(value)) return value.toLowerCase() === 'true';
  return value;
}

const publicUrl = String(env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, '');
const secureCookies = bool(env.SECURE_COOKIES, publicUrl.startsWith('https://'));

export const config = {
  root: ROOT,
  isProd,
  port,
  host: env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),
  publicUrl,
  publicOrigin: new URL(publicUrl).origin,

  // The working name and signature. The editor, every page, e-mails and link previews read them from here.
  siteName: env.SITE_NAME || 'FA1N',
  siteSign: env.SITE_SIGN || 'Created by · Nour',
  siteTagline: env.SITE_TAGLINE || 'Turn your photo into a measured poster.',
  // Shown on the privacy page. Leave empty to hide it.
  contactEmail: env.CONTACT_EMAIL || '',

  publicDir: path.join(ROOT, 'public'),
  dataDir: path.resolve(ROOT, env.DATA_DIR || 'data'),

  // How many reverse proxies sit in front of the app (Caddy, Railway, Render...). Needed for correct client IPs.
  trustProxy: trustSetting(env.TRUST_PROXY, isProd ? 1 : false),

  secureCookies,
  sessionCookie: secureCookies ? '__Host-fa1n_session' : 'fa1n_session',
  sessionDays: Number(env.SESSION_DAYS || 30),

  allowSignups: bool(env.ALLOW_SIGNUPS, true),
  adminEmails: list(env.ADMIN_EMAILS),

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: bool(env.SMTP_SECURE, Number(env.SMTP_PORT) === 465),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || '',
  },

  limits: {
    originalBytes: 40 * 1024 * 1024,
    displayBytes: 10 * 1024 * 1024,
    thumbBytes: 4 * 1024 * 1024,
    avatarBytes: 4 * 1024 * 1024,
    maxSide: 10000,
    worksPerDay: Number(env.WORKS_PER_DAY || 60),
  },
};

if (isProd && publicUrl.startsWith('http://localhost')) {
  console.warn('[config] PUBLIC_URL is not set. Set it to your real address, e.g. https://fa1n.studio');
}

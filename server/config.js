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
  // Ask DNS whether a new address's domain can receive mail (see emailcheck.js). On by default online.
  checkEmailDomains: bool(env.CHECK_EMAIL_DOMAINS, isProd),
  adminEmails: list(env.ADMIN_EMAILS),

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: bool(env.SMTP_SECURE, Number(env.SMTP_PORT) === 465),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || '',
  },

  // New accounts confirm their e-mail by link. Until they do, their works stay out of Explore and search
  // engines, and they cannot appreciate or follow. On by default wherever e-mail can be sent, and while
  // developing (the link is printed in the terminal). Online without SMTP it is off, or nobody could confirm.
  verifyEmail: bool(env.VERIFY_EMAIL, Boolean(env.SMTP_HOST && env.MAIL_FROM) || !isProd),

  // Cloudflare Turnstile on sign-up: a bot check without puzzles. Off until both keys are set.
  turnstile: {
    siteKey: env.TURNSTILE_SITE_KEY || '',
    secretKey: env.TURNSTILE_SECRET_KEY || '',
  },

  // Sign in with Google. Off until both are set (Google Cloud → APIs & Services → Credentials → OAuth client ID,
  // type "Web application", redirect URI <PUBLIC_URL>/auth/google/callback). See DEPLOY.ar.md.
  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    clientSecret: env.GOOGLE_CLIENT_SECRET || '',
  },

  // Visitor counts without cookies: Cloudflare Web Analytics (free) or Plausible. Off until one is set.
  analytics: {
    cloudflareToken: env.CF_ANALYTICS_TOKEN || '',
    plausibleDomain: env.PLAUSIBLE_DOMAIN || '',
    plausibleScript: env.PLAUSIBLE_SCRIPT || 'https://plausible.io/js/script.js',
  },

  limits: {
    // The Studio never makes a poster above 2000 px a side, so even a noisy PNG stays well under this.
    originalBytes: 20 * 1024 * 1024,
    displayBytes: 10 * 1024 * 1024,
    thumbBytes: 4 * 1024 * 1024,
    avatarBytes: 4 * 1024 * 1024,
    maxSide: 10000,
    worksPerDay: Number(env.WORKS_PER_DAY || 60),
    // Until the e-mail is confirmed, an account can publish only a few works a day.
    unconfirmedWorksPerDay: 6,
  },
};

if (isProd && publicUrl.startsWith('http://localhost')) {
  console.warn('[config] PUBLIC_URL is not set. Set it to your real address, e.g. https://fa1n.studio');
}
if (isProd && !(config.smtp.host && config.smtp.from)) {
  console.warn(
    `[config] E-mail (SMTP_*) is not set: password-reset links only appear in this log${config.verifyEmail ? ', and so do e-mail confirmation links' : ', and new accounts are not asked to confirm their e-mail'}.`,
  );
}

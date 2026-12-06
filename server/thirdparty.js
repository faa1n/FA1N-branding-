// The only outside code a page may load: Cloudflare Turnstile (the bot check on sign-up) and a
// cookie-free visitor counter (Cloudflare Web Analytics or Plausible). Each stays off until its
// settings are filled in, and the Content Security Policy only opens up for what is on.
import { config } from './config.js';
import { escapeHtml } from './util.js';

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const TURNSTILE_VERIFY = `${TURNSTILE_ORIGIN}/turnstile/v0/siteverify`;
const CF_BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';

// ───────────── Turnstile ─────────────

export const turnstileEnabled = () => Boolean(config.turnstile.siteKey && config.turnstile.secretKey);

// true: a person. false: the check failed. null: Cloudflare could not be reached, so we cannot tell.
export async function verifyHuman(token, ip) {
  if (!turnstileEnabled()) return true;
  const response = String(token || '');
  if (!response || response.length > 2048) return false;
  try {
    const res = await fetch(TURNSTILE_VERIFY, {
      method: 'POST',
      body: new URLSearchParams({ secret: config.turnstile.secretKey, response, remoteip: ip || '' }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    if (data.success !== true) return false;
    if (data.action && data.action !== 'signup') return false;
    // Online, the token must have been made on this site's own pages.
    if (config.isProd && data.hostname && data.hostname !== new URL(config.publicUrl).hostname) return false;
    return true;
  } catch (err) {
    console.error('[turnstile] could not reach Cloudflare:', err.message);
    return null;
  }
}

// ───────────── Visitor analytics ─────────────

function plausibleOrigin() {
  try {
    return new URL(config.analytics.plausibleScript).origin;
  } catch {
    return null;
  }
}

// The provider's name for the privacy page, or '' when visitor counting is off.
export function analyticsName() {
  if (config.analytics.cloudflareToken) return 'Cloudflare Web Analytics';
  if (config.analytics.plausibleDomain && plausibleOrigin()) return 'Plausible Analytics';
  return '';
}

export function analyticsTag() {
  const a = config.analytics;
  if (a.cloudflareToken) {
    const beacon = escapeHtml(JSON.stringify({ token: a.cloudflareToken }));
    return `<script defer src="${CF_BEACON}" data-cf-beacon="${beacon}"></script>`;
  }
  if (a.plausibleDomain && plausibleOrigin()) {
    return `<script defer data-domain="${escapeHtml(a.plausibleDomain)}" src="${escapeHtml(a.plausibleScript)}"></script>`;
  }
  return '';
}

// ───────────── Content Security Policy ─────────────

export function cspSources() {
  const script = [];
  const connect = [];
  const frame = [];
  if (turnstileEnabled()) {
    script.push(TURNSTILE_ORIGIN);
    frame.push(TURNSTILE_ORIGIN);
  }
  if (config.analytics.cloudflareToken) {
    script.push('https://static.cloudflareinsights.com');
    connect.push('https://cloudflareinsights.com');
  } else if (config.analytics.plausibleDomain && plausibleOrigin()) {
    script.push(plausibleOrigin());
    connect.push(plausibleOrigin());
  }
  return { script, connect, frame };
}

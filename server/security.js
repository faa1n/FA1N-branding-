import { config } from './config.js';
import { cspSources } from './thirdparty.js';
import { HttpError } from './util.js';

// The editor page ships its own inline scripts and styles, so 'unsafe-inline' stays; everything else is locked
// to this site, plus the Turnstile and analytics hosts when those are switched on.
function csp() {
  const extra = cspSources();
  const list = (base, more) => [base, ...more].join(' ');
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets Calligraphy's cut-out compile its WebAssembly runtime (public/vendor); it allows
    // no JavaScript eval.
    list("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", extra.script),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    list("connect-src 'self'", extra.connect),
    extra.frame.length ? list("frame-src 'self'", extra.frame) : '',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]
    .filter(Boolean)
    .join('; ');
}

export function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', csp());
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

// Uploaded files are only ever images: never let a browser treat one as a page.
export function mediaHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

// Cross-site request forgery: every state-changing API call must come from our own pages.
// Browsers cannot attach the custom header cross-site without a CORS preflight, which this server never grants.
export function sameOriginGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origin = req.get('origin');
  if (origin) {
    let host = null;
    try {
      host = new URL(origin).host;
    } catch {
      /* invalid origin */
    }
    const allowed = host && (host === req.get('host') || origin === config.publicOrigin);
    if (!allowed) return next(new HttpError(403, 'bad_origin', 'This request came from another site.'));
  } else {
    const site = req.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') {
      return next(new HttpError(403, 'bad_origin', 'This request came from another site.'));
    }
  }

  if (req.get('x-requested-with') !== 'fa1n') {
    return next(new HttpError(403, 'bad_request', 'Missing request header.'));
  }
  next();
}

// A small in-memory limiter: enough for one server. Keys are an action name plus the client IP (or user).
const buckets = new Map();
setInterval(() => {
  const t = Date.now();
  for (const [key, b] of buckets) if (b.reset <= t) buckets.delete(key);
}, 60 * 1000).unref();

export function hit(key, max, windowMs) {
  const t = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset <= t) {
    b = { count: 0, reset: t + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return { ok: b.count <= max, retryAfter: Math.ceil((b.reset - t) / 1000) };
}

export function rateLimit(name, max, windowMs, keyFn = (req) => req.ip) {
  return (req, res, next) => {
    const r = hit(`${name}:${keyFn(req)}`, max, windowMs);
    if (r.ok) return next();
    res.setHeader('Retry-After', String(r.retryAfter));
    next(new HttpError(429, 'rate_limited', 'Too many attempts. Wait a moment and try again.'));
  };
}

export function resetRateLimits() {
  buckets.clear();
}

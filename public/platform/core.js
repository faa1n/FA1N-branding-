// Shared front-end for every page: talking to the server, the account, the top bar, dialogs, toasts,
// gallery tiles and image helpers. No framework: plain modules the browser loads directly.

import { countOf, isAr, locale, setLang, t } from './i18n.js';

export { isAr, t } from './i18n.js';

const BOOT = window.__FA1N__ || {};
export const site = BOOT.site || { name: 'FA1N', sign: '', url: location.origin, signups: true };
export const page = BOOT.page || null;

// ───────────── Safe HTML ─────────────

class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const raw = (s) => new Safe(String(s ?? ''));

function piece(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(piece).join('');
  return esc(v);
}

// Tagged template: every interpolated value is escaped unless wrapped in raw() or another h``.
export function h(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += piece(v) + strings[i + 1];
  });
  return new Safe(out);
}

export const safeUrl = (u) => (/^(https?:\/\/|\/(?!\/))/i.test(String(u || '')) ? String(u) : '#');

export function $(sel, root = document) {
  return root.querySelector(sel);
}

export function $$(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

// ───────────── Icons (stroke icons, drawn in currentColor) ─────────────

const svg = (body, extra = '') =>
  raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ${extra}>${body}</svg>`);

export const icon = {
  expand: () => svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  undo: () => svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 'class="fx-dir"'),
  // The like: a faceted heart, all straight edges and mitred corners, in the same drawn-with-a-ruler language
  // as the posters.
  heart: () => svg('<path d="M12 20.5L3 11.5V6.5L6.5 3h3L12 5.5 14.5 3h3L21 6.5v5z" stroke-linejoin="miter" stroke-miterlimit="8"/>'),
  star: () => svg('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>'),
  // Arrows that point along the reading direction carry fx-dir: they turn round on Arabic pages.
  arrow: () => svg('<path d="M4 12h15M13 6l6 6-6 6"/>', 'class="fx-dir"'),
  back: () => svg('<path d="M15 5l-7 7 7 7"/>', 'class="fx-dir"'),
  arrowUpRight: () => svg('<path d="M7 17L17 7M8 7h9v9"/>', 'class="fx-dir"'),
  download: () => svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  share: () => svg('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  plus: () => svg('<path d="M12 5v14M5 12h14"/>'),
  close: () => svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: () => svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  more: () => svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  chevron: () => svg('<path d="M6 9l6 6 6-6"/>'),
  user: () => svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  settings: () =>
    svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'),
  logout: () => svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>'),
  compass: () => svg('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
  studio: () => svg('<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>'),
  pin: () => svg('<path d="M12 17v5M8 3h8l-1 6 3 3v2H6v-2l3-3z"/>'),
  edit: () => svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  trash: () => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  link: () => svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  mapPin: () => svg('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  globe: () => svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  calendar: () => svg('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  eye: () => svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  flag: () => svg('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  image: () => svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
  upload: () => svg('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  mail: () => svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>'),
  bell: () => svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
  grip: () => svg('<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>', 'fill="currentColor"'),
  up: () => svg('<path d="M6 15l6-6 6 6"/>'),
  down: () => svg('<path d="M6 9l6 6 6-6"/>'),
  layers: () => svg('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'),
};

// ───────────── Server ─────────────

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Something went wrong. Try again.');
    this.status = status;
    this.code = body?.error?.code || 'error';
    this.fields = body?.error?.fields || null;
  }
}

export async function api(method, url, body) {
  const headers = { 'x-requested-with': 'fa1n', accept: 'application/json' };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${url}`, { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, { error: { code: 'offline', message: 'Could not reach the server. Check your connection.' } });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// Upload with a progress callback (fetch cannot report upload progress).
export function upload(url, form, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api${url}`);
    xhr.setRequestHeader('x-requested-with', 'fa1n');
    xhr.setRequestHeader('accept', 'application/json');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      const data = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data));
    };
    xhr.onerror = () => reject(new ApiError(0, { error: { message: 'The upload was interrupted. Check your connection and try again.' } }));
    xhr.send(form);
  });
}

// ───────────── The signed-in person ─────────────

let me = BOOT.me || null;
const listeners = new Set();

export const getMe = () => me;

export function setMe(user) {
  me = user || null;
  listeners.forEach((fn) => fn(me));
}

export function onMe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let refreshedAt = Date.now();
export async function refreshMe() {
  refreshedAt = Date.now();
  const { user } = await api('GET', '/auth/me');
  setMe(user);
  return user;
}

// Coming back to a tab after a while picks up new notifications (and anything else that changed).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && me && Date.now() - refreshedAt > 60 * 1000) refreshMe().catch(() => {});
});

// ───────────── The installed app ─────────────

// The service worker only gives the installed app a page for when there is no connection (see /sw.js).
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}), { once: true });
}

// Browsers that install a site from a button (Chrome, Edge, Android) get "Install the app" in the account
// menu; Safari installs from Share, then Add to Home Screen.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  installPrompt = e;
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
});

// Phones always get the menu item (desktop only when the browser offers its own install button). Opened from
// the home screen already, it is gone.
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isPhone = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canInstall = () => !isInstalled() && (installPrompt || isPhone());

// Where the browser keeps "Add to Home Screen". A page cannot press it itself (the share sheet a page opens
// leaves it out), so this shows the three taps, pointing at the browser's own buttons.
function installSteps() {
  const apple = isApple();
  const steps = apple
    ? [
        [icon.more(), t('Tap the ••• button next to the address bar, then Share.'), t('In some browsers the Share button sits right in the address bar.')],
        [icon.plus(), t('Scroll down and choose Add to Home Screen.'), t('Not in the list? Tap View More at the bottom.')],
        [icon.check(), t('Tap Add.'), t('FA1N opens from your home screen, full screen, like any app.')],
      ]
    : [
        [icon.more(), t('Open the browser menu (⋮ at the top or bottom).'), ''],
        [icon.plus(), t('Choose Install app or Add to Home screen.'), ''],
        [icon.check(), t('Tap Install.'), t('FA1N opens from your home screen, full screen, like any app.')],
      ];
  const sheet = openSheet({
    label: t('Install the app'),
    content: h`
      <div class="fx-install">
        <span class="fx-install__icon" aria-hidden="true"><img src="/apple-touch-icon.png" alt="" width="64" height="64"></span>
        <h2>Install the app</h2>
        <p class="fx-muted">FA1N on your home screen: one tap to open, no browser bars.</p>
        <ol class="fx-install__steps">
          ${steps.map(([ic, title, note], i) => h`<li><span class="fx-install__n" aria-hidden="true">${ic}</span>
            <div><b>${t('Step {n}', { n: i + 1 })}</b><p>${title}</p>${note ? h`<small>${note}</small>` : ''}</div></li>`)}
        </ol>
        <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="button" data-done>Got it</button>
      </div>`,
  });
  sheet.body.querySelector('[data-done]').addEventListener('click', () => sheet.close());
}

export async function installApp() {
  const prompt = installPrompt;
  if (prompt) {
    installPrompt = null;
    prompt.prompt();
    await prompt.userChoice.catch(() => {});
    return;
  }
  installSteps();
}

export async function signOut() {
  await api('POST', '/auth/signout').catch(() => {});
  setMe(null);
}

const AUTH_PAGES = ['/signin', '/signup', '/forgot-password', '/reset-password', '/confirm-email', '/unsubscribe'];

export function signInUrl(next) {
  if (next === undefined) {
    // From an account page, keep the place the person was heading to, not the account page itself.
    if (AUTH_PAGES.includes(location.pathname)) {
      const kept = new URLSearchParams(location.search).get('next');
      return kept ? `/signin?next=${encodeURIComponent(kept)}` : '/signin';
    }
    next = location.pathname + location.search;
  }
  return `/signin?next=${encodeURIComponent(next)}`;
}

// ───────────── E-mail confirmation ─────────────

// True while the site asks this person to confirm their e-mail.
export const needsConfirmation = (user = me) => Boolean(user && site.confirmEmail && !user.emailConfirmed);

// Sends another confirmation link. Shows the outcome as a toast; resolves true when a link went out.
export async function resendConfirmation(button) {
  if (button) busy(button, true);
  try {
    const res = await api('POST', '/me/confirm-email');
    if (res.confirmed) {
      await refreshMe().catch(() => {});
      toast('Your e-mail is already confirmed.');
      return false;
    }
    toast(res.emailEnabled ? `A new link is on its way to ${me?.email}.` : 'E-mail is not set up on this server yet. The link is in the server log.', { duration: 5000 });
    return true;
  } catch (err) {
    toast(err.message, { duration: 5000 });
    return false;
  } finally {
    if (button) busy(button, false);
  }
}

// A slim bar under the top bar until the e-mail is confirmed.
function renderConfirmBar() {
  const bar = $('.fx-topbar');
  if (!bar || AUTH_PAGES.includes(location.pathname)) return;
  const paint = () => {
    $('.fx-confirm')?.remove();
    if (!needsConfirmation()) return;
    bar.insertAdjacentHTML(
      'afterend',
      String(h`
        <div class="fx-confirm" role="status">
          <span class="fx-confirm__mark" aria-hidden="true">${icon.mail()}</span>
          <p><strong>Confirm your e-mail.</strong> We sent a link to <b>${me.email}</b>. Until you open it, your works stay out of Explore and you cannot appreciate or follow.</p>
          <button class="fx-btn fx-btn--sm fx-btn--quiet" type="button" data-resend>Send it again</button>
        </div>`),
    );
    const resend = $('.fx-confirm [data-resend]');
    resend.addEventListener('click', () => resendConfirmation(resend));
  };
  paint();
  onMe(paint);
}

// ───────────── Bot check (Cloudflare Turnstile) ─────────────

let turnstileScript = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileScript) {
    turnstileScript = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => {
        turnstileScript = null;
        s.remove();
        reject(new Error('blocked'));
      };
      document.head.appendChild(s);
    });
  }
  return turnstileScript;
}

const humanError = (message) => new ApiError(0, { error: { code: 'not_human', message } });

// Puts the check in `slot` (it stays invisible unless Cloudflare needs a click). Returns null when the site
// does not use it; otherwise { token(), reset() }: token() waits for a fresh answer, reset() asks for another.
export function humanCheck(slot) {
  if (!site.turnstile || !slot) return null;
  let widget = null;
  let token = '';
  let broken = '';
  let waiters = [];
  const settle = (value) => {
    token = value;
    waiters.splice(0).forEach((w) => w.resolve(value));
  };
  const breakWith = (message) => {
    broken = message;
    waiters.splice(0).forEach((w) => w.reject(humanError(message)));
  };

  loadTurnstile()
    .then((ts) => {
      if (!slot.isConnected) return;
      widget = ts.render(slot, {
        sitekey: site.turnstile,
        action: 'signup',
        theme: 'dark',
        appearance: 'interaction-only',
        size: 'flexible',
        callback: settle,
        'expired-callback': () => {
          token = '';
        },
        'error-callback': () => breakWith('The check that you are a person could not finish. Reload the page and try again.'),
      });
    })
    .catch(() => breakWith('The sign-up check could not load. If a blocker is on, allow challenges.cloudflare.com and reload.'));

  return {
    token() {
      if (token) return Promise.resolve(token);
      if (broken) return Promise.reject(humanError(broken));
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject };
        waiters.push(waiter);
        setTimeout(() => {
          if (!waiters.includes(waiter)) return;
          waiters = waiters.filter((w) => w !== waiter);
          reject(humanError('Still checking that you are a person. Wait a second and try again.'));
        }, 20000);
      });
    },
    // A token works once, so every attempt after the first needs a new one.
    reset() {
      token = '';
      broken = '';
      if (widget !== null && window.turnstile) window.turnstile.reset(widget);
    },
  };
}

// ───────────── Usernames ─────────────

export const siteHost = (() => {
  try {
    return new URL(site.url || location.origin).host;
  } catch {
    return location.host;
  }
})();

// "Nour Al-Mohamad" → "nour.al.mohamad" (letters without accents, digits, single dots).
export function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 24)
    .replace(/[._]+$/, '');
}

// A username field that tidies what is typed, suggests a name from `nameInput` until the person
// types their own, and says at once whether it is free.
export function watchUsername({ input, ok, err, nameInput = null, current = () => null }) {
  let touched = Boolean(input.value);
  let timer = 0;
  let seq = 0;
  const check = () => {
    clearTimeout(timer);
    seq += 1;
    ok.textContent = '';
    err.textContent = '';
    input.removeAttribute('aria-invalid');
    const value = input.value.trim();
    if (!value || value === current()) return;
    const mine = seq;
    timer = setTimeout(async () => {
      try {
        const res = await api('GET', `/users/check?username=${encodeURIComponent(value)}`);
        if (mine !== seq) return;
        if (res.available) ok.textContent = `${siteHost}/@${res.username} is free.`;
        else {
          err.textContent = res.reason || 'Not available.';
          input.setAttribute('aria-invalid', 'true');
        }
      } catch {
        /* the server checks again on submit */
      }
    }, 320);
  };
  nameInput?.addEventListener('input', () => {
    if (touched) return;
    input.value = slugify(nameInput.value);
    check();
  });
  input.addEventListener('input', () => {
    touched = input.value !== '';
    const clean = input.value.replace(/^@+/, '').toLowerCase();
    if (clean !== input.value) input.value = clean;
    check();
  });
}

// ───────────── Formatting ─────────────

const numberFmt = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
export const formatCount = (n) => numberFmt.format(Number(n) || 0);
export const plural = (n, one, many) => countOf(n, one, many, formatCount(n));

export function formatDate(iso, style = 'long') {
  const d = new Date(iso);
  if (style === 'month') return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return t('just now');
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of units) if (s >= size) return rtf.format(-Math.floor(s / size), unit);
  return t('just now');
}

// In Arabic the numbers keep their order (width × height) inside an isolated left-to-right run.
export const sizeLabel = (w, h) => (isAr ? `\u2066${w} × ${h}\u2069 بكسل` : `${w} × ${h} px`);

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const chars = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : String(name || '?').slice(0, 2);
  return chars.toUpperCase();
}

export function avatar(user, size = '') {
  const cls = `fx-avatar${size ? ` fx-avatar--${size}` : ''}`;
  if (user?.avatarUrl) return h`<span class="${cls}"><img src="${user.avatarUrl}" alt="" loading="lazy" decoding="async"></span>`;
  return h`<span class="${cls}" aria-hidden="true" translate="no">${initials(user?.displayName || user?.username)}</span>`;
}

// ───────────── Toasts ─────────────

let toastHost;
export function toast(message, { html = false, duration } = {}) {
  // Long messages stay up long enough to read.
  if (duration === undefined) duration = Math.min(9000, Math.max(3400, String(message).replace(/<[^>]*>/g, '').length * 55));
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'fx-toasts';
    toastHost.setAttribute('role', 'status');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
  }
  const el = document.createElement('div');
  el.className = 'fx-toast';
  if (html) el.innerHTML = String(message);
  else el.textContent = message;
  toastHost.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 240);
  }, duration);
}

// ───────────── Dialogs ─────────────

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openSheet({ content, wide = false, label = 'Dialog', onClose, dismissible = true } = {}) {
  const lastFocus = document.activeElement;
  const scrim = document.createElement('div');
  scrim.className = 'fx-scrim';
  scrim.innerHTML = String(h`
    <div class="fx-sheet${wide ? ' fx-sheet--wide' : ''}" role="dialog" aria-modal="true" aria-label="${label}">
      <button class="fx-sheet__close" type="button" aria-label="Close">${icon.close()}</button>
      <div class="fx-sheet__content"></div>
    </div>`);
  const sheet = scrim.querySelector('.fx-sheet');
  const body = scrim.querySelector('.fx-sheet__content');
  if (content instanceof Node) body.appendChild(content);
  else body.innerHTML = String(content ?? '');

  let closed = false;
  const api_ = {
    el: sheet,
    body,
    dismissible,
    close(result) {
      if (closed) return;
      closed = true;
      scrim.classList.add('is-leaving');
      setTimeout(() => {
        scrim.remove();
        if (!document.querySelector('.fx-scrim')) document.documentElement.style.overflow = '';
      }, 200);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      onClose?.(result);
    },
  };

  function onKey(e) {
    if (e.key === 'Escape' && api_.dismissible) {
      e.preventDefault();
      e.stopPropagation();
      api_.close();
    } else if (e.key === 'Tab') {
      const items = $$(FOCUSABLE, sheet).filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    // Keys typed in a dialog never reach the page behind it (the Studio listens for Enter and Cmd+Z).
    e.stopPropagation();
  }

  scrim.addEventListener('mousedown', (e) => {
    if (e.target === scrim && api_.dismissible) api_.close();
  });
  scrim.querySelector('.fx-sheet__close').addEventListener('click', () => api_.dismissible && api_.close());
  // Listening on the dialog itself: controls inside still get their keys, the page behind never does.
  scrim.addEventListener('keydown', onKey);
  document.body.appendChild(scrim);
  document.documentElement.style.overflow = 'hidden';

  requestAnimationFrame(() => {
    const target = $('[autofocus]', sheet) || $$(FOCUSABLE, sheet).find((n) => !n.classList.contains('fx-sheet__close'));
    (target || sheet).focus({ preventScroll: true });
  });
  return api_;
}

// A yes/no question; with `password: true` it also asks for the account password.
export function confirmSheet({ title, body, confirmLabel = 'Confirm', password = false, typeToConfirm = null }) {
  return new Promise((resolve) => {
    let answered = false;
    const content = h`
      <h2>${title}</h2>
      <p>${body}</p>
      <form class="fx-form" novalidate>
        ${typeToConfirm ? h`<label class="fx-field"><span class="fx-label"><span>Type ${typeToConfirm} to confirm</span></span>
          <input class="fx-input" name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>` : ''}
        ${password ? h`<label class="fx-field"><span class="fx-label">Your password</span>
          <input class="fx-input" type="password" name="password" autocomplete="current-password" required>
          <p class="fx-error" data-error="password"></p></label>` : ''}
        <div class="fx-sheet__actions">
          <button class="fx-btn" type="button" data-cancel>Cancel</button>
          <button class="fx-btn fx-btn--primary" type="submit">${confirmLabel}</button>
        </div>
      </form>`;
    const sheet = openSheet({
      content,
      label: title,
      onClose: () => {
        if (!answered) resolve(null);
      },
    });
    const form = $('form', sheet.body);
    const submit = $('[type="submit"]', form);
    const typed = $('[name="confirm"]', form);
    if (typed) {
      submit.disabled = true;
      typed.addEventListener('input', () => {
        submit.disabled = typed.value.trim().toLowerCase() !== String(typeToConfirm).toLowerCase();
      });
    }
    $('[data-cancel]', form).addEventListener('click', () => sheet.close());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const pw = $('[name="password"]', form);
      if (pw && !pw.value) {
        pw.focus();
        return;
      }
      answered = true;
      const result = { password: pw ? pw.value : undefined, sheet, form };
      resolve(result);
    });
  });
}

// ───────────── Forms ─────────────

export function showErrors(form, err) {
  $$('[aria-invalid="true"]', form).forEach((n) => n.removeAttribute('aria-invalid'));
  $$('[data-error]', form).forEach((n) => {
    n.textContent = '';
  });
  const general = $('[data-error="form"]', form);
  if (!err) return;
  let focused = false;
  if (err.fields) {
    for (const [name, message] of Object.entries(err.fields)) {
      const input = form.elements[name];
      const slot = $(`[data-error="${name}"]`, form);
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        if (!focused) {
          input.focus();
          focused = true;
        }
      }
      if (slot) slot.textContent = message;
      else if (general) general.textContent = message;
    }
  }
  if ((!err.fields || !Object.keys(err.fields).some((k) => $(`[data-error="${k}"]`, form))) && general) {
    general.textContent = err.message;
  } else if (!err.fields && !general) {
    toast(err.message);
  }
}

export function busy(button, on) {
  if (!button) return;
  button.classList.toggle('is-busy', on);
  button.disabled = on;
  button.setAttribute('aria-busy', on ? 'true' : 'false');
}

export function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// ───────────── Sharing ─────────────

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export async function share({ url, title }) {
  const full = new URL(url, location.origin).toString();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ url: full, title });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  if (await copyText(full)) toast('Link copied');
  else toast(full);
}

// ───────────── Gallery tiles ─────────────

// The work sits centred on a 4:5 mat at 74% of the limiting side, whatever its own shape.
export function matFit(width, height, fill = 74) {
  const r = width / height;
  const mat = 4 / 5;
  if (r >= mat) return { w: `${fill}%`, h: `${((fill * mat) / r).toFixed(2)}%` };
  return { h: `${fill}%`, w: `${((fill * r) / mat).toFixed(2)}%` };
}

// The width in pixels of a copy of this work made at `side` pixels on its long side (as scaled() makes it).
export const copyWidth = (work, side) => Math.max(1, Math.round(work.width * Math.min(1, side / Math.max(work.width, work.height))));

// The long side of the small copy the Studio makes for grids. Big enough that a tile on any phone up to
// 440 px wide (an iPhone Pro Max) is sharp on a 3x screen, whatever the poster's shape. The tiles of works
// published before a change here would carry a slightly wrong width in their srcset, so change it rarely.
export const SMALL_SIDE = 560;

// A tile's picture: the small copy where it exists, the 800 px thumbnail for large or very sharp screens.
// `sizes` is the artwork's real width, so the browser can choose well: matFit gives its share of the tile,
// and a tile is half the screen less the gutters (20 px) and gap (14 px) on phones, at most about 385 px elsewhere.
export function tileImage(work, alt = '') {
  const { small, thumb } = work.images;
  if (!small) return h`<img src="${thumb}" alt="${alt}" loading="lazy" decoding="async" width="${work.width}" height="${work.height}">`;
  const share = parseFloat(matFit(work.width, work.height).w) / 100;
  const sizes = `(max-width: 560px) calc((50vw - 27px) * ${share.toFixed(4)}), ${Math.ceil(385 * share)}px`;
  return h`<img src="${small}" srcset="${small} ${copyWidth(work, SMALL_SIDE)}w, ${thumb} ${copyWidth(work, 800)}w" sizes="${sizes}"
    alt="${alt}" loading="lazy" decoding="async" width="${work.width}" height="${work.height}">`;
}

export function tile(work, index, { showAuthor = false, showBadge = false } = {}) {
  const fit = matFit(work.width, work.height);
  const n = String(index + 1).padStart(2, '0');
  return h`
    <a class="fx-tile" href="${work.url}" style="--i:${index % 12}" data-id="${work.id}">
      <span class="fx-tile__mat">
        ${showBadge && work.visibility === 'unlisted' ? h`<span class="fx-tile__badge">Unlisted</span>` : ''}
        <span class="fx-tile__art" style="--w:${fit.w};--h:${fit.h};--tone:${work.tone || '#1c1c1e'}">
          ${tileImage(work, work.title)}
        </span>
      </span>
      <span class="fx-tile__meta">
        <span class="fx-tile__num">${n}</span>
        <span class="fx-tile__title" translate="no">${work.title}</span>
        <span class="fx-tile__size">${work.width}×${work.height}</span>
      </span>
      ${showAuthor && work.author ? h`<span class="fx-tile__by">${avatar(work.author, 'xs')}<span translate="no">${work.author.displayName}</span></span>` : ''}
    </a>`;
}

export function skeletonTiles(count = 8) {
  return raw(
    Array.from({ length: count }, (_, i) => `<div class="fx-tile fx-skeleton" style="--i:${i}" aria-hidden="true"><span class="fx-tile__mat"></span><span class="fx-tile__meta"><span style="width:18px"></span><span style="width:70%"></span><span style="width:40px"></span></span></div>`).join(''),
  );
}

// Fade images in once decoded, so nothing pops.
export function revealImages(root = document) {
  $$('img:not(.is-loaded)', root).forEach((img) => {
    const show = () => img.classList.add('is-loaded');
    // Wait for the decode too, so a large poster fades in whole instead of painting late.
    const done = () => (img.decode ? img.decode().then(show, show) : show());
    if (img.complete && img.naturalWidth) done();
    else {
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', show, { once: true });
    }
  });
}

// Infinite list: loads the next page when the sentinel scrolls into view, with a button as fallback.
// `append(works, start)` and `clear()` let a page lay works out itself (Explore's masonry columns).
export function pager({ grid, more, load, render, empty, append, clear, autostart = true }) {
  let cursor = null;
  let loading = false;
  let done = !autostart;
  let count = 0;
  let generation = 0;
  const sentinel = document.createElement('div');
  sentinel.className = 'fx-sentinel';
  more.before(sentinel);

  async function next() {
    if (loading || done) return;
    loading = true;
    more.hidden = true;
    const mine = generation;
    try {
      const data = await load(cursor);
      if (mine !== generation) return; // a newer list replaced this one while it loaded
      if (count === 0) (clear ? clear() : (grid.innerHTML = ''));
      const works = data.works || [];
      if (append) append(works, count);
      else grid.insertAdjacentHTML('beforeend', works.map((w, i) => String(render(w, count + i))).join(''));
      revealImages(grid);
      count += works.length;
      cursor = data.nextCursor;
      done = !cursor;
      if (count === 0) empty?.();
      more.hidden = done;
    } catch (err) {
      if (mine !== generation) return;
      if (count === 0) grid.innerHTML = '';
      more.hidden = false;
      toast(err.message);
    } finally {
      if (mine === generation) loading = false;
    }
  }

  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) next();
  }, { rootMargin: '600px 0px' });
  io.observe(sentinel);
  more.addEventListener('click', next);
  if (autostart) next();

  return {
    reset() {
      generation += 1;
      loading = false;
      cursor = null;
      done = false;
      count = 0;
      next();
    },
    stop() {
      generation += 1;
      loading = false;
      done = true;
      more.hidden = true;
    },
    next,
  };
}

// ───────────── Images in the browser ─────────────

export function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read the image.'))), type, quality);
  });
}

// High-quality downscale: halve step by step, then finish at the exact size.
export function scaled(source, maxSide) {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const tw = Math.max(1, Math.round(sw * k));
  const th = Math.max(1, Math.round(sh * k));
  let cur = source;
  let cw = sw;
  let ch = sh;
  while (cw / 2 >= tw && ch / 2 >= th) {
    const c = document.createElement('canvas');
    c.width = Math.round(cw / 2);
    c.height = Math.round(ch / 2);
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, c.width, c.height);
    cur = c;
    cw = c.width;
    ch = c.height;
  }
  const out = document.createElement('canvas');
  out.width = tw;
  out.height = th;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cur, 0, 0, tw, th);
  return out;
}

// WebP where the browser can write it, JPEG where it cannot (older Safari).
export async function encodeCompact(canvas, quality = 0.9) {
  const webp = await canvasToBlob(canvas, 'image/webp', quality).catch(() => null);
  if (webp && webp.type === 'image/webp') return webp;
  return canvasToBlob(canvas, 'image/jpeg', quality);
}

// The average colour of a picture, used as its placeholder while it loads.
export function averageTone(canvas) {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not open that image.'));
    img.src = src;
  });
}

// ───────────── Top bar, account menu, footer ─────────────

function closeMenus() {
  $$('.fx-menu').forEach((m) => m.remove());
  $$('[aria-haspopup="menu"][aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

export function accountMenu(anchor, { onSignOut } = {}) {
  const user = getMe();
  if (!user) return;
  if (anchor.getAttribute('aria-expanded') === 'true') {
    closeMenus();
    return;
  }
  closeMenus();
  const menu = document.createElement('div');
  menu.className = 'fx-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = String(h`
    <div class="fx-menu__head">${avatar(user, 'md')}<div translate="no"><b>${user.displayName}</b><small>@${user.username}</small></div></div>
    <a role="menuitem" href="/@${user.username}">${icon.user()}Your profile</a>
    <a role="menuitem" href="/">${icon.studio()}Studio</a>
    <a role="menuitem" href="/explore">${icon.compass()}Explore</a>
    <a role="menuitem" href="/notifications">${icon.bell()}Notifications${user.unreadNotifications
      ? h`<span class="fx-menu__count fx-measure" aria-label="${t('{n} new', { n: formatCount(user.unreadNotifications) })}">${formatCount(user.unreadNotifications)}</span>`
      : ''}</a>
    ${user.isAdmin
      ? h`<a role="menuitem" href="/admin">${icon.flag()}Moderation${user.openReports
          ? h`<span class="fx-menu__count fx-measure" aria-label="${t('{n} waiting', { n: plural(user.openReports, 'report', 'reports') })}">${user.openReports}</span>`
          : ''}</a>`
      : ''}
    <a role="menuitem" href="/settings">${icon.settings()}Settings</a>
    ${canInstall() ? h`<button role="menuitem" type="button" data-install>${icon.download()}Install the app</button>` : ''}
    ${languageItem()}
    <hr>
    <button role="menuitem" type="button" data-signout>${icon.logout()}Sign out</button>`);
  document.body.appendChild(menu);

  const r = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  menu.style.top = `${Math.round(r.bottom + 10)}px`;
  menu.style.left = `${Math.round(Math.min(window.innerWidth - width - 12, Math.max(12, r.right - width)))}px`;
  anchor.setAttribute('aria-expanded', 'true');

  $('[data-install]', menu)?.addEventListener('click', () => {
    closeMenus();
    installApp();
  });

  $('[data-lang]', menu)?.addEventListener('click', (e) => switchLanguage(e.currentTarget.dataset.lang));

  $('[data-signout]', menu).addEventListener('click', async () => {
    closeMenus();
    await signOut();
    if (onSignOut) onSignOut();
    else location.href = '/';
  });

  const items = $$('[role="menuitem"]', menu);
  menu.addEventListener('keydown', (e) => {
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(i + 1) % items.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length].focus();
    } else if (e.key === 'Escape') {
      closeMenus();
      anchor.focus();
    }
    e.stopPropagation();
  });
  items[0].focus({ preventScroll: true });

  setTimeout(() => {
    const away = (e) => {
      if (!menu.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) {
        closeMenus();
        document.removeEventListener('pointerdown', away, true);
      }
    };
    document.addEventListener('pointerdown', away, true);
  });
  window.addEventListener('resize', closeMenus, { once: true });
}

export function accountChip(options = {}) {
  const user = getMe();
  if (!user) return null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fx-chip';
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  // A dot while something waits: new notifications (where no bell shows them, as in the Studio),
  // or (for admins) reported works in Moderation.
  const waiting = user.isAdmin ? Number(user.openReports) || 0 : 0;
  const unread = options.bell ? 0 : Number(user.unreadNotifications) || 0;
  const notes = [unread ? plural(unread, 'new notification', 'new notifications') : '', waiting ? t('{n} to review', { n: plural(waiting, 'reported work', 'reported works') }) : '']
    .filter(Boolean)
    .join(isAr ? '، ' : ', ');
  btn.setAttribute('aria-label', `${t('Account')}: ${user.displayName}${notes ? `${isAr ? '، ' : ', '}${notes}` : ''}`);
  btn.innerHTML = String(h`${avatar(user, 'sm')}${waiting || unread ? h`<i class="fx-chip__dot" aria-hidden="true"></i>` : ''}<span translate="no">${user.displayName}</span>${icon.chevron()}`);
  btn.addEventListener('click', () => accountMenu(btn, options));
  return btn;
}

export function renderTopbar() {
  const bar = $('.fx-topbar');
  if (!bar) return;
  const active = bar.dataset.active || '';
  bar.innerHTML = String(h`
    <a class="fx-wordmark" href="/" aria-label="${t('{name}, open the Studio', { name: site.name })}"></a>
    <nav class="fx-nav" aria-label="Main">
      <a href="/" ${active === 'studio' ? raw('aria-current="page"') : ''}>Studio</a>
      <a href="/explore" ${active === 'explore' ? raw('aria-current="page"') : ''}>Explore</a>
    </nav>
    <div class="fx-account"></div>`);
  const slot = $('.fx-account', bar);
  const paint = () => {
    slot.innerHTML = '';
    const user = getMe();
    if (user) {
      const unread = Number(user.unreadNotifications) || 0;
      slot.insertAdjacentHTML(
        'beforeend',
        String(h`<a class="fx-bell${unread ? ' has-new' : ''}" href="/notifications" ${active === 'notifications' ? raw('aria-current="page"') : ''}
            aria-label="${unread ? t('Notifications, {n} new', { n: formatCount(unread) }) : t('Notifications')}">${icon.bell()}${unread
            ? h`<span class="fx-bell__count fx-measure" aria-hidden="true">${unread > 99 ? '99+' : unread}</span>`
            : ''}</a>
          <a class="fx-btn fx-btn--sm fx-btn--hide-sm" href="/">${icon.plus()}New work</a>`),
      );
      slot.appendChild(accountChip({ bell: true }));
    } else {
      slot.insertAdjacentHTML(
        'beforeend',
        String(h`<a class="fx-btn fx-btn--sm fx-btn--quiet" href="${signInUrl()}">Sign in</a>
          ${site.signups ? h`<a class="fx-btn fx-btn--sm fx-btn--signup" href="/signup">Create account</a>` : ''}`),
      );
    }
  };
  paint();
  onMe(paint);
}

export function renderFooter() {
  const foot = $('.fx-foot');
  if (!foot) return;
  foot.innerHTML = String(h`
    <span>${site.sign}</span>
    <nav aria-label="Footer">
      <a href="/">Studio</a>
      <a href="/explore">Explore</a>
      <a href="/terms">Terms</a>
      <a href="/privacy">Privacy</a>
      <button class="fx-foot__lang" type="button" data-lang="${isAr ? 'en' : 'ar'}" lang="${isAr ? 'en' : 'ar'}" translate="no">${icon.globe()}${isAr ? 'English' : 'العربية'}</button>
    </nav>`);
  $('[data-lang]', foot).addEventListener('click', (e) => switchLanguage(e.currentTarget.dataset.lang));
}

// The other language, as a menu item. Its name is written in that language, so anyone can find it.
function languageItem() {
  const other = isAr ? 'en' : 'ar';
  return h`<button role="menuitem" type="button" data-lang="${other}" lang="${other}" translate="no">${icon.globe()}${isAr ? 'English' : 'العربية'}</button>`;
}

// Saves the choice in this browser and, when signed in, on the account (so e-mails come in it too).
export function switchLanguage(next) {
  return setLang(next, { save: getMe() ? (l) => api('PATCH', '/me/preferences', { lang: l }) : null });
}

// Phones: the main places sit in a bar along the bottom edge, in reach of the thumb. The CSS shows it
// under 640px; account pages keep it out of the way of their form.
function renderTabbar() {
  const active = $('.fx-topbar')?.dataset.active || '';
  const bar = document.createElement('nav');
  bar.className = 'fx-tabbar';
  bar.setAttribute('aria-label', 'Main');
  document.body.classList.add('has-tabbar');
  document.body.appendChild(bar);
  const here = (on) => (on ? raw('aria-current="page"') : '');
  const paint = () => {
    const user = getMe();
    const unread = user ? Number(user.unreadNotifications) || 0 : 0;
    const mine = Boolean(user) && location.pathname.toLowerCase() === `/@${user.username}`.toLowerCase();
    bar.innerHTML = String(h`
      <a class="fx-tab" href="/">${icon.studio()}<span>Studio</span></a>
      <a class="fx-tab" href="/explore" ${here(active === 'explore')}>${icon.compass()}<span>Explore</span></a>
      ${user
        ? h`<a class="fx-tab" href="/notifications" ${here(active === 'notifications')}
              aria-label="${unread ? t('Notifications, {n} new', { n: formatCount(unread) }) : t('Notifications')}">${icon.bell()}<span>Notifications</span>${unread
              ? h`<b class="fx-tab__count fx-measure" aria-hidden="true">${unread > 99 ? '99+' : unread}</b>`
              : ''}</a>
            <a class="fx-tab" href="/@${user.username}" ${here(mine)}>${avatar(user, 'xs')}<span>Profile</span></a>`
        : h`<a class="fx-tab" href="${signInUrl()}">${icon.user()}<span>Sign in</span></a>`}`);
  };
  paint();
  onMe(paint);
}

// `tabbar: false` for pages with their own bar along the bottom (a work page on a phone).
export function initPage({ tabbar = true } = {}) {
  renderTopbar();
  renderConfirmBar();
  renderFooter();
  if (tabbar && !AUTH_PAGES.includes(location.pathname)) renderTabbar();
}

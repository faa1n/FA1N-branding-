// The Studio is the original editor, untouched. This module only adds the platform around it:
// Explore and the account on the welcome screen, and Publish / account beside Download PNG.
// Publishing sends the finished poster (the editor's own export canvas), never the photo.

import {
  $,
  SMALL_SIDE,
  accountChip,
  api,
  averageTone,
  busy,
  canvasToBlob,
  copyText,
  encodeCompact,
  getMe,
  h,
  humanCheck,
  icon,
  isAr,
  switchLanguage,
  t,
  needsConfirmation,
  onMe,
  openSheet,
  resendConfirmation,
  scaled,
  setMe,
  showErrors,
  signInUrl,
  site,
  siteHost,
  sizeLabel,
  toast,
  upload,
  watchUsername,
} from './core.js';

const doc = document.documentElement;
doc.classList.add('fx-studio');

const ROW = '#root>div>div:last-child>div:first-child'; // the editor's top-right action row
const editorCanvas = () => document.querySelector('#root>div>div:last-child canvas');
const MAX_ORIGINAL = 20 * 1024 * 1024;

// ───────────── What the person is working on ─────────────

let photoName = '';
let unsaved = false;

// The file name of the photo they open becomes the suggested title (texture uploads are ignored).
document.addEventListener(
  'change',
  (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.closest('#root')) return;
    const label = input.closest('label');
    if (label && /texture/i.test(label.textContent || '')) return;
    const file = input.files && input.files[0];
    if (!file) return;
    photoName = file.name;
    unsaved = true;
  },
  true,
);

// Leaving the page throws the poster away; ask first once a photo of their own is in.
window.addEventListener('beforeunload', (e) => {
  if (!unsaved) return;
  e.preventDefault();
  e.returnValue = '';
});

function titleFromFile(name) {
  const base = String(name || '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Camera and screenshot names say nothing about the picture.
  if (!base || /^(img|dsc|dscn|dcim|pxl|mvimg|photo|image|screenshot|screen shot|whatsapp image|signal|wp)\b/i.test(base) || /^[\d\s.]+$/.test(base)) return '';
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 80);
}

// ───────────── Welcome screen: Explore and the account ─────────────

function paintWelcome() {
  const stage = $('#fa1n-welcome .fw-stage');
  if (!stage) return;
  let nav = $('.fx-wnav', stage);
  if (!nav) {
    nav = document.createElement('nav');
    nav.className = 'fx-wnav';
    nav.setAttribute('aria-label', 'Site');
    stage.appendChild(nav);
  }
  nav.innerHTML = String(h`<a class="fx-wnav__link" href="/explore">Explore</a>`);
  const me = getMe();
  if (me) nav.appendChild(accountChip({ onSignOut: () => toast('Signed out.') }));
  else {
    nav.insertAdjacentHTML(
      'beforeend',
      String(h`<a class="fx-wnav__link" href="${signInUrl('/')}">Sign in</a>
        ${site.signups ? h`<a class="fx-btn fx-btn--sm fx-btn--signup" href="/signup">Create account</a>` : ''}`),
    );
  }
}

// ───────────── Editor: Explore · Publish · Download PNG · account ─────────────

function paintStageAccount(slot) {
  slot.innerHTML = '';
  if (getMe()) slot.appendChild(accountChip({ onSignOut: () => toast('Signed out. Your poster is still here.') }));
  else {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-chip fx-signin';
    btn.innerHTML = String(h`${icon.user()}<span>Sign in</span>`);
    btn.addEventListener('click', () => openAuthSheet());
    slot.appendChild(btn);
  }
}

function mountStage() {
  const row = $(ROW);
  if (!row || row.querySelector(':scope > .fx-publish')) return;

  const explore = document.createElement('a');
  explore.className = 'fx-stage-link';
  explore.href = '/explore';
  explore.setAttribute('aria-label', 'Explore');
  explore.innerHTML = String(h`${icon.compass()}<span>Explore</span>`);

  const publish = document.createElement('button');
  publish.type = 'button';
  publish.className = 'fx-publish';
  publish.textContent = 'Publish';
  publish.setAttribute('aria-label', 'Publish to your profile');
  publish.addEventListener('click', () => openPublish(publish));

  const account = document.createElement('div');
  account.className = 'fx-stage-account';
  paintStageAccount(account);

  // The other language, a round button like Explore. Its label is in that language.
  // A link-styled control: the row's own <button> rules belong to the editor's Download button.
  const language = document.createElement('a');
  language.href = '#';
  language.setAttribute('role', 'button');
  language.className = 'fx-stage-lang';
  language.setAttribute('translate', 'no');
  language.lang = isAr ? 'en' : 'ar';
  language.setAttribute('aria-label', isAr ? 'English' : 'العربية');
  language.textContent = isAr ? 'EN' : 'ع';
  language.addEventListener('click', (e) => {
    e.preventDefault();
    switchLanguage(isAr ? 'en' : 'ar');
  });

  const download = Array.from(row.children).find((n) => n.tagName === 'BUTTON');
  row.prepend(explore);
  row.prepend(language);
  if (download) download.before(publish);
  else row.append(publish);
  row.append(account);
}

// ───────────── Full view: the poster alone on the whole screen, to look at its small marks ─────────────

const CANVAS = '#root>div>div:last-child>div[style*="line-height: 0"]>canvas';

// A corner button on the poster itself. It sits beside the canvas, so pressing it never places a zone.
function mountView() {
  const canvas = $(CANVAS);
  const frame = canvas?.parentElement;
  if (!frame || frame.querySelector(':scope > .fx-view-btn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fx-view-btn';
  btn.setAttribute('aria-label', 'View full screen');
  btn.title = 'View full screen';
  btn.innerHTML = String(icon.expand());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openViewer(btn);
  });
  frame.append(btn);

  // Phones have no Ctrl+Z: an undo arrow in the other corner does the same (the last slider moved, or the
  // last pixel zone placed). It is shown on touch screens only (platform.css).
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'fx-undo-btn';
  undo.setAttribute('aria-label', 'Undo');
  undo.title = 'Undo';
  undo.innerHTML = String(icon.undo());
  undo.addEventListener('click', (e) => {
    e.stopPropagation();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
  });
  frame.append(undo);
}

function openViewer(from) {
  const canvas = $(CANVAS);
  if (!canvas || !canvas.width || $('.fx-viewer')) return;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const W = canvas.width;
    const H = canvas.height;
    const layer = document.createElement('div');
    layer.className = 'fx-viewer';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', 'Poster, full screen');
    layer.innerHTML = String(h`
      <div class="fx-viewer__stage"><img class="fx-viewer__img" src="${url}" alt="Your poster" width="${W}" height="${H}" draggable="false"></div>
      <button class="fx-viewer__close" type="button" aria-label="Close">${icon.close()}</button>
      <p class="fx-viewer__hint" aria-hidden="true"><span class="fx-viewer__touch">Pinch or double-tap to zoom</span><span class="fx-viewer__mouse">Scroll or double-click to zoom</span> · ${sizeLabel(W, H)}</p>`);
    document.body.append(layer);
    document.documentElement.classList.add('fx-viewer-open');

    const stage = $('.fx-viewer__stage', layer);
    const img = $('.fx-viewer__img', layer);
    const MAX = Math.max(4, Math.min(12, (Math.max(W, H) / Math.max(innerWidth, innerHeight)) * 3));
    // s: zoom on top of the fitted size; x, y: shift of the picture's centre from the screen's centre.
    let s = 1;
    let x = 0;
    let y = 0;
    let fit = 1;

    const layout = () => {
      fit = Math.min(stage.clientWidth / W, stage.clientHeight / H);
      img.style.width = `${W * fit}px`;
      img.style.height = `${H * fit}px`;
      clamp();
      paint();
    };
    function clamp() {
      s = Math.min(MAX, Math.max(1, s));
      const mx = Math.max(0, (W * fit * s - stage.clientWidth) / 2);
      const my = Math.max(0, (H * fit * s - stage.clientHeight) / 2);
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
    }
    function paint(animate = false) {
      img.style.transition = animate ? 'transform 320ms cubic-bezier(0.23, 1, 0.32, 1)' : 'none';
      img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
      layer.classList.toggle('is-zoomed', s > 1.01);
    }
    // Zoom to `next`, keeping the point under (px, py) (screen coordinates) where it is.
    function zoomAt(next, px, py, animate = false) {
      const r = stage.getBoundingClientRect();
      const cx = px - r.left - r.width / 2;
      const cy = py - r.top - r.height / 2;
      const k = Math.min(MAX, Math.max(1, next)) / s;
      x = cx - (cx - x) * k;
      y = cy - (cy - y) * k;
      s *= k;
      clamp();
      paint(animate);
    }

    const pointers = new Map();
    let pinch = null;
    let lastTap = { t: 0, x: 0, y: 0 };
    let down = null;
    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        if (down) down.moved = true;
      }
    });
    stage.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
      if (pointers.size >= 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        // Pan with the fingers' midpoint, then zoom around it.
        x += mx - pinch.mx;
        y += my - pinch.my;
        pinch.mx = mx;
        pinch.my = my;
        zoomAt((pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, mx, my);
      } else if (pointers.size === 1 && s > 1) {
        x += dx;
        y += dy;
        clamp();
        paint();
      }
    });
    const lift = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0 && down) {
        const now = performance.now();
        if (!down.moved && now - down.t < 300) {
          if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
            // Double tap: in to 2.5× at that point, or back out.
            if (s > 1.01) {
              s = 1;
              x = 0;
              y = 0;
              paint(true);
            } else zoomAt(2.5, e.clientX, e.clientY, true);
            lastTap = { t: 0, x: 0, y: 0 };
          } else lastTap = { t: now, x: e.clientX, y: e.clientY };
        }
        down = null;
      }
    };
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomAt(s * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
    }, { passive: false });
    // Safari's own pinch would zoom the page under the viewer.
    const stopGesture = (e) => e.preventDefault();
    layer.addEventListener('gesturestart', stopGesture);
    layer.addEventListener('gesturechange', stopGesture);

    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    const onResize = () => layout();
    document.addEventListener('keydown', onKey);
    addEventListener('resize', onResize);
    $('.fx-viewer__close', layer).addEventListener('click', close);

    function close() {
      document.removeEventListener('keydown', onKey);
      removeEventListener('resize', onResize);
      document.documentElement.classList.remove('fx-viewer-open');
      layer.classList.add('is-leaving');
      setTimeout(() => {
        layer.remove();
        URL.revokeObjectURL(url);
      }, 200);
      from?.focus({ preventScroll: true });
    }

    layout();
    $('.fx-viewer__close', layer).focus({ preventScroll: true });
  }, 'image/png');
}

// React replaces the static snapshot when it starts, and may redraw later: put the controls back.
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    mountStage();
    mountView();
  });
}).observe($('#root') || document.body, { childList: true, subtree: true });

onMe(() => {
  paintWelcome();
  const slot = $(`${ROW} > .fx-stage-account`);
  if (slot) paintStageAccount(slot);
});

// ───────────── Account, without leaving the editor ─────────────

function authForm(mode) {
  if (mode === 'signup') {
    return h`
      <form class="fx-form" novalidate data-mode="signup">
        <label class="fx-field"><span class="fx-label">Your name</span>
          <input class="fx-input" name="displayName" autocomplete="name" maxlength="48" required>
          <p class="fx-error" data-error="displayName"></p></label>
        <label class="fx-field"><span class="fx-label">Username</span>
          <span class="fx-prefix"><span>${siteHost}/@</span><input class="fx-input" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" required></span>
          <p class="fx-ok" data-username-ok></p>
          <p class="fx-error" data-error="username"></p></label>
        <label class="fx-field"><span class="fx-label">E-mail</span>
          <input class="fx-input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required>
          <p class="fx-error" data-error="email"></p></label>
        <label class="fx-field"><span class="fx-label">Password</span>
          <input class="fx-input" type="password" name="password" autocomplete="new-password" minlength="8" required>
          <span class="fx-hint">At least 8 characters.</span>
          <p class="fx-error" data-error="password"></p></label>
        <div class="fx-human" data-human></div>
        <p class="fx-error" data-error="form"></p>
        <button class="fx-btn fx-btn--primary fx-btn--block" type="submit">Create account</button>
        <p class="fx-fine">By creating an account you agree to the <a class="fx-link" href="/terms" target="_blank" rel="noopener">terms</a> and the <a class="fx-link" href="/privacy" target="_blank" rel="noopener">privacy notice</a>.</p>
      </form>`;
  }
  return h`
    <form class="fx-form" novalidate data-mode="signin">
      <label class="fx-field"><span class="fx-label">E-mail or username</span>
        <input class="fx-input" name="login" autocomplete="username" autocapitalize="off" spellcheck="false" required>
        <p class="fx-error" data-error="login"></p></label>
      <label class="fx-field"><span class="fx-label">Password</span>
        <input class="fx-input" type="password" name="password" autocomplete="current-password" required>
        <p class="fx-error" data-error="password"></p></label>
      <p class="fx-error" data-error="form"></p>
      <button class="fx-btn fx-btn--primary fx-btn--block" type="submit">Sign in</button>
      <p class="fx-fine"><a class="fx-link" href="/forgot-password" target="_blank" rel="noopener">Forgot your password?</a> It opens in a new tab, so your poster stays here.</p>
    </form>`;
}

// Google's own four-colour G, as its sign-in guidelines ask for on this button.
const googleMark = h`<svg class="fx-google__g" viewBox="0 0 18 18" aria-hidden="true" width="18" height="18">
  <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"/>
  <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"/>
  <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"/>
  <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"/>
</svg>`;

// Google sign-in in a second window (a new tab on phones), so the poster in this one is never lost.
// The other window says when it is done; coming back to this tab also checks, in case that message is missed.
let googleWatch = null;
function googleInWindow(slot, onDone) {
  const win = window.open('/auth/google?next=%2Fauth%2Fgoogle%2Fdone', 'fa1n-google', 'popup,width=500,height=680');
  if (!win) {
    toast('Your browser blocked the Google window. Allow pop-ups for this site, then try again.', { duration: 6000 });
    return;
  }
  googleWatch?.();
  let channel = null;
  const check = async () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const { user } = await api('GET', '/auth/me');
      if (!user) return;
      stop();
      setMe(user);
      if (slot.isConnected) onDone(user, 'google');
    } catch {
      /* still signed out: keep waiting */
    }
  };
  const stop = () => {
    channel?.close();
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
    googleWatch = null;
  };
  try {
    channel = new BroadcastChannel('fa1n-auth');
    channel.onmessage = check;
  } catch {
    /* older browsers: the focus check below is enough */
  }
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  googleWatch = stop;
}

// Fills `slot` with a sign-in / create-account switcher; resolves `onDone(user)` when signed in.
function mountAuth(slot, { mode = site.signups ? 'signup' : 'signin', title, lead, onDone }) {
  const paint = () => {
    slot.innerHTML = String(h`
      <div class="fx-inline-auth__head">
        <p class="fx-eyebrow">${site.name} account</p>
        <h2>${title(mode)}</h2>
        <p class="fx-muted">${lead}</p>
      </div>
      ${site.signups
        ? h`<div class="fx-segment" role="group" aria-label="Account">
            <button type="button" data-mode="signup" aria-pressed="${String(mode === 'signup')}">New account</button>
            <button type="button" data-mode="signin" aria-pressed="${String(mode === 'signin')}">Sign in</button>
          </div>`
        : ''}
      ${site.google
        ? h`<button class="fx-btn fx-btn--block fx-google" type="button" data-google>${googleMark}<span>Continue with Google</span></button>
            <p class="fx-or"><span>or with e-mail</span></p>`
        : ''}
      ${authForm(mode)}`);

    $('[data-google]', slot)?.addEventListener('click', () => googleInWindow(slot, onDone));

    slot.querySelectorAll('[data-mode]').forEach((b) => {
      if (b.tagName !== 'BUTTON') return;
      b.addEventListener('click', () => {
        if (b.dataset.mode === mode) return;
        mode = b.dataset.mode;
        paint();
        $('form input', slot)?.focus();
      });
    });

    const form = $('form', slot);
    const human = mode === 'signup' ? humanCheck($('[data-human]', form)) : null;
    if (mode === 'signup') {
      watchUsername({ input: form.username, ok: $('[data-username-ok]', form), err: $('[data-error="username"]', form), nameInput: form.displayName });
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submit = $('[type="submit"]', form);
      showErrors(form, null);
      busy(submit, true);
      try {
        const { user } =
          mode === 'signup'
            ? await api('POST', '/auth/signup', {
                displayName: form.displayName.value,
                username: form.username.value,
                email: form.email.value,
                password: form.password.value,
                turnstileToken: human ? await human.token() : undefined,
              })
            : await api('POST', '/auth/signin', { login: form.login.value, password: form.password.value });
        setMe(user);
        onDone(user, mode);
      } catch (err) {
        busy(submit, false);
        showErrors(form, err);
        human?.reset();
      }
    });
  };
  paint();
}

function openAuthSheet() {
  const sheet = openSheet({ label: 'Your account', content: '<div class="fx-inline-auth"></div>' });
  mountAuth($('.fx-inline-auth', sheet.body), {
    title: (m) => (m === 'signup' ? 'Make your portfolio.' : 'Welcome back.'),
    lead: 'Your poster stays right here while you do this.',
    onDone: (user, mode) => {
      sheet.close();
      toast(
        mode === 'google'
          ? `Signed in as @${user.username}. Publish puts this poster on your profile.`
          : mode === 'signup'
          ? `Welcome, ${user.displayName}. Publish puts this poster on your profile.${needsConfirmation(user) ? ' We also sent you a link to confirm your e-mail.' : ''}`
          : `Signed in as @${user.username}.`,
        { duration: 6000 },
      );
    },
  });
}

// ───────────── First visit: three tips ─────────────

// Nobody is asked to sign in to try the Studio. The first time someone lands in it they get three short
// tips instead, each pointing at the real control: choose a photo, press Randomize, then keep the poster.
// Nothing is blocked while they show; Skip (or finishing) is remembered, so they never come back.
const TIPS_KEY = 'fa1n-tips-done';

const tipsDone = () => {
  try {
    return Boolean(localStorage.getItem(TIPS_KEY));
  } catch {
    return true;
  }
};

const textOf = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const textIs = (el, en) => textOf(el) === t(en);
const textStarts = (el, en) => textOf(el).startsWith(t(en));

const TIPS = [
  {
    target: () => [
      document.querySelector('#root input[type="file"]')?.closest('label'),
      [...document.querySelectorAll('#root button')].find((b) => textStarts(b, 'Browse sample photos')),
    ],
    title: 'Start with a photo',
    body: 'Choose one of yours, or browse the sample photos.',
    // Moves on by itself once a photo is picked.
    listen: (next) => {
      const onChange = (e) => {
        if (e.target.matches?.('input[type="file"]') && e.target.files?.length) next();
      };
      document.addEventListener('change', onChange, true);
      return () => document.removeEventListener('change', onChange, true);
    },
  },
  {
    target: () => [...document.querySelectorAll('#root button')].find((b) => textIs(b, 'Randomize All')),
    title: 'Now press Randomize',
    body: 'Every press gives your photo a new look. Keep pressing until you like one; the sliders below fine-tune it.',
    listen: (next, target) => {
      const onClick = () => setTimeout(next, 900);
      target.addEventListener('click', onClick, { once: true });
      return () => target.removeEventListener('click', onClick);
    },
  },
  {
    target: () => {
      const publish = document.querySelector('.fx-publish');
      return publish ? [publish, publish.nextElementSibling].filter(Boolean) : null;
    },
    title: 'Keep your poster',
    body: 'Download the PNG, or Publish it to your profile for people to see.',
  },
];

// Scrolls a control into view. On a phone the poster stays pinned over the top of the panel, so "the middle
// of the screen" can be under it: the control goes just below whatever covers it instead.
function reveal(el) {
  const scroller = (() => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  })();
  const from = scroller.scrollTop;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  let target = scroller.scrollTop;
  if (hit && !el.contains(hit) && !hit.contains(el)) {
    let cover = hit;
    while (cover.parentElement && cover.parentElement !== scroller && !/(fixed|sticky)/.test(getComputedStyle(cover).position)) {
      cover = cover.parentElement;
    }
    const below = cover.getBoundingClientRect().bottom;
    if (below < innerHeight - r.height - 40) target += r.top - (below + 28);
  }
  scroller.scrollTop = from;
  scroller.scrollTo({ top: target, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function startTips() {
  if (tipsDone() || document.querySelector('.fx-scrim, .fx-coach')) return;
  const ring = document.createElement('div');
  ring.className = 'fx-coach-ring';
  ring.setAttribute('aria-hidden', 'true');
  const card = document.createElement('div');
  card.className = 'fx-coach';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-live', 'polite');
  document.body.append(ring, card);

  let step = -1;
  let els = [];
  let stopListening = null;
  let frame = 0;
  let waiting = 0;

  const rectOf = () => {
    const rs = els.map((el) => el.getBoundingClientRect()).filter((r) => r.width);
    if (!rs.length) return null;
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    return { left, top, right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) };
  };

  // Follows the control while the page or the panel scrolls.
  const place = () => {
    frame = requestAnimationFrame(place);
    const r = rectOf();
    if (!r) return;
    const pad = 6;
    Object.assign(ring.style, {
      left: `${r.left - pad}px`,
      top: `${r.top - pad}px`,
      width: `${r.right - r.left + pad * 2}px`,
      height: `${r.bottom - r.top + pad * 2}px`,
    });
    const w = card.offsetWidth;
    const hgt = card.offsetHeight;
    const gap = 14;
    const below = r.bottom + pad + gap;
    const top = below + hgt < innerHeight - 8 ? below : Math.max(8, r.top - pad - gap - hgt);
    const left = Math.min(innerWidth - w - 12, Math.max(12, (r.left + r.right) / 2 - w / 2));
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };

  function finish() {
    try {
      localStorage.setItem(TIPS_KEY, '1');
    } catch {
      /* private mode: they may see the tips again */
    }
    stopListening?.();
    clearInterval(waiting);
    cancelAnimationFrame(frame);
    ring.classList.add('is-leaving');
    card.classList.add('is-leaving');
    setTimeout(() => {
      ring.remove();
      card.remove();
    }, 220);
  }

  function show(i) {
    stopListening?.();
    stopListening = null;
    clearInterval(waiting);
    step = i;
    if (step >= TIPS.length) return finish();
    const tip = TIPS[step];
    const found = tip.target();
    els = (Array.isArray(found) ? found : [found]).filter(Boolean);
    if (!els.length) return show(step + 1);

    const last = step === TIPS.length - 1;
    card.innerHTML = String(h`
      <p class="fx-coach__count">${t('{n} of {total}', { n: step + 1, total: TIPS.length })}</p>
      <h3>${tip.title}</h3>
      <p>${tip.body}</p>
      <div class="fx-coach__actions">
        ${last ? '' : h`<button class="fx-link" type="button" data-skip>Skip tips</button>`}
        <button class="fx-btn fx-btn--sm${last ? ' fx-btn--primary' : ''}" type="button" data-next>${last ? 'Got it' : 'Next'}</button>
      </div>`);
    card.querySelector('[data-skip]')?.addEventListener('click', finish);
    card.querySelector('[data-next]').addEventListener('click', () => show(step + 1));
    stopListening = tip.listen?.(() => show(step + 1), els[0]) || null;

    reveal(els[0]);
    // Something else on top (the sample photos, a sheet): wait until the control can be seen again.
    const visible = () => {
      const r = rectOf();
      if (!r) return false;
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return Boolean(hit && els.some((el) => el.contains(hit) || hit.contains(el)));
    };
    const setShown = (on) => {
      ring.classList.toggle('is-hidden', !on);
      card.classList.toggle('is-hidden', !on);
    };
    waiting = setInterval(() => setShown(visible() && !document.querySelector('.fx-scrim')), 400);
    setTimeout(() => setShown(true), 0);
  }

  place();
  show(0);
}

// The intro adds .fa1n-landed to <html> when the poster has flown into the editor; a returning visitor (no
// intro) is already there.
const tipsAfterLanding = () => setTimeout(startTips, 900);
if (doc.classList.contains('fa1n-landed') || doc.classList.contains('fa1n-returning')) tipsAfterLanding();
else {
  const landing = new MutationObserver(() => {
    if (!doc.classList.contains('fa1n-landed')) return;
    landing.disconnect();
    tipsAfterLanding();
  });
  landing.observe(doc, { attributes: true, attributeFilter: ['class'] });
}

// ───────────── Publish ─────────────

let publishing = false;

async function snapshot(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const original = canvasToBlob(canvas, 'image/png'); // the full poster, exactly what Download PNG saves
  original.catch(() => {}); // awaited at upload time; this only keeps an early failure from being reported twice
  const displayCanvas = scaled(canvas, 1600);
  // The thumbnail doubles as the link-preview image, so it is a JPEG: every chat app and network reads it.
  const thumbCanvas = scaled(displayCanvas, 800);
  // The small copy is what grids show on phones: under half the thumbnail's weight.
  const smallCanvas = scaled(thumbCanvas, SMALL_SIDE);
  const [display, thumb, small] = await Promise.all([
    encodeCompact(displayCanvas, 0.9),
    canvasToBlob(thumbCanvas, 'image/jpeg', 0.84),
    encodeCompact(smallCanvas, 0.82),
  ]);
  return { width, height, original, display, thumb, small, tone: averageTone(thumbCanvas), preview: URL.createObjectURL(display) };
}

async function openPublish(trigger) {
  if (publishing) return;
  const canvas = editorCanvas();
  if (!canvas || !canvas.width || !canvas.height) {
    toast('The poster is still drawing. Try again in a moment.');
    return;
  }
  publishing = true;
  trigger.setAttribute('aria-busy', 'true');
  let shot;
  try {
    shot = await snapshot(canvas);
  } catch {
    toast('Could not read the poster. Try again.');
    return;
  } finally {
    publishing = false;
    trigger.removeAttribute('aria-busy');
  }

  const sheet = openSheet({
    wide: true,
    label: 'Publish',
    onClose: () => URL.revokeObjectURL(shot.preview),
    content: h`
      <div class="fx-publish-sheet">
        <div class="fx-publish-sheet__art">
          <figure class="fx-art" style="--ratio:${shot.width / shot.height};--tone:${shot.tone}" data-size="${sizeLabel(shot.width, shot.height)}">
            <img src="${shot.preview}" alt="The poster you are publishing" class="is-loaded">
          </figure>
        </div>
        <div class="fx-publish-sheet__body"></div>
      </div>`,
  });
  const body = $('.fx-publish-sheet__body', sheet.body);

  const showForm = () => publishForm(body, sheet, shot);
  if (getMe()) showForm();
  else {
    body.innerHTML = '<div class="fx-inline-auth"></div>';
    mountAuth($('.fx-inline-auth', body), {
      title: (m) => (m === 'signup' ? 'One account, then it’s yours to publish.' : 'Sign in to publish.'),
      lead: 'Your poster waits right here while you do this.',
      onDone: () => {
        showForm();
        $('[name="title"]', body)?.focus();
      },
    });
  }
}

function publishForm(body, sheet, shot) {
  const me = getMe();
  let visibility = 'public';
  const suggested = titleFromFile(photoName);

  body.innerHTML = String(h`
    <div>
      <p class="fx-eyebrow">Publish to @${me.username}</p>
      <h2>Hang it on your wall.</h2>
    </div>
    <form class="fx-form" novalidate>
      <label class="fx-field"><span class="fx-label"><span>Title</span><span data-count></span></span>
        <input class="fx-input" name="title" maxlength="80" placeholder="Untitled" value="${suggested}" autocomplete="off" autofocus>
        <p class="fx-error" data-error="title"></p></label>
      <label class="fx-field"><span class="fx-label"><span>Caption</span><span>Optional</span></span>
        <textarea class="fx-textarea" name="caption" maxlength="1000" rows="3" placeholder="Where the photo was taken, what you tuned, anything worth knowing."></textarea>
        <p class="fx-error" data-error="caption"></p></label>
      <div class="fx-field">
        <span class="fx-label" id="vis-label">Who can see it</span>
        <div class="fx-segment" role="group" aria-labelledby="vis-label">
          <button type="button" data-vis="public" aria-pressed="true">Public</button>
          <button type="button" data-vis="unlisted" aria-pressed="false">Unlisted</button>
        </div>
        <span class="fx-hint" data-vis-hint>${publicHint()}</span>
      </div>
      <div data-collection-slot></div>
      <label class="fx-check"><input type="checkbox" name="pin" ${me.pinnedWorkId ? '' : 'checked'}>
        <span><strong>Feature it on my profile</strong>Shown large at the top of your page.</span></label>
      <p class="fx-error" data-error="form"></p>
      <div class="fx-progress" hidden><i></i></div>
      <div class="fx-publish-sheet__foot">
        <button class="fx-btn" type="button" data-cancel>Cancel</button>
        <button class="fx-btn fx-btn--primary" type="submit">${icon.star()}Publish</button>
      </div>
      <p class="fx-fine">Only the finished poster is uploaded, at ${sizeLabel(shot.width, shot.height)}. Your photo never leaves this device.</p>
    </form>`);

  const form = $('form', body);
  const title = form.title;
  const count = $('[data-count]', form);
  const paintCount = () => {
    count.textContent = `${title.value.length} / 80`;
  };
  title.addEventListener('input', paintCount);
  paintCount();
  requestAnimationFrame(() => title.focus({ preventScroll: true }));

  const hint = $('[data-vis-hint]', form);
  form.querySelectorAll('[data-vis]').forEach((b) =>
    b.addEventListener('click', () => {
      visibility = b.dataset.vis;
      form.querySelectorAll('[data-vis]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      hint.textContent =
        visibility === 'public' ? publicHint() : 'Hidden from your profile and Explore. Anyone with the link can open it.';
    }),
  );

  $('[data-cancel]', form).addEventListener('click', () => sheet.close());

  // People who keep collections can file the work straight into one.
  api('GET', '/me/collections')
    .then(({ collections }) => {
      const slot = $('[data-collection-slot]', form);
      if (!collections.length || !slot) return;
      slot.outerHTML = String(h`<label class="fx-field"><span class="fx-label"><span>Collection</span><span>Optional</span></span>
        <select class="fx-select" name="collection">
          <option value="">No collection</option>
          ${collections.map((c) => h`<option value="${c.id}">${c.title}</option>`)}
        </select>
        <p class="fx-error" data-error="collection"></p></label>`);
    })
    .catch(() => {});

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    const bar = $('.fx-progress', form);
    showErrors(form, null);
    busy(submit, true);
    sheet.dismissible = false;
    try {
      const original = await shot.original;
      if (original.size > MAX_ORIGINAL) {
        throw new Error('This poster is over 20 MB. Pick a fixed size under Export › Size, then publish again.');
      }
      const data = new FormData();
      data.append('title', title.value);
      data.append('caption', form.caption.value);
      data.append('visibility', visibility);
      data.append('tone', shot.tone);
      data.append('pin', form.pin.checked ? '1' : '');
      if (form.elements.collection?.value) data.append('collection', form.elements.collection.value);
      data.append('original', original, 'poster.png');
      data.append('display', shot.display, shot.display.type === 'image/webp' ? 'display.webp' : 'display.jpg');
      data.append('thumb', shot.thumb, shot.thumb.type === 'image/webp' ? 'thumb.webp' : 'thumb.jpg');
      data.append('small', shot.small, shot.small.type === 'image/webp' ? 'small.webp' : 'small.jpg');

      bar.hidden = false;
      const { work } = await upload('/works', data, (p) => bar.style.setProperty('--p', `${Math.round(p * 100)}%`));
      if (form.pin.checked) setMe({ ...getMe(), pinnedWorkId: work.id });
      unsaved = false;
      sheet.dismissible = true;
      success(body, sheet, work);
    } catch (err) {
      sheet.dismissible = true;
      bar.hidden = true;
      bar.style.setProperty('--p', '0%');
      busy(submit, false);
      showErrors(form, err);
    }
  });
}

// Until the e-mail is confirmed, public works are on the profile but not yet in Explore.
function publicHint() {
  return needsConfirmation()
    ? 'On your profile for anyone. It joins Explore once you confirm your e-mail.'
    : 'On your profile and in Explore, for anyone.';
}

function success(body, sheet, work) {
  const me = getMe();
  const link = new URL(work.url, location.origin).toString();
  const waiting = work.visibility === 'public' && needsConfirmation(me);
  body.innerHTML = String(h`
    <div class="fx-success">
      <span class="fx-success__mark">${icon.check()}</span>
      <div>
        <p class="fx-eyebrow">Published</p>
        <h2>It’s on your wall.</h2>
      </div>
      <p class="fx-muted">${work.visibility !== 'public'
        ? 'It is unlisted: only people you send the link to can open it.'
        : waiting
          ? h`It is on your profile now. It joins Explore when you confirm your e-mail: the link is in your inbox at <b>${me.email}</b>. <button class="fx-link" type="button" data-resend>Send it again</button>`
          : 'Anyone can find it on your profile and in Explore.'}</p>
      <div class="fx-linkbox"><span>${link.replace(/^https?:\/\//, '')}</span>
        <button class="fx-btn fx-btn--sm" type="button" data-copy>${icon.link()}Copy link</button></div>
    </div>
    <div class="fx-publish-sheet__foot">
      <a class="fx-btn" href="/@${me.username}">Your profile</a>
      <a class="fx-btn fx-btn--primary" href="${work.url}">View the work ${icon.arrow()}</a>
    </div>
    <p class="fx-keep"><button class="fx-link" type="button" data-close>Keep editing</button>
      <span aria-hidden="true">·</span> <a class="fx-link" href="/">Start a new poster</a></p>`);
  const copy = $('[data-copy]', body);
  copy.addEventListener('click', async () => {
    const ok = await copyText(link);
    copy.innerHTML = String(ok ? h`${icon.check()}Copied` : h`${icon.link()}Copy link`);
  });
  $('[data-close]', body).addEventListener('click', () => sheet.close());
  const resend = $('[data-resend]', body);
  if (resend) resend.addEventListener('click', () => resendConfirmation(resend));
  copy.focus();
}

// ───────────── Start ─────────────

paintWelcome();
mountStage();
mountView();

const params = new URLSearchParams(location.search);
if (params.has('goodbye')) {
  history.replaceState(null, '', '/');
  toast('Your account and everything on it are deleted.', { duration: 6000 });
}

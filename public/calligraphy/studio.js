// Calligraphy in the Studio: a finished calligraphy piece set behind the person in the photo.
//
// The Studio (the prebuilt editor) keeps everything it has. This module adds a Style switch at the top of
// its panel (Classic / Calligraphy) and, for Calligraphy, the Look and Cut-out controls. While Calligraphy
// is on, the Studio draws its ground, photo and mosaic squares as usual and leaves out its own marks
// (crosshair, chain, circles and lines); this module then draws the calligraphy, the cut-out person on top,
// the corner texts and the grain. The sections that only shape Classic's marks are hidden meanwhile.
//
// The drawing and the cut-out are the Calligraphy files of the FA1N Studio, unchanged: calligraphy.js,
// cutout.js (+ cutout-worker.js, with the models in /vendor) and subject.js. The designs are in
// /presets/designs, listed in designs.json.

import { placeDesign, drawCalligraphy, showCut } from './calligraphy.js';
import { canCutOut, matteOf } from './cutout.js';
import { findSubject, fromMatte, cutCanvas, headOf } from './subject.js';

const DESIGN_LIST = '/presets/designs/designs.json';
const UPLOAD_LONG_SIDE = 2400;

const DEFAULTS = Object.freeze({
  cSense: 50,
  cGrow: 0,
  cFeather: 2,
  cLift: 0.3,
  cShowCut: false,
  cOpacity: 1,
  cDesign: 'column-whole.png',
  cDesignSize: 1,
  cDesignX: 0,
  cDesignY: 0,
  cDesignTurn: 0,
  cDesignDim: 0,
  cDesignInk: 'own',
  cBack: 0.5,
});

const state = { style: 'classic', c: { ...DEFAULTS } };
const open = { look: true, cut: false };

// ───────────── The Studio's redraw ─────────────

// The Studio hands over its own draw on every frame (fa1nCall.again), in Classic too, so a change here
// can ask for the poster to be drawn again.
let queued = false;
function schedule() {
  if (queued || !api.again) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    api.again?.();
  });
}

// ───────────── Images ─────────────

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Large pictures are drawn once onto a canvas no longer than UPLOAD_LONG_SIDE.
function shrink(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const k = UPLOAD_LONG_SIDE / Math.max(w, h);
  if (k >= 1) return img;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// The photo scaled to cover the whole poster, centred, as the Studio draws it.
function coverCanvas(source, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  if (!source) return c;
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const k = Math.max(w / sw, h / sh);
  const dw = sw * k;
  const dh = sh * k;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return c;
}

// ───────────── Designs ─────────────

let designs = []; // { id, name, src, thumb, back, img, backImg }

async function readDesigns() {
  try {
    const res = await fetch(DESIGN_LIST, { cache: 'no-cache' });
    if (!res.ok) return [];
    const list = await res.json();
    if (!Array.isArray(list)) return [];
    const safe = (f) => typeof f === 'string' && /^[\w./-]+\.(jpe?g|png|webp|avif)$/i.test(f) && !f.includes('..');
    return list
      .filter((d) => d && safe(d.file))
      .map((d) => ({
        id: d.file,
        name: String(d.name || d.file.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ')),
        src: `/presets/designs/${d.file}`,
        thumb: `/presets/designs/${safe(d.thumb) ? d.thumb : d.file}`,
        back: safe(d.back) ? `/presets/designs/${d.back}` : null,
        img: null,
        backImg: null,
      }));
  } catch {
    return [];
  }
}

// The design in use (its picture and background are null until loaded; the poster is drawn again when
// each arrives)
function designOf(id) {
  const d = designs.find((x) => x.id === id) || designs[0];
  if (!d) return null;
  if (!d.loading) {
    d.loading = loadImage(d.src)
      .then((img) => {
        d.img = clearGround(shrink(img));
        schedule();
      })
      .catch(() => {});
    if (d.back) {
      loadImage(d.back)
        .then((img) => {
          d.backImg = img;
          schedule();
        })
        .catch(() => {});
    }
  }
  return d;
}

// A design on a plain ground (black or white, read from its border) gets that ground made clear, and its
// soft edges freed of it. One that already has a clear ground keeps it. Either way the empty margin
// around the design is trimmed, so its size is measured from the design itself.
function clearGround(img) {
  return trimmed(groundCleared(img));
}

function trimmed(c) {
  const g = c.getContext('2d', { willReadFrequently: true });
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width;
  let y0 = c.height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < c.height; y += 1) {
    for (let x = 0; x < c.width; x += 1) {
      if (d[(y * c.width + x) * 4 + 3] < 8) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return c;
  const pad = Math.round(0.01 * Math.max(c.width, c.height));
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(c.width - 1, x1 + pad);
  y1 = Math.min(c.height - 1, y1 + pad);
  if (x0 === 0 && y0 === 0 && x1 === c.width - 1 && y1 === c.height - 1) return c;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function groundCleared(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const d = data.data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4 * 31) if (d[i] < 250) clear += 1;
  if (clear > d.length / 4 / 31 / 50) return c;
  // The ground's tone: the middle of the border's
  const border = [];
  const lum = (i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  for (let x = 0; x < w; x += 4) border.push(lum(x * 4), lum(((h - 1) * w + x) * 4));
  for (let y = 0; y < h; y += 4) border.push(lum(y * w * 4), lum((y * w + w - 1) * 4));
  border.sort((a, b) => a - b);
  const ground = border[border.length >> 1];
  const dark = ground < 128;
  const smooth = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const g0 = dark ? 0 : 255;
  for (let i = 0; i < d.length; i += 4) {
    const L = lum(i);
    const a = dark ? smooth(ground + 20, ground + 120, L) : smooth(255 - ground + 20, 255 - ground + 120, 255 - L);
    if (a <= 0) {
      d[i + 3] = 0;
      continue;
    }
    // Take the ground back out of the colour: c = ground·(1 − a) + own·a
    for (let ch = 0; ch < 3; ch += 1) d[i + ch] = Math.min(255, Math.max(0, Math.round((d[i + ch] - g0 * (1 - a)) / a)));
    d[i + 3] = Math.round(a * 255);
  }
  g.putImageData(data, 0, 0);
  return c;
}

// ───────────── The person ─────────────

// The AI cut-out for the photo in use: { cover, state: 'loading' | 'working' | 'done' | 'failed' | 'off', share, matte }
const ai = { cover: null, state: '', share: 0, model: '', matte: null };

// Phones and tablets keep to the quick cut: the two AI models and their runtime need well over a gigabyte
// while they work, more than a phone browser gives one page (Safari closes the page, then shows
// "A problem repeatedly occurred"). A touch screen is the sign.
const ON_PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function askAi(cover) {
  Object.assign(ai, { cover, matte: null, share: 0 });
  // A photo with its own transparent background is already cut
  if (ON_PHONE || !canCutOut() || hasOwnAlpha(cover)) {
    ai.state = 'off';
    return;
  }
  ai.state = 'working';
  matteOf(cover, (share, model) => {
    if (ai.cover !== cover) return;
    ai.state = share < 1 ? 'loading' : 'working';
    ai.share = share;
    ai.model = model;
    paintNotes();
  })
    .then((m) => {
      if (ai.cover !== cover) return;
      Object.assign(ai, { state: 'done', matte: m });
      cache.cutKey = '';
      schedule();
    })
    .catch(() => {
      if (ai.cover !== cover) return;
      ai.state = 'failed';
      cache.cutKey = '';
      schedule();
    });
}

function hasOwnAlpha(cover) {
  const g = cover.getContext('2d', { willReadFrequently: true });
  const d = g.getImageData(0, 0, cover.width, cover.height).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 200) clear += 1;
  return clear > d.length / 4 / 97 / 20;
}

// ───────────── Drawing ─────────────

const cache = {};
let waiting = false; // the design is held back until the person is found

// ───────────── Loading mark ─────────────
//
// While the person is being found and the design loads, a spinning mark sits in the middle of the poster with
// what is happening under it, so the wait never looks like the page has stuck.

const spinner = document.createElement('div');
spinner.className = 'fx-call-wait';
spinner.setAttribute('role', 'status');
spinner.setAttribute('aria-live', 'polite');
spinner.hidden = true;
spinner.innerHTML = '<span class="fx-call-wait__ring" aria-hidden="true"></span><span class="fx-call-wait__text" data-fx-call></span>';
const spinnerText = spinner.lastChild;
const spinnerCss = document.createElement('style');
spinnerCss.textContent = `
.fx-call-wait{position:fixed;z-index:40;display:grid;place-items:center;align-content:center;gap:14px;pointer-events:none;
  opacity:0;transition:opacity .25s cubic-bezier(.2,.8,.2,1)}
.fx-call-wait.is-on{opacity:1}
.fx-call-wait[hidden]{display:none}
.fx-call-wait__ring{width:46px;height:46px;border-radius:50%;
  background:rgba(11,11,12,.42);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  box-shadow:inset 0 0 0 1px rgba(237,235,230,.16),0 8px 28px rgba(0,0,0,.35);position:relative}
.fx-call-wait__ring::after{content:"";position:absolute;inset:11px;border-radius:50%;
  border:2px solid rgba(237,235,230,.18);border-top-color:#EDEBE6;animation:fxCallSpin .8s linear infinite}
.fx-call-wait__text{padding:6px 12px;border-radius:999px;background:rgba(11,11,12,.5);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:#EDEBE6;
  font:500 10px/1.2 Telegraf,system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}
.fx-call-wait__text:empty{display:none}
@keyframes fxCallSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.fx-call-wait__ring::after{animation-duration:2.4s}}
`;
document.head.append(spinnerCss);
document.body.append(spinner);

const posterCanvas = () => document.querySelector('#root canvas');
function placeSpinner() {
  const c = posterCanvas();
  if (!c) return;
  const r = c.getBoundingClientRect();
  Object.assign(spinner.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}
function showSpinner(on, text = '') {
  if (on) {
    spinnerText.textContent = text;
    placeSpinner();
    if (spinner.hidden) {
      spinner.hidden = false;
      requestAnimationFrame(() => spinner.classList.add('is-on'));
    }
  } else if (!spinner.hidden) {
    spinner.classList.remove('is-on');
    spinner.hidden = true;
  }
}
addEventListener('resize', () => !spinner.hidden && placeSpinner());
addEventListener('scroll', () => !spinner.hidden && placeSpinner(), { passive: true, capture: true });

// Called by the Studio in place of its own marks. f: { w, h, image, theme, settings, overlay, overlayAmount, again }
function draw(g, f) {
  const { w, h } = f;
  if (!f.image) return;
  const k = Math.min(w, h) / 1200;
  const s = { ...state.c, imageOpacity: f.settings.imageOpacity ?? 0.85 };
  const pal = { ground: f.theme.bg, line: f.theme.stroke };

  if (cache.source !== f.image || cache.w !== w || cache.h !== h) {
    // A new photo starts the design from its place behind the person
    if (cache.source && cache.source !== f.image) Object.assign(state.c, { cDesignSize: 1, cDesignX: 0, cDesignY: 0, cDesignTurn: 0 });
    Object.assign(cache, { source: f.image, w, h, cover: coverCanvas(f.image, w, h), cutKey: '', featherKey: '', cut: null, cutMask: null, head: null, placeKey: '', designAt: null });
    paintPanel();
  }
  // The AI cut-out is asked for once per photo and size; until it answers (or if it cannot run) the quick
  // colour cut stands in.
  if (ai.cover !== cache.cover) askAi(cache.cover);
  const matte = ai.cover === cache.cover ? ai.matte : null;
  const cutKey = `${matte ? 'ai' : 'quick'}|${s.cSense}|${s.cGrow}`;
  // The first cut of a photo takes a moment: the loading mark is shown first, and the cut made on the next
  // frames, so the mark is on screen while the page works.
  if (!cache.cut && cache.held !== cache.cover) {
    cache.held = cache.cover;
    waiting = true;
    showSpinner(true, 'Finding the person…');
    drawFinish(g, f);
    requestAnimationFrame(() => requestAnimationFrame(() => api.again?.()));
    return;
  }
  if (cache.cutKey !== cutKey) {
    cache.cutKey = cutKey;
    cache.cut = matte ? fromMatte(matte, { sense: s.cSense, grow: s.cGrow }) : findSubject(cache.cover, { sense: s.cSense, grow: s.cGrow });
    cache.cutShare = cache.cut.alpha.reduce((a, b) => a + b, 0) / cache.cut.alpha.length;
    cache.featherKey = '';
    const head = headOf(cache.cut);
    const fk = w / cache.cut.sw;
    cache.head = head && { x: head.x * fk, y: head.y * fk, size: head.size * fk };
  }
  if (cache.featherKey !== String(s.cFeather)) {
    cache.featherKey = String(s.cFeather);
    cache.cutMask = cutCanvas(cache.cut, w, h, s.cFeather * k);
  }
  // Behind the person, centred on the head
  const d = designOf(s.cDesign);
  const img = d?.img || null;
  const placeKey = img ? [cache.cutKey, d.id, s.cDesignSize].join('|') : '';
  if (img && cache.placeKey !== placeKey) {
    cache.placeKey = placeKey;
    cache.designAt = placeDesign(w, h, s, img, cache.head);
  }
  // Nothing is laid over the photo until the AI has answered for it (or cannot run) and the design and its
  // background have loaded: the design appears once, already behind the person.
  const answered = ai.cover === cache.cover && (ai.state === 'done' || ai.state === 'failed' || ai.state === 'off');
  const scene = {
    settings: s,
    cover: cache.cover,
    cutMask: cache.cutMask,
    design: img,
    designAt: img ? cache.designAt : null,
    designBack: d?.backImg || null,
    ready: answered && !!img && (!d.back || !!d.backImg),
  };
  waiting = !scene.ready;
  if (!waiting) showSpinner(false);

  g.save();
  drawCalligraphy(g, w, h, scene, pal);
  if (s.cShowCut) showCut(g, w, h, scene, pal);
  g.restore();
  drawFinish(g, f);
  paintNotes();
}

// The corner texts and the grain, as the Studio draws them, over the calligraphy.
function drawFinish(e, f) {
  const s = f.settings;
  const t = f.w;
  const n = f.h;
  const p = s.frameTextSize;
  e.save();
  e.globalAlpha = 1 * s.overlayOpacity;
  e.fillStyle = f.theme.stroke;
  e.font = `${p}px ${globalThis.__fa1nFont || 'Telegraf'}, system-ui, sans-serif`;
  e.textAlign = 'left';
  e.textBaseline = 'top';
  e.fillText(s.cornerTL, 40, 40);
  e.textAlign = 'right';
  e.textBaseline = 'top';
  e.fillText(s.cornerTR, t - 40, 40);
  e.textAlign = 'left';
  e.textBaseline = 'bottom';
  e.fillText(s.cornerBL, 40, n - 40);
  e.textAlign = 'right';
  e.textBaseline = 'bottom';
  e.fillText(s.cornerBR, t - 40, n - 40);
  if (f.overlay && f.overlayAmount > 0) {
    e.globalCompositeOperation = 'screen';
    e.globalAlpha = f.overlayAmount;
    e.drawImage(f.overlay, 0, 0, t, n);
    e.globalCompositeOperation = 'source-over';
  }
  e.globalAlpha = 1;
  e.restore();
}

// A new photo from the person (an upload or a sample, not Randomize All + Image) starts Calligraphy over too
function fresh() {
  state.c = { ...DEFAULTS };
  paintPanel();
}

const api = { on: () => state.style === 'calligraphy', draw, fresh, again: null };
globalThis.fa1nCall = api;

// ───────────── Panel ─────────────
//
// The controls are written in the Studio's own markup and inline styles, so the site's styling of the
// panel applies to them exactly as to its own controls.

const S = {
  header:
    'font-size: 9px; font-family: Telegraf, system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.14em; color: rgb(170, 170, 170); margin-bottom: 10px; margin-top: 22px; padding-top: 14px; border-top: 1px solid rgb(232, 230, 226); display: flex; justify-content: space-between; align-items: center; cursor: pointer; user-select: none;',
  sign: 'font-size: 13px; color: rgb(102, 102, 102); font-weight: 300; width: 14px; text-align: center;',
  sub: 'font-size: 10px; font-family: Telegraf, system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(119, 119, 119); margin-bottom: 4px;',
  hint: 'font-size: 8px; font-family: Telegraf, system-ui, sans-serif; color: rgb(187, 187, 187); margin-bottom: 12px; line-height: 1.4;',
  slider: 'margin-bottom: 14px;',
  sliderRow: 'display: flex; justify-content: space-between; margin-bottom: 2px;',
  sliderLabel: 'font-size: 10px; font-family: Telegraf, system-ui, sans-serif; text-transform: uppercase; letter-spacing: 0.08em; color: rgb(119, 119, 119);',
  sliderValue: 'font-size: 10px; font-family: Telegraf, system-ui, sans-serif; color: rgb(85, 85, 85);',
  sliderHint: 'font-size: 8px; font-family: Telegraf, system-ui, sans-serif; color: rgb(187, 187, 187); margin-bottom: 4px; line-height: 1.4;',
  range: 'width: 100%; accent-color: rgb(136, 136, 136);',
  row: 'display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px;',
  on: 'padding: 7px 12px; font-size: 11px; font-family: Telegraf, system-ui, sans-serif; letter-spacing: 0.04em; border: 1.5px solid rgb(85, 85, 85); border-radius: 0px; background: rgb(34, 34, 34); color: rgb(255, 255, 255); cursor: pointer; transition: 0.15s;',
  off: 'padding: 7px 12px; font-size: 11px; font-family: Telegraf, system-ui, sans-serif; letter-spacing: 0.04em; border: 1px solid rgb(221, 221, 221); border-radius: 0px; background: transparent; color: rgb(102, 102, 102); cursor: pointer; transition: 0.15s;',
  wide: ' width: 100%; margin-bottom: 4px;',
  note: 'font-size: 9px; font-family: Telegraf, system-ui, sans-serif; color: rgb(153, 153, 153); margin-bottom: 4px;',
  grid: 'display: grid; grid-template-columns: repeat(3, minmax(0px, 1fr)); gap: 6px; padding: 6px; border: 1px solid rgb(221, 221, 221); background: rgb(255, 255, 255); margin-bottom: 14px;',
  thumb: 'padding: 0px; border: none; background: transparent; cursor: pointer; text-align: left; min-width: 0px;',
  thumbImg: 'width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; outline: rgb(221, 221, 221) solid 1px; outline-offset: -1px;',
  thumbPicked: 'width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; outline: rgb(34, 34, 34) solid 2px; outline-offset: -2px;',
  thumbName: 'font-size: 8px; color: rgb(153, 153, 153); margin-top: 3px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
};

function el(tag, style, text) {
  const e = document.createElement(tag);
  if (style) e.setAttribute('style', style);
  if (text != null) e.textContent = text;
  e.dataset.fxCall = '';
  return e;
}

const painters = []; // keep each control showing the current value

// The panel's own styles set display on its elements, so hiding goes through one rule that wins over them
const hide = (n, off) => n.toggleAttribute('data-fx-call-off', !!off);

function header(title, key) {
  const sign = el('span', S.sign);
  const h = el('div', S.header);
  h.append(el('span', '', title), sign);
  if (key) {
    h.addEventListener('click', () => {
      open[key] = !open[key];
      paintPanel();
    });
    painters.push(() => {
      sign.textContent = open[key] ? '−' : '+';
    });
  } else sign.textContent = '−';
  return h;
}

const decimals = (step) => (step >= 1 ? 0 : step < 0.1 ? 2 : 1);

function slider(key, label, min, max, step, hint) {
  const value = el('span', S.sliderValue);
  const row = el('div', S.sliderRow);
  row.append(el('span', S.sliderLabel, label), value);
  const input = el('input', S.range);
  Object.assign(input, { type: 'range', min, max, step });
  input.setAttribute('aria-label', label);
  const box = el('div', S.slider);
  box.append(row);
  if (hint) box.append(el('div', S.sliderHint, hint));
  box.append(input);
  const show = () => {
    const v = state.c[key];
    value.textContent = step >= 1 ? String(Math.floor(v)) : v.toFixed(decimals(step));
    input.value = String(v);
  };
  input.addEventListener('input', () => {
    state.c[key] = Number(input.value);
    show();
    schedule();
  });
  painters.push(show);
  return box;
}

function choices(key, options) {
  const row = el('div', S.row);
  const buttons = options.map(([v, label]) => {
    const b = el('button', S.off, label);
    b.type = 'button';
    b.addEventListener('click', () => {
      state.c[key] = v;
      paintPanel();
      schedule();
    });
    row.append(b);
    return [v, b];
  });
  painters.push(() => buttons.forEach(([v, b]) => b.setAttribute('style', state.c[key] === v ? S.on : S.off)));
  return row;
}

function toggle(key, label) {
  const b = el('button', S.off + S.wide);
  b.type = 'button';
  b.addEventListener('click', () => {
    state.c[key] = !state.c[key];
    paintPanel();
    schedule();
  });
  painters.push(() => {
    b.textContent = `${label} ${state.c[key] ? 'On' : 'Off'}`;
    b.setAttribute('style', (state.c[key] ? S.on : S.off) + S.wide);
  });
  return b;
}

function designGrid() {
  const grid = el('div', S.grid);
  let listed = '';
  painters.push(() => {
    const ids = designs.map((d) => d.id).join('|');
    if (ids !== listed) {
      listed = ids;
      grid.replaceChildren(
        ...designs.map((d) => {
          const b = el('button', S.thumb);
          b.type = 'button';
          b.title = d.name;
          b.dataset.id = d.id;
          const img = el('img', S.thumbImg);
          Object.assign(img, { src: d.thumb, alt: '', loading: 'lazy', decoding: 'async' });
          b.append(img, el('div', S.thumbName, d.name));
          b.addEventListener('click', () => {
            if (state.c.cDesign === d.id) return;
            state.c.cDesign = d.id;
            paintPanel();
            schedule();
          });
          return b;
        }),
      );
    }
    const current = designs.some((d) => d.id === state.c.cDesign) ? state.c.cDesign : designs[0]?.id;
    for (const b of grid.children) {
      const picked = b.dataset.id === current;
      b.setAttribute('aria-pressed', String(picked));
      b.firstChild.setAttribute('style', picked ? S.thumbPicked : S.thumbImg);
    }
  });
  return grid;
}

const waitNote = el('div', S.note);
const cutNote = el('div', S.note);

function paintNotes() {
  if (state.style !== 'calligraphy') return;
  const loading = `Loading ${ai.model === 'people' ? 'the person finder' : 'the AI cut-out'} · ${Math.round(ai.share * 100)}%`;
  hide(waitNote, !waiting || !open.look);
  if (waiting) waitNote.textContent = ai.state === 'loading' ? loading : ai.state === 'working' ? 'Finding the person…' : 'Loading the design…';
  showSpinner(waiting, waitNote.textContent);
  const p = Math.round((cache.cutShare || 0) * 100);
  const people = ai.state === 'done' ? ai.matte?.people || 0 : 0;
  // A person the finder saw is the subject, however small they stand in the picture
  const found = people ? null : p < 2 ? 'No clear subject. Raise Sensitivity, or try another photo.' : p > 80 ? 'The cut takes nearly everything. Lower Sensitivity.' : null;
  const who = people > 1 ? `${people} people found` : people === 1 ? 'Person found' : 'Subject cut out';
  if (ai.state === 'loading') cutNote.textContent = loading;
  else if (ai.state === 'working') cutNote.textContent = 'Finding the person…';
  else if (ai.state === 'failed') cutNote.textContent = found || `The AI cut-out could not run here; quick cut · ${p}% of the poster`;
  else if (ai.state === 'done') cutNote.textContent = found || `${who} by AI · ${p}% of the poster`;
  else if (ON_PHONE) cutNote.textContent = found || `Quick cut on this phone · ${p}% of the poster`;
  else cutNote.textContent = found || `Subject found · ${p}% of the poster`;
}

// Style: always there
const styleRow = el('div', S.row);
const styleButtons = [
  ['classic', 'Classic'],
  ['calligraphy', 'Calligraphy'],
].map(([v, label]) => {
  const b = el('button', S.off, label);
  b.type = 'button';
  b.addEventListener('click', () => {
    if (state.style === v) return;
    state.style = v;
    if (v !== 'calligraphy') showSpinner(false);
    paintPanel();
    schedule();
  });
  styleRow.append(b);
  return [v, b];
});
painters.push(() => styleButtons.forEach(([v, b]) => b.setAttribute('style', state.style === v ? S.on : S.off)));
const styleBlock = [header('Style'), styleRow, el('div', S.hint, 'Two ways to read the same photo. Your photo, mosaic, frame text, colours and grain carry across.')];

// Calligraphy: Look and Cut-out
const lookBody = [
  el('div', S.hint, 'A finished calligraphy piece, set behind the person and centred on the head. The person is cut out and stays in front. Randomize All switches to the other design.'),
  waitNote,
  el('div', S.sub, 'Design'),
  designGrid(),
  slider('cOpacity', 'Strength', 0, 1, 0.05, 'How strongly the calligraphy shows'),
  slider('cDesignSize', 'Size', 0.2, 2, 0.05, 'Measured from the height of the poster'),
  slider('cDesignX', 'Across', -60, 60, 1, 'Moves it left or right of where it sits'),
  slider('cDesignY', 'Up and down', -60, 60, 1, 'Moves it up or down'),
  slider('cDesignTurn', 'Turn', -180, 180, 1),
  slider('cBack', 'Background script', 0, 1, 0.05, 'The faint calligraphy across the whole poster, behind the person'),
  slider('cDesignDim', 'Darken', 0, 1, 0.05, 'Darkens the photo behind the design so it reads'),
  el('div', S.sub, 'Colour'),
  choices('cDesignInk', [
    ['own', 'As made'],
    ['ink', 'Palette'],
  ]),
];
const designBox = lookBody[3];
const backSlider = lookBody[9];
const cutBody = [
  cutNote,
  toggle('cShowCut', 'Show the cut'),
  el('div', S.hint, ON_PHONE
    ? 'On a phone the cut is made by colour and contrast, which is light enough for its memory. On a computer two AI models cut the person out at full detail. A PNG with a transparent background is used as it is.'
    : 'Two AI models work in your own browser; the photo never leaves it. One finds the people, the other cuts them out at full detail; with no one in the photo it takes the main subject. The first time, they download once (about 110 MB). A PNG with a transparent background is used as it is.'),
  slider('cSense', 'Sensitivity', 0, 100, 1, 'Raise it if parts of the subject are missing; lower it if background gets in'),
  slider('cGrow', 'Grow', -20, 40, 1, 'Grows or trims the edge of the cut'),
  slider('cFeather', 'Soft edge', 0, 12, 0.5, 'Softens the outline of the cut'),
  slider('cLift', 'Lift', 0, 1, 0.05, 'A soft shadow that lifts the subject off what is behind it'),
];
const lookHead = header('Look', 'look');
const cutHead = header('Cut-out', 'cut');
const ours = [...styleBlock, lookHead, ...lookBody, cutHead, ...cutBody];

function paintPanel() {
  const call = state.style === 'calligraphy';
  painters.forEach((p) => p());
  hide(lookHead, !call);
  hide(cutHead, !call);
  lookBody.forEach((n) => hide(n, !call || !open.look));
  cutBody.forEach((n) => hide(n, !call || !open.cut));
  hide(designBox, !call || !open.look || !designs.length);
  hide(backSlider, !call || !open.look || !designOf(state.c.cDesign)?.back);
  if (call) paintNotes();
  hide(waitNote, !call || !open.look || !waiting);
  hideClassic();
}

// ───────────── Placing the controls in the Studio's panel ─────────────

const PANEL = '#root>div>div:first-child';
const panelOf = () => document.querySelector(PANEL);

// The Studio's section headers, in order: Image, Pixelate, Frame Text, Crosshair Frame, Chain, Detection,
// Shapes, Connections, Palette, Artboard Size, Texture / Noise, Export. Found by their shape, so it works
// in Arabic too.
const isHeader = (n) => {
  if (n.dataset.fxCall !== undefined) return false;
  const sp = n.querySelectorAll(':scope>span');
  return n.tagName === 'DIV' && sp.length === 2 && /^[+−]$/.test(sp[1].textContent.trim());
};
const CLASSIC_ONLY = [3, 4, 5, 6, 7]; // Crosshair Frame, Chain, Detection, Shapes, Connections

// While Calligraphy is on, the sections that only shape Classic's marks are hidden
function hideClassic() {
  const panel = panelOf();
  if (!panel) return;
  const call = state.style === 'calligraphy';
  const kids = [...panel.children];
  const heads = kids.filter(isHeader);
  const off = new Set();
  if (call && heads.length === 12) {
    for (const i of CLASSIC_ONLY) {
      let n = heads[i];
      do {
        off.add(n);
        n = n.nextElementSibling;
      } while (n && !isHeader(n));
    }
  }
  for (const n of kids) {
    if (n.dataset.fxCall !== undefined) continue;
    if (off.has(n)) n.setAttribute('data-fx-call-off', '');
    else if (n.hasAttribute('data-fx-call-off')) n.removeAttribute('data-fx-call-off');
  }
}

const css = document.createElement('style');
// Strong enough to win over the panel's own !important rules
css.textContent = '#root [data-fx-call-off]:not(#fx-a):not(#fx-b){display:none!important}';
document.head.append(css);

// Right after the Randomize buttons and their note, before Image
function mount() {
  const panel = panelOf();
  if (!panel) return;
  const kids = [...panel.children].filter((n) => n.dataset.fxCall === undefined);
  const firstHeader = kids.find(isHeader);
  if (!firstHeader) return;
  if (ours[0].parentElement !== panel || ours[ours.length - 1].nextElementSibling !== firstHeader) {
    for (const n of ours) panel.insertBefore(n, firstHeader);
  }
  hideClassic();
}

// Randomize All in Calligraphy switches to the other design, in the same place behind the person
document.addEventListener(
  'click',
  (e) => {
    if (state.style !== 'calligraphy') return;
    const panel = panelOf();
    const b = e.target.closest?.('button');
    if (!panel || !b || b.parentElement !== panel || b.dataset.fxCall !== undefined) return;
    const buttons = [...panel.children].filter((n) => n.tagName === 'BUTTON' && n.dataset.fxCall === undefined);
    if (b !== buttons[0] && b !== buttons[1]) return; // Randomize All, Randomize All + Image
    const others = designs.filter((d) => d.id !== designOf(state.c.cDesign)?.id);
    if (others.length) state.c.cDesign = others[Math.floor(Math.random() * others.length)].id;
    Object.assign(state.c, { cDesignSize: 1, cDesignX: 0, cDesignY: 0, cDesignTurn: 0 });
    paintPanel();
    schedule();
  },
  true,
);

let pending = false;
new MutationObserver(() => {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    mount();
  });
}).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });

paintPanel();
mount();
readDesigns().then((list) => {
  designs = list;
  paintPanel();
  schedule();
});

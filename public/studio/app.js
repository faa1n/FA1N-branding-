// FA1N Studio: the control panel and the stage around the engine.
// Builds the editor inside #root, keeps one state object, and redraws the poster when it changes.
// The platform (Explore, Publish, account, language, full view) is added by /platform/studio.js.
//
// Two styles share the photo, mosaic, corner notes, colours, canvas and grain: Classic (classic.js) and
// FA1N (fa1n.js). To retire Classic: delete classic.js, the parts marked CLASSIC below, and its branch in
// engine.js.

import {
  ARTBOARDS,
  FACES,
  ORIGINAL_LONG_SIDE,
  PALETTES,
  coverCanvas,
  draw,
  fieldCanvas,
  findNodes,
  grainTile,
  linkPoints,
  paletteOf,
  pickPoints,
  readGrid,
  dialOf,
  meshOf,
  readSignal,
  placeDesign,
  findSubject,
  cutCanvas,
} from './engine.js';
import { canCutOut, matteOf } from './cutout.js';
import { fromMatte, headOf } from './subject.js';

// Your own photos: put them in /public/presets/ and list them in presets.json, for example
//   [{ "file": "night-walk.jpg", "name": "Night Walk", "thumb": "thumbs/night-walk.jpg" }]
// ("thumb" is optional). The first one is the starting photo. With an empty list the Studio starts from
// a placeholder field and the preset picker stays hidden.
const PRESET_LIST = '/presets/presets.json';
let presets = [];

// CALLIGRAPHY: ready-made designs, light on a clear ground. Put them in /public/presets/designs/ and list
// them in designs.json the same way, for example
//   [{ "file": "column-whole.png", "name": "Column", "thumb": "thumbs/column-whole.jpg", "back": "back-script.png" }]
// "back" (optional) is the design's own background calligraphy, laid faintly over the whole poster.
// A picture with a plain black or white ground works too: the ground turns clear when it loads.
const DESIGN_LIST = '/presets/designs/designs.json';
let designs = []; // { id, name, src, thumb, back, img, backImg }

// A phone photo can be 48 MP; every redraw would resample it. Photos are held to this long side.
const UPLOAD_LONG_SIDE = 2400;

const DEFAULTS = Object.freeze({
  // Shared
  imageOpacity: 0.8,
  pixelSize: 20,
  pixelRadius: 120,
  pixelStroke: true,
  cornerTL: '',
  cornerTR: '',
  cornerBL: '',
  cornerBR: '',
  frameTextSize: 13,
  font: 'telegraf',
  // CLASSIC: reading
  mode: 'combined',
  blockSize: 20,
  threshold: 26,
  maxCircles: 70,
  minDistance: 48,
  // CLASSIC: marks
  shape: 'circle',
  minRadius: 5,
  maxRadius: 28,
  circleStroke: 0.9,
  sizeSeed: 17,
  labelSize: 9,
  overlayOpacity: 0.9,
  // CLASSIC: lines
  connectionDist: 130,
  lineWeight: 0.7,
  // CLASSIC: sight
  crosshairEnabled: true,
  crosshairFrameSize: 55,
  crosshairOffsetY: 0,
  crosshairDash: 6,
  crosshairStroke: 0.9,
  crosshairStarSize: 32,
  crosshairStarPoints: 4,
  // CLASSIC: rings
  chainEnabled: true,
  chainCount: 9,
  chainAngle: 30,
  chainBaseRadius: 220,
  chainRatio: 0.82,
  chainOffsetX: 0,
  chainOffsetY: 0,
  chainIntersections: true,
  chainIntersectionSize: 4,
  // FA1N: signal
  fMode: 'combined',
  fCell: 14,
  fCutoff: 20,
  fMax: 120,
  fGap: 42,
  // FA1N: nodes
  fShape: 'circle',
  fMinSize: 3,
  fMaxSize: 15,
  fScale: 1,
  fLine: 0.6,
  fCoords: true,
  fCoordSize: 8.5,
  fCoordCount: 120,
  fInk: 0.95,
  // FA1N: mesh
  fReach: 160,
  fNeighbours: 4,
  fMeshLine: 0.55,
  // FA1N: spine
  fSpine: true,
  fSpineCount: 11,
  fSpineAngle: 90,
  fSpineSize: 170,
  fSpineCurve: 0.84,
  fSpineOverlap: 0.55,
  fSpineX: 0,
  fSpineY: 0,
  fCross: true,
  fCrossSize: 3,
  fReadout: 'slash',
  // FA1N: guide
  fGuide: true,
  fGuideSize: 58,
  fGuideShift: 0,
  fGuideDash: 5,
  // FA1N: dial
  fDial: true,
  fDialSize: 36,
  fDialX: 0,
  fDialY: 0,
  fDialTurn: 0,
  fDialSweep: 40,
  // CALLIGRAPHY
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
  cBack: 0.14,
});

// ───────────── State ─────────────

const state = {
  style: 'classic', // 'classic', 'fa1n' or 'calligraphy'
  settings: { ...DEFAULTS },
  palette: PALETTES[0].id,
  size: 'portrait', // an artboard id, or 'original'
  zones: [],
  textureOpacity: 0.45,
  preset: null, // the preset photo in use, if any
};

let photo = null; // an image or canvas; null means the placeholder field
let texture = null; // the made grain, or one they loaded
let ownTexture = false;
const open = { style: true, image: true, pixelate: false, frameText: false, crosshair: false, chain: false, detection: true, shapes: true, connections: false, fSignal: true, fNodes: true, fMesh: true, fSpine: true, fDial: true, fGuide: false, cLook: true, cCut: false, palette: false, size: false, texture: false, export: true };

function artboard() {
  if (state.size === 'original' && photo) return photoShape();
  const a = ARTBOARDS.find((b) => b.id === state.size) || ARTBOARDS[0];
  return { w: a.w, h: a.h };
}

// The photo's own proportions, its long side scaled to ORIGINAL_LONG_SIDE.
function photoShape() {
  const w = photo.naturalWidth || photo.width;
  const h = photo.naturalHeight || photo.height;
  const k = ORIGINAL_LONG_SIDE / Math.max(w, h);
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

// ───────────── Undo ─────────────

const history = [];
const snapshot = () => JSON.stringify({ style: state.style, settings: state.settings, palette: state.palette, size: state.size, zones: state.zones, textureOpacity: state.textureOpacity });
function remember() {
  const s = snapshot();
  if (history[history.length - 1] !== s) history.push(s);
  if (history.length > 120) history.shift();
}
function undo() {
  const s = history.pop();
  if (!s) return;
  Object.assign(state, JSON.parse(s));
  refreshPanel();
  schedule();
}

// ───────────── Small DOM helpers ─────────────

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) n.append(k);
  return n;
}

const decimals = (step) => (String(step).split('.')[1] || '').length;
const show = (v, step) => Number(v).toFixed(decimals(step));

// Every control registers how to bring itself up to date with the state (after undo, a shuffle, a photo).
const refreshers = [];
function refreshPanel() {
  refreshers.forEach((f) => f());
}

function slider(key, label, min, max, step, hint, { root = 'settings' } = {}) {
  const read = () => (root === 'settings' ? state.settings[key] : state[key]);
  const value = el('span', { class: 'st-value', text: show(read(), step) });
  const input = el('input', { type: 'range', min, max, step, value: read(), 'aria-label': label });
  let started = false;
  input.addEventListener('input', () => {
    if (!started) {
      remember();
      started = true;
    }
    const v = Number(input.value);
    if (root === 'settings') state.settings[key] = v;
    else state[key] = v;
    value.textContent = show(v, step);
    schedule();
  });
  input.addEventListener('change', () => {
    started = false;
  });
  refreshers.push(() => {
    input.value = read();
    value.textContent = show(read(), step);
  });
  return el('div', { class: 'st-control' }, el('div', { class: 'st-row' }, el('span', { class: 'st-label', text: label }), value), el('p', { class: 'st-hint', text: hint }), input);
}

// A full-width switch that reads "Sight · on" / "Sight · off"
function toggle(key, name) {
  const b = el('button', { type: 'button', class: 'st-btn st-toggle' });
  const paint = () => {
    const on = !!state.settings[key];
    b.textContent = `${name} · ${on ? 'on' : 'off'}`;
    b.setAttribute('aria-pressed', String(on));
  };
  b.addEventListener('click', () => {
    remember();
    state.settings[key] = !state.settings[key];
    refreshPanel();
    schedule();
  });
  refreshers.push(paint);
  paint();
  return b;
}

// A row of choices where one is picked. `root` is 'settings' or 'state'.
function choices(key, options, { cls = '', attr, root = 'settings' } = {}) {
  const obj = () => (root === 'settings' ? state.settings : state);
  const row = el('div', { class: `st-choices ${cls}`.trim(), role: 'group' });
  const buttons = options.map(([value, text]) => {
    const b = el('button', { type: 'button', class: 'st-btn st-choice', text });
    if (attr) b.setAttribute(attr, value);
    b.addEventListener('click', () => {
      if (obj()[key] === value) return;
      remember();
      obj()[key] = value;
      refreshPanel();
      schedule();
    });
    row.append(b);
    return [value, b];
  });
  const paint = () => buttons.forEach(([v, b]) => b.setAttribute('aria-pressed', String(obj()[key] === v)));
  refreshers.push(paint);
  paint();
  return row;
}

// A collapsible section. With `only`, it shows only while that style is picked.
function section(id, title, build, { only } = {}) {
  const body = el('div', { class: 'st-body', id: `st-${id}` });
  const head = el(
    'button',
    { type: 'button', class: 'st-section', 'aria-controls': `st-${id}`, 'aria-expanded': String(open[id]) },
    el('span', { text: title }),
    el('span', { class: 'st-chevron', 'aria-hidden': 'true' }),
  );
  let built = false;
  const paint = () => {
    const shown = !only || state.style === only;
    head.hidden = !shown;
    head.setAttribute('aria-expanded', String(open[id]));
    body.hidden = !shown || !open[id];
    if (shown && open[id] && !built) {
      built = true;
      body.append(...[build()].flat(Infinity).filter((n) => n != null && n !== false));
    }
  };
  head.addEventListener('click', () => {
    open[id] = !open[id];
    paint();
  });
  refreshers.push(paint);
  paint();
  return [head, body];
}

// Controls that only matter while their switch is on
function whenOn(key, build) {
  const box = el('div', { class: 'st-group' }, build());
  const paint = () => {
    box.hidden = !state.settings[key];
  };
  refreshers.push(paint);
  paint();
  return box;
}

const label = (text) => el('div', { class: 'st-label st-label--block', text });
const hint = (text) => el('p', { class: 'st-hint', text });

// ───────────── Photos ─────────────

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Large photos are drawn once onto a canvas no longer than UPLOAD_LONG_SIDE.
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

async function openFile(file) {
  const url = URL.createObjectURL(file);
  try {
    return shrink(await loadImage(url));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function setPhoto(img, { preset = null } = {}) {
  photo = img;
  state.preset = preset;
  state.size = 'original';
  refreshPanel();
  schedule();
}

async function usePreset(p) {
  if (!p) return;
  remember();
  try {
    setPhoto(shrink(await loadImage(p.src)), { preset: p.id });
  } catch {
    /* a preset that fails to load leaves the current photo */
  }
}

async function readPresets() {
  try {
    const res = await fetch(PRESET_LIST, { cache: 'no-cache' });
    if (!res.ok) return [];
    const list = await res.json();
    if (!Array.isArray(list)) return [];
    const safe = (f) => typeof f === 'string' && /^[\w./-]+\.(jpe?g|png|webp|avif)$/i.test(f) && !f.includes('..');
    return list
      .filter((p) => p && safe(p.file))
      .map((p) => ({
        id: p.file,
        name: String(p.name || p.file.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ')),
        src: `/presets/${p.file}`,
        thumb: `/presets/${safe(p.thumb) ? p.thumb : p.file}`,
      }));
  } catch {
    return [];
  }
}

// CALLIGRAPHY: the designs listed in designs.json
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

// ───────────── Shuffle ─────────────

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max, step = 1) => {
  const n = Math.round((max - min) / step);
  return +(min + Math.floor(Math.random() * (n + 1)) * step).toFixed(decimals(step));
};

// A fresh look for the style in use. Classic keeps its rings' place and size (their direction moves);
// FA1N picks a mesh mood (minimal, constellation or dense) and a spine axis, and keeps the spine's place.
// Calligraphy switches to the other design, in the same place behind the person.
function shuffle() {
  const s = state.settings;
  Object.assign(s, {
    pixelSize: between(6, 40, 2),
    pixelRadius: between(50, 280, 10),
  });
  if (state.style === 'calligraphy') {
    // The other design, in the same place: behind the person, centred on the head
    const others = designs.filter((d) => d.id !== designOf(s.cDesign)?.id);
    Object.assign(s, { cDesign: others.length ? pick(others).id : s.cDesign, cDesignSize: 1, cDesignX: 0, cDesignY: 0, cDesignTurn: 0 });
    return;
  }
  if (state.style === 'fa1n') {
    // Three moods, all inside the editorial sweet spot: never near-empty, never a wall of lines. Spacing
    // stays generous in every mood, so nodes spread over the whole subject instead of clumping.
    // Floating shapes are the rarest; the subject-hugging moods come up most.
    const mood = pick(['floating', 'constellation', 'constellation', 'sculpture', 'sculpture']);
    const mesh = {
      floating: { fNeighbours: 0, fReach: 0, fMax: between(50, 80, 5), fGap: between(50, 68, 2), fCell: between(14, 20, 2), fCoordCount: between(50, 80, 5) },
      constellation: { fNeighbours: between(1, 3), fReach: between(120, 180, 10), fMax: between(70, 110, 5), fGap: between(46, 64, 2), fCell: between(12, 16, 2), fCoordCount: between(60, 110, 5) },
      sculpture: { fNeighbours: between(4, 6), fReach: between(130, 190, 10), fMax: between(140, 210, 10), fGap: between(32, 44, 2), fCell: between(10, 13), fCoordCount: between(80, 160, 5) },
    }[mood];
    const axis = pick([0, 90, 45, 135, between(10, 170, 5)]);
    // Mostly the modes that follow lit contours; Dark only now and then
    const mode = pick(['combined', 'combined', 'combined', 'contrast', 'contrast', 'bright', 'bright', 'dark']);
    Object.assign(s, mesh, {
      fMode: mode,
      fCutoff: mode === 'dark' ? between(22, 34) : between(12, 28),
      fShape: Math.random() < 0.65 ? 'circle' : 'square',
      // Close-packed sculptures keep their shapes a little smaller so they do not stack
      fMinSize: mood === 'sculpture' ? between(2.5, 3.5, 0.5) : between(3, 4, 0.5),
      fMaxSize: mood === 'sculpture' ? between(9, 13) : between(12, 16),
      fMeshLine: between(0.5, 0.65, 0.05),
      fCoords: Math.random() < 0.9,
      fSpineAngle: axis,
      fSpineCount: between(7, 13),
      fSpineSize: between(120, 190, 5),
      fSpineCurve: between(0.78, 0.9, 0.02),
      fSpineOverlap: between(0.5, 0.62, 0.01),
      fReadout: pick(['slash', 'slash', 'p']),
      fGuide: Math.random() < 0.85,
      fDialTurn: between(0, 355, 5),
      fDialSweep: between(0, 90, 5),
      fGuideSize: between(40, 90),
    });
    return;
  }
  // CLASSIC
  Object.assign(s, {
    mode: pick(['combined', 'contrast', 'bright', 'dark']),
    blockSize: between(8, 40, 4),
    threshold: between(10, 60),
    maxCircles: between(30, 220, 5),
    minDistance: between(15, 80, 5),
    shape: Math.random() < 0.75 ? 'circle' : 'square',
    minRadius: between(2, 12),
    maxRadius: between(14, 80, 2),
    circleStroke: between(0.5, 2, 0.1),
    sizeSeed: between(1, 999),
    labelSize: between(6, 14),
    connectionDist: between(0, 260, 10),
    lineWeight: between(0.3, 1.6, 0.1),
    crosshairEnabled: Math.random() < 0.8,
    crosshairFrameSize: between(30, 90),
    crosshairDash: between(4, 20),
    crosshairStarSize: between(20, 120, 2),
    crosshairStarPoints: between(2, 6),
    chainAngle: between(0, 180),
  });
}

// ───────────── Drawing ─────────────

const canvas = el('canvas', { width: 1200, height: 1600, 'aria-label': 'Your poster. Tap it to drop a mosaic square.' });
// Cached steps: the fitted photo, then each style's reading, marks and lines.
const cache = {};

function scene() {
  const { w, h } = artboard();
  const s = state.settings;
  const source = photo || cache.field;
  if (cache.source !== source || cache.w !== w || cache.h !== h) {
    Object.assign(cache, { source, w, h, cover: coverCanvas(source, w, h), cells: null, block: 0, signal: null, step: 0, pickKey: '', markKey: '', cStep: 0, cSignal: null, cutKey: '', featherKey: '', cut: null, cutMask: null, subject: null, fSubjectKey: '', fSubject: null, placeKey: '', designAt: null });
  }
  const out = { style: state.style, w, h, cover: cache.cover, texture, zones: state.zones, palette: state.palette, textureOpacity: state.textureOpacity, settings: s, points: [], pairs: [], nodes: [], mesh: [] };
  // The person is looked for as soon as a photo is on screen, whatever the style, so Calligraphy finds
  // them already cut out. It waits for a quiet moment, so the poster in front is drawn first.
  if (photo && ai.cover !== cache.cover) warmAi(cache.cover);

  if (state.style === 'calligraphy') {
    const k = Math.min(w, h) / 1200;
    // The subject is always cut out; the design goes behind it. The AI cut-out is asked for once per
    // photo and size; until it answers (or if it cannot run) the quick colour cut stands in.
    if (ai.cover !== cache.cover) askAi(cache.cover);
    const matte = ai.cover === cache.cover ? ai.matte : null;
    const cutKey = `${matte ? 'ai' : 'quick'}|${s.cSense}|${s.cGrow}`;
    if (cache.cutKey !== cutKey) {
      cache.cutKey = cutKey;
      cache.cut = matte ? fromMatte(matte, { sense: s.cSense, grow: s.cGrow }) : findSubject(cache.cover, { sense: s.cSense, grow: s.cGrow });
      cache.cutShare = cache.cut.alpha.reduce((a, b) => a + b, 0) / cache.cut.alpha.length;
      cache.featherKey = '';
      const head = headOf(cache.cut);
      const f = w / cache.cut.sw;
      cache.head = head && { x: head.x * f, y: head.y * f, size: head.size * f };
    }
    out.head = cache.head;
    if (cache.featherKey !== String(s.cFeather)) {
      cache.featherKey = String(s.cFeather);
      cache.cutMask = cutCanvas(cache.cut, w, h, s.cFeather * k);
    }
    out.cutMask = cache.cutMask;
    // Behind the person, centred on the head
    const d = designOf(s.cDesign);
    const img = d?.img || null;
    const placeKey = img ? [cache.cutKey, d.id, s.cDesignSize].join('|') : '';
    if (img && cache.placeKey !== placeKey) {
      cache.placeKey = placeKey;
      cache.designAt = placeDesign(w, h, s, img, cache.head);
    }
    out.design = img;
    out.designAt = img ? cache.designAt : null;
    out.designBack = d?.backImg || null;
    // Nothing is laid over the photo until the AI has answered for it (or cannot run) and the design and
    // its background have loaded: the design appears once, already behind the person, never in a first
    // place it then leaves.
    const answered = ai.cover === cache.cover && (ai.state === 'done' || ai.state === 'failed' || ai.state === 'off');
    out.ready = answered && !!img && (!d.back || !!d.backImg);
    waiting = !out.ready;
    return out;
  }

  if (state.style === 'fa1n') {
    const k = Math.min(w, h) / 1200; // spacing and reach are set for a 1200 px short edge
    // Nodes keep to the subject: the same cut-out the Calligraphy style uses (the AI one once it has
    // answered, the quick colour cut until then). The placeholder field has no subject and uses none.
    if (photo && ai.cover !== cache.cover) askAi(cache.cover);
    const matte = photo && ai.cover === cache.cover ? ai.matte : null;
    const subjectKey = !photo ? 'none' : matte ? 'ai' : 'quick';
    if (cache.fSubjectKey !== subjectKey) {
      cache.fSubjectKey = subjectKey;
      cache.fSubject = !photo ? null : matte ? fromMatte(matte, { sense: 50, grow: 0 }) : findSubject(cache.cover, { sense: 50, grow: 0 });
      cache.markKey = '';
    }
    if (cache.step !== s.fCell) {
      cache.step = s.fCell;
      cache.signal = readSignal(cache.cover, Math.max(4, Math.round(s.fCell * k)));
      cache.markKey = '';
    }
    const markKey = [cache.step, s.fMode, s.fCutoff, s.fMax, s.fGap, s.fReach, s.fNeighbours].join('|');
    if (cache.markKey !== markKey) {
      cache.markKey = markKey;
      cache.nodes = findNodes(cache.signal, { mode: s.fMode, cutoff: s.fCutoff, max: s.fMax, gap: s.fGap * k, subject: cache.fSubject });
      cache.mesh = meshOf(cache.nodes, s.fReach * k, s.fNeighbours);
    }
    out.nodes = cache.nodes;
    out.mesh = cache.mesh;
    return out;
  }

  // CLASSIC
  if (cache.block !== s.blockSize) {
    cache.block = s.blockSize;
    cache.cells = readGrid(cache.cover, s.blockSize);
    cache.pickKey = '';
  }
  const pickKey = [cache.block, s.mode, s.threshold, s.maxCircles, s.minDistance, s.minRadius, s.maxRadius, s.sizeSeed].join('|');
  if (cache.pickKey !== pickKey) {
    cache.pickKey = pickKey;
    cache.points = pickPoints(cache.cells, { mode: s.mode, threshold: s.threshold, max: s.maxCircles, spacing: s.minDistance, minR: s.minRadius, maxR: s.maxRadius, seed: s.sizeSeed });
    cache.linkKey = '';
  }
  const linkKey = `${pickKey}|${s.connectionDist}`;
  if (cache.linkKey !== linkKey) {
    cache.linkKey = linkKey;
    cache.pairs = linkPoints(cache.points, s.connectionDist);
  }
  out.points = cache.points;
  out.pairs = cache.pairs;
  return out;
}

let queued = 0;
function schedule() {
  if (queued) return;
  queued = requestAnimationFrame(() => {
    queued = 0;
    render();
  });
}

const print = el('div', { class: 'st-print' }, canvas);
const meta = el('div', { class: 'st-meta' });
const zoneCount = el('div', { class: 'st-count', 'aria-live': 'polite' });
const cutNote = el('p', { class: 'st-hint', 'aria-live': 'polite' });

const waitNote = el('p', { class: 'st-hint', 'aria-live': 'polite' });
waitNote.hidden = true;
let waiting = false; // CALLIGRAPHY: the design is held back until the person is found

// The AI cut-out for the photo in use: { cover, state: 'loading' | 'working' | 'done' | 'failed', share, matte }
const ai = { cover: null, state: '', share: 0, model: '', matte: null };

// Asks for the cut-out of `cover` once the browser has a quiet moment, if it is still the photo on screen
let warming = null;
function warmAi(cover) {
  if (warming === cover) return;
  warming = cover;
  const go = () => {
    if (warming === cover) warming = null;
    if (cache.cover === cover && ai.cover !== cover) askAi(cover);
  };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 300);
}
function askAi(cover) {
  Object.assign(ai, { cover, matte: null, share: 0 });
  // A photo with its own transparent background is already cut; one that has no subject to find is the placeholder
  if (!canCutOut() || !photo || hasOwnAlpha(cover)) {
    ai.state = 'off';
    return;
  }
  ai.state = 'working';
  matteOf(cover, (share, model) => {
    if (ai.cover !== cover) return;
    ai.state = share < 1 ? 'loading' : 'working';
    ai.share = share;
    ai.model = model;
    paintCutNote();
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
      paintCutNote();
    });
}
function hasOwnAlpha(cover) {
  const g = cover.getContext('2d', { willReadFrequently: true });
  const d = g.getImageData(0, 0, cover.width, cover.height).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 200) clear += 1;
  return clear > d.length / 4 / 97 / 20;
}
function paintCutNote() {
  if (state.style !== 'calligraphy') return;
  const loading = `Loading ${ai.model === 'people' ? 'the person finder' : 'the AI cut-out'} · ${Math.round(ai.share * 100)}%`;
  waitNote.hidden = !waiting;
  if (waiting) waitNote.textContent = ai.state === 'loading' ? loading : ai.state === 'working' ? 'Finding the person…' : 'Loading the design…';
  const p = Math.round((cache.cutShare || 0) * 100);
  const people = ai.state === 'done' ? ai.matte?.people || 0 : 0;
  // A person the finder saw is the subject, however small they stand in the picture
  const found = people ? null : p < 2 ? 'No clear subject. Raise Sensitivity, or try another photo.' : p > 80 ? 'The cut takes nearly everything. Lower Sensitivity.' : null;
  const who = people > 1 ? `${people} people found` : people === 1 ? 'Person found' : 'Subject cut out';
  if (ai.state === 'loading') cutNote.textContent = loading;
  else if (ai.state === 'working') cutNote.textContent = 'Finding the person…';
  else if (ai.state === 'failed') cutNote.textContent = found || `The AI cut-out could not run here; quick cut · ${p}% of the poster`;
  else if (ai.state === 'done') cutNote.textContent = found || `${who} by AI · ${p}% of the poster`;
  else cutNote.textContent = found || `Subject found · ${p}% of the poster`;
}

function render() {
  const sc = scene();
  draw(canvas, sc);
  print.dataset.size = `${sc.w} × ${sc.h} px`;
  meta.textContent = `${sc.w} × ${sc.h} · ${paletteOf(state.palette).name}`;
  const n = state.zones.length;
  zoneCount.textContent = n ? `${n} ${n === 1 ? 'square' : 'squares'}` : 'No squares yet';
  if (state.style === 'calligraphy' && cache.cut) paintCutNote();
  fit();
  document.dispatchEvent(new CustomEvent('studio:render', { detail: { canvas } }));
}

// Text in the poster waits for its face; draw again once it has arrived.
function loadFace() {
  if (!document.fonts?.load) return;
  const f = FACES.find((x) => x.id === state.settings.font) || FACES[0];
  Promise.all([
    document.fonts.load(`400 16px ${f.family}`),
    document.fonts.load(`500 16px ${f.family}`),
    document.fonts.load('400 16px "JetBrains Mono"'),
  ]).then(schedule, () => {});
}

// ───────────── Panel: shared sections ─────────────

function styleSection() {
  return [
    choices(
      'style',
      [
        ['classic', 'Classic'],
        ['fa1n', 'FA1N'],
        ['calligraphy', 'Calligraphy'],
      ],
      { root: 'state' },
    ),
    hint('Three ways to read the same photo. Your photo, mosaic, notes, colours and grain carry across.'),
  ];
}

function imageSection() {
  const fileInput = el('input', { type: 'file', accept: 'image/*', class: 'st-file' });
  const uploadText = el('span');
  const upload = el('label', { class: 'st-btn st-upload' }, uploadText, fileInput);
  refreshers.push(() => {
    uploadText.textContent = photo ? 'Change photo' : 'Choose a photo';
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let img;
    try {
      img = await openFile(file);
    } catch {
      return;
    }
    remember();
    // A new photo starts clean: the defaults, the first colours, no squares, then a fresh shuffle.
    state.settings = { ...DEFAULTS, font: state.settings.font };
    state.palette = PALETTES[0].id;
    state.zones = [];
    state.textureOpacity = 0.45;
    shuffle();
    setPhoto(img);
  });

  // Your presets, in a drawer under the picker; only when presets.json lists some.
  let drawer = null;
  if (presets.length) {
    const pickerText = el('span');
    const pickerSign = el('span', { class: 'st-picker__sign', 'aria-hidden': 'true' });
    const grid = el('div', { class: 'st-samples', hidden: true });
    const picker = el('button', { type: 'button', class: 'st-field st-picker', 'aria-expanded': 'false' }, pickerText, pickerSign);
    const thumbs = presets.map((p) => {
      const img = el('img', { src: p.thumb, alt: '', loading: 'lazy', decoding: 'async' });
      const b = el('button', { type: 'button', class: 'st-sample', title: p.name }, img, el('span', { text: p.name }));
      b.addEventListener('click', () => usePreset(p));
      grid.append(b);
      return [p.id, b];
    });
    const paintPicker = () => {
      const p = presets.find((x) => x.id === state.preset);
      pickerText.textContent = p ? p.name : 'Show presets';
      pickerSign.textContent = grid.hidden ? '+' : '−';
      picker.setAttribute('aria-expanded', String(!grid.hidden));
      thumbs.forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === state.preset)));
    };
    picker.addEventListener('click', () => {
      grid.hidden = !grid.hidden;
      paintPicker();
    });
    refreshers.push(paintPicker);
    drawer = [label('Presets'), picker, grid];
  }

  return [label('Your photo'), upload, drawer, slider('imageOpacity', 'Photo presence', 0, 1, 0.05, 'How strongly the picture shows under the lines')];
}

function pixelateSection() {
  const back = el('button', { type: 'button', class: 'st-btn', text: 'Remove last' });
  const clear = el('button', { type: 'button', class: 'st-btn', text: 'Remove all' });
  back.addEventListener('click', () => {
    if (!state.zones.length) return;
    remember();
    state.zones = state.zones.slice(0, -1);
    schedule();
  });
  clear.addEventListener('click', () => {
    if (!state.zones.length) return;
    remember();
    state.zones = [];
    schedule();
  });
  return [
    hint('Tap the poster wherever you want a mosaic square.'),
    slider('pixelSize', 'Tile', 2, 60, 2, 'Edge of each colour tile, in pixels'),
    slider('pixelRadius', 'Square size', 20, 400, 10, 'Distance from your tap to the edge of the square'),
    toggle('pixelStroke', 'Outline'),
    el('div', { class: 'st-pair' }, back, clear),
    zoneCount,
  ];
}

function frameTextSection() {
  const corner = (key, name) => {
    const input = el('input', { type: 'text', class: 'st-field', placeholder: 'Leave empty to skip', value: state.settings[key], 'aria-label': name });
    let started = false;
    input.addEventListener('input', () => {
      if (!started) {
        remember();
        started = true;
      }
      state.settings[key] = input.value;
      schedule();
    });
    input.addEventListener('change', () => {
      started = false;
    });
    refreshers.push(() => {
      if (input.value !== state.settings[key]) input.value = state.settings[key];
    });
    return el('label', { class: 'st-corner' }, el('span', { class: 'st-label', text: name }), input);
  };
  const faces = choices(
    'font',
    FACES.map((f) => [f.id, f.name]),
    { cls: 'st-faces', attr: 'data-font' },
  );
  faces.addEventListener('click', loadFace);
  return [
    corner('cornerTL', 'Top left'),
    corner('cornerTR', 'Top right'),
    corner('cornerBL', 'Bottom left'),
    corner('cornerBR', 'Bottom right'),
    slider('frameTextSize', 'Note size', 6, 40, 1, 'Letter height of the four corner notes'),
    label('Typeface'),
    faces,
    hint('For the corner notes, and for the numbers in Classic'),
  ];
}

function paletteSection() {
  const row = el('div', { class: 'st-swatches', role: 'group' });
  const buttons = PALETTES.map((p) => {
    const svg = `<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="8" fill="none" stroke="${p.line}" stroke-width="1.2" opacity="0.6"/><circle cx="17" cy="17" r="2" fill="${p.line}" opacity="0.8"/></svg>`;
    const b = el('button', { type: 'button', class: 'st-swatch', title: p.name, 'aria-label': p.name, style: `background:${p.ground}` });
    b.innerHTML = svg;
    b.addEventListener('click', () => {
      if (state.palette === p.id) return;
      remember();
      state.palette = p.id;
      paint();
      schedule();
    });
    row.append(b);
    return [p.id, b];
  });
  const paint = () => buttons.forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === state.palette)));
  refreshers.push(paint);
  paint();
  return row;
}

function sizeSection() {
  const select = el('select', { class: 'st-field', 'aria-label': 'Canvas' });
  const original = el('option', { value: 'original' });
  select.append(original, ...ARTBOARDS.map((a) => el('option', { value: a.id, text: `${a.name} · ${a.w} × ${a.h}` })));
  const paint = () => {
    original.disabled = !photo;
    if (photo) {
      const { w, h } = photoShape();
      original.textContent = `Photo shape · ${w} × ${h}`;
    } else original.textContent = 'Photo shape';
    select.value = state.size;
  };
  select.addEventListener('change', () => {
    remember();
    state.size = select.value;
    paint();
    schedule();
  });
  refreshers.push(paint);
  paint();
  return select;
}

function textureSection() {
  const fileInput = el('input', { type: 'file', accept: 'image/*', class: 'st-file' });
  const text = el('span');
  const upload = el('label', { class: 'st-btn st-texture' }, text, fileInput);
  const reset = el('button', { type: 'button', class: 'st-btn', text: 'Back to built-in grain' });
  const paint = () => {
    text.textContent = ownTexture ? 'Change texture' : 'Use my own texture';
    reset.hidden = !ownTexture;
  };
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      texture = await openFile(file);
      ownTexture = true;
    } catch {
      return;
    }
    paint();
    schedule();
  });
  reset.addEventListener('click', () => {
    texture = grainTile();
    ownTexture = false;
    paint();
    schedule();
  });
  refreshers.push(paint);
  paint();
  return [slider('textureOpacity', 'Grain strength', 0, 1, 0.05, 'Screen-blended over everything; 0 gives a clean print', { root: 'state' }), upload, reset];
}

function download() {
  render();
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `FA1N_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.png`;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, 'image/png');
}

function exportSection() {
  const b = el('button', { type: 'button', class: 'st-btn st-btn--primary', text: 'Download PNG' });
  b.addEventListener('click', download);
  return [b, el('div', { class: 'st-ticket' }, meta)];
}

// ───────────── Panel: CLASSIC sections ─────────────

function crosshairSection() {
  return [
    toggle('crosshairEnabled', 'Sight'),
    whenOn('crosshairEnabled', () => [
      slider('crosshairFrameSize', 'Box size', 10, 100, 1, 'Side of the dashed box, as a share of the short edge'),
      slider('crosshairOffsetY', 'Height', -50, 50, 1, 'Shift the sight up or down; 0 keeps it centred'),
      slider('crosshairDash', 'Dash', 2, 30, 1, 'Length of each dash and the gap after it'),
      slider('crosshairStroke', 'Line', 0.3, 3, 0.1, "Weight of the sight's lines"),
      slider('crosshairStarSize', 'Star', 0, 200, 2, 'Width of the star in the middle; 0 removes it'),
      slider('crosshairStarPoints', 'Star arms', 2, 8, 1, 'Lines in the star; 2 makes a plus'),
    ]),
  ];
}

function chainSection() {
  return [
    toggle('chainEnabled', 'Rings'),
    whenOn('chainEnabled', () => [
      slider('chainCount', 'Ring count', 3, 15, 1, 'How many rings line up'),
      slider('chainAngle', 'Direction', 0, 180, 1, '0 stands them upright, 90 lays them sideways'),
      slider('chainBaseRadius', 'Middle ring', 30, 400, 5, 'Radius of the ring in the middle'),
      slider('chainRatio', 'Falloff', 0.5, 1.2, 0.01, 'Each ring outward is this share of the one before'),
      slider('chainOffsetX', 'Across', -50, 50, 1, 'Slide the rings sideways; 0 keeps them centred'),
      slider('chainOffsetY', 'Up and down', -50, 50, 1, 'Slide the rings up or down; 0 keeps them centred'),
      toggle('chainIntersections', 'Crossing dots'),
      whenOn('chainIntersections', () => slider('chainIntersectionSize', 'Dot size', 2, 15, 0.5, 'Size of the dots where neighbouring rings meet')),
    ]),
  ];
}

function detectionSection() {
  return [
    choices('mode', [
      ['combined', 'Mixed'],
      ['contrast', 'Texture'],
      ['bright', 'Light'],
      ['dark', 'Shade'],
    ]),
    slider('blockSize', 'Grid', 8, 64, 4, 'Cell size of the reading; smaller cells see finer detail'),
    slider('threshold', 'Cutoff', 0, 80, 1, 'Cells weaker than this are skipped'),
    slider('maxCircles', 'Most marks', 5, 300, 5, 'Upper limit on the number of marks'),
    slider('minDistance', 'Gap', 10, 100, 5, 'Space kept between two marks'),
  ];
}

function shapesSection() {
  return [
    choices('shape', [
      ['circle', 'Ring'],
      ['square', 'Box'],
    ]),
    slider('minRadius', 'Small', 2, 30, 1, 'Mark size on quiet areas'),
    slider('maxRadius', 'Large', 10, 120, 2, 'Mark size on busy areas'),
    slider('circleStroke', 'Line', 0.3, 3, 0.1, 'Outline weight'),
    slider('sizeSeed', 'Variation', 1, 999, 1, 'Change it for another mix of sizes'),
    slider('labelSize', 'Number size', 4, 30, 1, 'Height of the coordinates beside each mark'),
    slider('overlayOpacity', 'Ink', 0, 1, 0.05, 'One fader for every line, mark and number'),
  ];
}

function connectionsSection() {
  return [
    slider('connectionDist', 'Reach', 0, 400, 10, 'Marks closer than this get joined; 0 draws none'),
    slider('lineWeight', 'Weight', 0.2, 2, 0.1, 'Thickness of the joining lines'),
  ];
}

// ───────────── Panel: FA1N sections ─────────────

function fSignalSection() {
  return [
    choices('fMode', [
      ['combined', 'Combined'],
      ['contrast', 'Contrast'],
      ['bright', 'Bright'],
      ['dark', 'Dark'],
    ]),
    slider('fCell', 'Cell', 6, 40, 1, 'Size of each reading cell; smaller cells follow contours more closely'),
    slider('fCutoff', 'Cutoff', 0, 80, 1, 'Cells weaker than this share of the strongest are ignored'),
    slider('fMax', 'Node limit', 5, 400, 5, 'The most nodes the reading may place'),
    slider('fGap', 'Spacing', 6, 80, 1, 'Smallest distance between two nodes'),
  ];
}

function fNodesSection() {
  return [
    choices('fShape', [
      ['circle', 'Circle'],
      ['square', 'Square'],
    ]),
    slider('fMinSize', 'Smallest', 1, 20, 0.5, 'Shape size on the weakest nodes'),
    slider('fMaxSize', 'Largest', 4, 60, 1, 'Shape size on the strongest nodes'),
    slider('fScale', 'Scale', 0.3, 3, 0.05, 'Grows or shrinks every shape together'),
    slider('fLine', 'Hairline', 0.3, 1.5, 0.05, 'Stroke width of the shapes'),
    toggle('fCoords', 'Coordinates'),
    whenOn('fCoords', () => [
      slider('fCoordSize', 'Coordinate size', 6, 14, 0.5, 'Height of the figures beside each node'),
      slider('fCoordCount', 'Labelled nodes', 0, 400, 5, 'How many nodes show their position, strongest first'),
    ]),
    slider('fInk', 'Ink', 0, 1, 0.05, 'Fades every FA1N line, shape and figure together'),
  ];
}

function fMeshSection() {
  return [
    slider('fReach', 'Reach', 0, 300, 5, 'Nodes closer than this may be joined; 0 leaves them floating'),
    slider('fNeighbours', 'Neighbours', 0, 10, 1, 'Links per node, nearest first; raise it for a dense sculpture'),
    slider('fMeshLine', 'Mesh line', 0.3, 1.2, 0.05, 'Stroke width of the links'),
  ];
}

function fSpineSection() {
  return [
    toggle('fSpine', 'Spine'),
    whenOn('fSpine', () => [
      slider('fSpineCount', 'Rings', 2, 15, 1, 'How many rings step along the axis'),
      slider('fSpineAngle', 'Axis', 0, 180, 1, '0 upright, 45 diagonal, 90 level'),
      slider('fSpineSize', 'First ring', 20, 450, 5, 'Radius of the ring the run starts from'),
      slider('fSpineCurve', 'Progression', 0.6, 1.3, 0.01, 'Each ring is this many times the last; under 1 they shrink'),
      slider('fSpineOverlap', 'Overlap', 0.35, 0.95, 0.01, 'How far apart neighbouring rings sit; lower overlaps more'),
      slider('fSpineX', 'Across', -50, 50, 1, 'Slide the spine sideways; 0 keeps it centred'),
      slider('fSpineY', 'Up and down', -50, 50, 1, 'Slide the spine up or down; 0 keeps it centred'),
      toggle('fCross', 'Crossings'),
      whenOn('fCross', () => [
        slider('fCrossSize', 'Crossing dot', 1.5, 6, 0.5, 'Size of the dot where two rings meet'),
        choices('fReadout', [
          ['p', 'P01 [x,y]'],
          ['slash', '01 / x·y'],
        ]),
      ]),
    ]),
  ];
}

function fDialSection() {
  return [
    toggle('fDial', 'Dial'),
    whenOn('fDial', () => [
      slider('fDialSize', 'Dial size', 5, 70, 1, 'Radius as a share of the short edge. Or drag the dial’s edge on the poster'),
      slider('fDialX', 'Across', -50, 50, 1, 'Slide the dial sideways. Or drag its middle on the poster'),
      slider('fDialY', 'Up and down', -50, 50, 1, 'Slide the dial up or down. Or drag its middle on the poster'),
      slider('fDialTurn', 'Turn', 0, 360, 1, 'Turns the scale and the lit arc'),
      slider('fDialSweep', 'Lit arc', 0, 360, 1, 'Length of the bright arc on the ring; 0 hides it'),
    ]),
  ];
}

function fGuideSection() {
  return [
    toggle('fGuide', 'Guide'),
    whenOn('fGuide', () => [
      slider('fGuideSize', 'Box size', 10, 100, 1, 'Side of the dashed box, as a share of the short edge'),
      slider('fGuideShift', 'Height', -45, 45, 1, 'Move the centre up or down; 0 keeps it in the middle'),
      slider('fGuideDash', 'Dash', 2, 20, 1, 'Length of each dash'),
    ]),
  ];
}

// CALLIGRAPHY

// Controls that only matter while a choice has one value
function cLookSection() {
  return [
    hint('A finished calligraphy piece, set behind the person and centred on the head. The person is cut out and stays in front. Shuffle the look switches to the other design.'),
    waitNote,
    designControls(),
    slider('cOpacity', 'Strength', 0, 1, 0.05, 'How strongly the calligraphy shows'),
    slider('cDesignSize', 'Size', 0.2, 2, 0.05, 'Measured from the height of the poster'),
    slider('cDesignX', 'Across', -60, 60, 1, 'Moves it left or right of where it sits'),
    slider('cDesignY', 'Up and down', -60, 60, 1, 'Moves it up or down'),
    slider('cDesignTurn', 'Turn', -180, 180, 1),
    whenBack(() => [slider('cBack', 'Background script', 0, 1, 0.05, 'The faint calligraphy across the whole poster, behind the person')]),
    slider('cDesignDim', 'Darken', 0, 1, 0.05, 'Darkens the photo behind the design so it reads'),
    label('Colour'),
    choices('cDesignInk', [
      ['own', 'As made'],
      ['ink', 'Palette'],
    ]),
  ];
}

function cCutSection() {
  return [
    cutNote,
    toggle('cShowCut', 'Show the cut'),
    hint('Two AI models work in your own browser; the photo never leaves it. One finds the people, the other cuts them out at full detail; with no one in the photo it takes the main subject. The first time, they download once (about 110 MB). A PNG with a transparent background is used as it is.'),
    slider('cSense', 'Sensitivity', 0, 100, 1, 'Raise it if parts of the subject are missing; lower it if background gets in'),
    slider('cGrow', 'Grow', -20, 40, 1, 'Grows or trims the edge of the cut'),
    slider('cFeather', 'Soft edge', 0, 12, 0.5, 'Softens the outline of the cut'),
    slider('cLift', 'Lift', 0, 1, 0.05, 'A soft shadow that lifts the subject off what is behind it'),
  ];
}

// Controls for a design's background calligraphy, shown only while the design has one
function whenBack(build) {
  const box = el('div', { class: 'st-group' }, build());
  const paint = () => {
    box.hidden = !designOf(state.settings.cDesign)?.back;
  };
  refreshers.push(paint);
  paint();
  return box;
}

// The designs to choose from, from designs.json
function designControls() {
  const grid = el('div', { class: 'st-samples' });
  let listed = '';
  const paint = () => {
    const all = designs;
    const ids = all.map((d) => d.id).join('|');
    if (ids !== listed) {
      listed = ids;
      grid.replaceChildren(
        ...all.map((d) => {
          const b = el('button', { type: 'button', class: 'st-sample', title: d.name, 'data-id': d.id }, el('img', { src: d.thumb, alt: '', loading: 'lazy', decoding: 'async' }), el('span', { text: d.name }));
          b.addEventListener('click', () => {
            if (state.settings.cDesign === d.id) return;
            remember();
            state.settings.cDesign = d.id;
            refreshPanel();
            schedule();
          });
          return b;
        }),
      );
    }
    grid.hidden = !all.length;
    const current = all.some((d) => d.id === state.settings.cDesign) ? state.settings.cDesign : all[0]?.id;
    for (const b of grid.children) b.setAttribute('aria-pressed', String(b.dataset.id === current));
  };
  refreshers.push(paint);
  paint();
  return [label('Design'), grid];
}

// ───────────── Panel ─────────────

function buildPanel() {
  const shuffleBtn = el('button', { type: 'button', class: 'st-btn st-dice', text: 'Shuffle the look' });
  shuffleBtn.addEventListener('click', () => {
    remember();
    shuffle();
    refreshPanel();
    schedule();
  });
  let shufflePhoto = null;
  if (presets.length > 1) {
    shufflePhoto = el('button', { type: 'button', class: 'st-btn st-dice', text: 'Shuffle the look + photo' });
    shufflePhoto.addEventListener('click', () => {
      remember();
      shuffle();
      usePreset(pick(presets.filter((p) => p.id !== state.preset)));
    });
  }

  return el(
    'aside',
    { class: 'st-panel', 'aria-label': 'Controls' },
    el('div', { class: 'st-head' }, el('span', { class: 'st-version', text: 'Studio' })),
    shuffleBtn,
    shufflePhoto,
    hint(shufflePhoto ? 'Fresh values for the style in use. Classic keeps its rings in place; + photo also swaps in another preset.' : 'Fresh values for the style in use. Classic keeps its rings in place.'),
    section('style', 'Style', styleSection),
    section('image', 'Photo', imageSection),
    section('pixelate', 'Mosaic', pixelateSection),
    section('frameText', 'Corner Notes', frameTextSection),
    // CLASSIC
    section('crosshair', 'Sight', crosshairSection, { only: 'classic' }),
    section('chain', 'Rings', chainSection, { only: 'classic' }),
    section('detection', 'Reading', detectionSection, { only: 'classic' }),
    section('shapes', 'Marks', shapesSection, { only: 'classic' }),
    section('connections', 'Lines', connectionsSection, { only: 'classic' }),
    // FA1N
    section('fSignal', 'Signal', fSignalSection, { only: 'fa1n' }),
    section('fNodes', 'Nodes', fNodesSection, { only: 'fa1n' }),
    section('fMesh', 'Mesh', fMeshSection, { only: 'fa1n' }),
    section('fSpine', 'Spine', fSpineSection, { only: 'fa1n' }),
    section('fDial', 'Dial', fDialSection, { only: 'fa1n' }),
    section('fGuide', 'Guide', fGuideSection, { only: 'fa1n' }),
    // CALLIGRAPHY
    section('cLook', 'Look', cLookSection, { only: 'calligraphy' }),
    section('cCut', 'Cut-out', cCutSection, { only: 'calligraphy' }),
    // Shared
    section('palette', 'Colours', paletteSection),
    section('size', 'Canvas', sizeSection),
    section('texture', 'Grain', textureSection),
    section('export', 'Save', exportSection),
  );
}

// ───────────── Stage ─────────────

const stage = el('main', { class: 'st-stage' });

// The print fits the stage's free space at the poster's own shape.
function fit() {
  const cs = getComputedStyle(stage);
  const availW = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const availH = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (availW <= 0 || availH <= 0) return;
  const k = Math.min(availW / canvas.width, availH / canvas.height);
  canvas.style.width = `${Math.floor(canvas.width * k)}px`;
  canvas.style.height = `${Math.floor(canvas.height * k)}px`;
}

// The FA1N dial can be handled on the poster: drag its middle to move it, drag its edge (or scroll
// over it) to resize it. A tap without movement still drops a mosaic square.
const posterPoint = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height, scale: canvas.width / r.width };
};
const dialLive = () => state.style === 'fa1n' && state.settings.fDial;
function dialHit(p) {
  if (!dialLive()) return null;
  const d = dialOf(canvas.width, canvas.height, state.settings);
  const dist = Math.hypot(p.x - d.x, p.y - d.y);
  const band = Math.max(14 * p.scale, d.r * 0.08);
  if (Math.abs(dist - d.r) <= band) return { part: 'edge', d };
  if (dist < d.r) return { part: 'middle', d };
  return null;
}
let drag = null;
let dragged = false;
canvas.addEventListener('pointerdown', (e) => {
  const p = posterPoint(e);
  const hit = dialHit(p);
  dragged = false;
  if (!hit) return;
  drag = { hit, from: p, x: state.settings.fDialX, y: state.settings.fDialY, size: state.settings.fDialSize, id: e.pointerId, saved: false };
});
canvas.addEventListener('pointermove', (e) => {
  const p = posterPoint(e);
  if (!drag) {
    const hit = dialHit(p);
    canvas.style.cursor = hit ? (hit.part === 'edge' ? 'nwse-resize' : 'move') : '';
    return;
  }
  if (!dragged && Math.hypot(p.x - drag.from.x, p.y - drag.from.y) < 4 * p.scale) return;
  if (!dragged) {
    dragged = true;
    canvas.setPointerCapture(drag.id);
  }
  if (!drag.saved) {
    remember();
    drag.saved = true;
  }
  const s = state.settings;
  const w = canvas.width;
  const h = canvas.height;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  if (drag.hit.part === 'middle') {
    s.fDialX = Math.round(clamp(drag.x + ((p.x - drag.from.x) / w) * 100, -50, 50));
    s.fDialY = Math.round(clamp(drag.y + ((p.y - drag.from.y) / h) * 100, -50, 50));
  } else {
    const d = drag.hit.d;
    s.fDialSize = Math.round(clamp((Math.hypot(p.x - d.x, p.y - d.y) / Math.min(w, h)) * 100, 5, 70));
  }
  refreshPanel();
  schedule();
});
const endDrag = () => {
  drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
// On a phone, a finger that lands on the dial handles the dial instead of scrolling the page
canvas.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1 && dialHit(posterPoint(e.touches[0]))) e.preventDefault();
}, { passive: false });
canvas.addEventListener('wheel', (e) => {
  const p = posterPoint(e);
  if (!dialHit(p)) return;
  e.preventDefault();
  remember();
  const s = state.settings;
  s.fDialSize = Math.min(70, Math.max(5, s.fDialSize + (e.deltaY < 0 ? 1 : -1)));
  refreshPanel();
  schedule();
}, { passive: false });

canvas.addEventListener('click', (e) => {
  if (dragged) {
    dragged = false;
    return;
  }
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * canvas.width;
  const y = ((e.clientY - r.top) / r.height) * canvas.height;
  remember();
  state.zones = [...state.zones, { x, y }];
  schedule();
});

// ⌘Z / Ctrl+Z steps back through every change; typing in a text field keeps its own undo.
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type === 'text') || a.isContentEditable)) return;
  if (document.querySelector('.fx-scrim, .fx-viewer')) return;
  e.preventDefault();
  undo();
});

// ───────────── Start ─────────────

// The editor mounts at once (the platform adds its buttons as soon as it loads); presets arrive after.
let panel = null;
function mount() {
  const root = document.getElementById('root');
  const save = el('button', { type: 'button', class: 'st-download', text: 'Download PNG' });
  save.addEventListener('click', download);
  stage.append(el('div', { class: 'st-bar' }, save), print);
  panel = buildPanel();
  root.replaceChildren(el('div', { class: 'st-app' }, panel, stage));
  new ResizeObserver(fit).observe(stage);
}

cache.field = fieldCanvas(1200, 1600);
texture = grainTile();
mount();
refreshPanel();
render();
loadFace();
document.fonts?.ready.then(schedule);

readDesigns().then((list) => {
  designs = list;
  refreshPanel();
  schedule();
});

readPresets().then(async (list) => {
  if (!list.length) return;
  presets = list;
  refreshers.length = 0;
  const next = buildPanel();
  panel.replaceWith(next);
  panel = next;
  refreshPanel();
  try {
    const img = shrink(await loadImage(presets[0].src));
    if (photo) return; // they chose their own first
    photo = img;
    state.preset = presets[0].id;
    state.size = 'original';
    refreshPanel();
    schedule();
  } catch {
    /* keep the placeholder */
  }
});

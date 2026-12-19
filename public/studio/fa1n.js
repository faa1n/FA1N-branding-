// FA1N Studio: the FA1N style, written clean-room on the clean-engine branch.
// Five layers, bottom to top:
//   1. Guide    – dashed centre axes, a dashed framing square, a precision reticle and its coordinate.
//   2. Mesh     – a clean, nearly non-crossing triangulation between nodes on the subject.
//   3. Rings    – a spine of overlapping rings, largest in the middle and tapering both ways; each centre
//                 is marked, and every crossing of two neighbouring rings gets a bold dot and a readout.
//   4. Nodes    – hairline circles or squares of related sizes, a solid centre dot each.
//   5. Figures  – small monospace coordinates beside each node, no leader lines.
// Three stroke weights carry the hierarchy: faint guide, mid shapes and rings, bright mesh and dots.
// Weights are set so lines stay continuous when the poster is shown scaled down, not only at full size.
// The sampler (readSignal, findNodes) and the graph (meshOf) are cached by app.js; drawFa1n only draws.

import { MONO } from './shared.js';

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash = (i) => {
  const v = Math.sin((i + 1) * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// A value near the top of an array, so one hot pixel does not flatten the rest.
function upper(arr, q = 0.98) {
  const sorted = Float32Array.from(arr).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] || 1;
}

// ───────────── 1. Feature sampler ─────────────

// Reads the photo once into a grid of square cells. The luminance is softened by a 3×3 box first, so lone
// specks (film grain, stars, dust) cannot pass for edges. Per cell: mean and peak luminance, the spread of
// tones, the edge energy and the strongest edge pixel. For each mode it also keeps the single pixel where
// that mode peaks, so a node lands on the real contour inside its cell, not on the cell's centre.
export function readSignal(cover, cell) {
  const w = cover.width;
  const h = cover.height;
  const cols = Math.max(1, Math.ceil(w / cell));
  const rows = Math.max(1, Math.ceil(h / cell));
  const n = cols * rows;
  const sum = new Float32Array(n);
  const sq = new Float32Array(n);
  const peak = new Float32Array(n);
  const edge = new Float32Array(n);
  const edgeMax = new Float32Array(n);
  const count = new Float32Array(n);
  const best = {
    combined: { v: new Float32Array(n).fill(-1), at: new Int32Array(n) },
    contrast: { v: new Float32Array(n).fill(-1), at: new Int32Array(n) },
    bright: { v: new Float32Array(n).fill(-1), at: new Int32Array(n) },
    dark: { v: new Float32Array(n).fill(-1), at: new Int32Array(n) },
  };
  const { data } = cover.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);

  const L = new Float32Array(w * h);
  for (let p = 0, i = 0; p < L.length; p += 1, i += 4) {
    L[p] = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  }
  // 3×3 box blur, separable: across into T, then down back into L
  const T = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const o = y * w;
    for (let x = 0; x < w; x += 1) {
      T[o + x] = (L[o + Math.max(0, x - 1)] + L[o + x] + L[o + Math.min(w - 1, x + 1)]) / 3;
    }
  }
  for (let y = 0; y < h; y += 1) {
    const up = Math.max(0, y - 1) * w;
    const dn = Math.min(h - 1, y + 1) * w;
    const o = y * w;
    for (let x = 0; x < w; x += 1) L[o + x] = (T[up + x] + T[o + x] + T[dn + x]) / 3;
  }

  const keep = (slot, c, v, p) => {
    if (v > slot.v[c]) {
      slot.v[c] = v;
      slot.at[c] = p;
    }
  };
  for (let y = 0; y < h; y += 1) {
    const row = Math.floor(y / cell) * cols;
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      const v = L[p];
      const c = row + Math.floor(x / cell);
      sum[c] += v;
      sq[c] += v * v;
      if (v > peak[c]) peak[c] = v;
      const dx = (x + 1 < w ? L[p + 1] : v) - (x > 0 ? L[p - 1] : v);
      const dy = (y + 1 < h ? L[p + w] : v) - (y > 0 ? L[p - w] : v);
      const ed = (Math.abs(dx) + Math.abs(dy)) / 2;
      edge[c] += ed;
      if (ed > edgeMax[c]) edgeMax[c] = ed;
      count[c] += 1;
      keep(best.combined, c, ed * (0.25 + 0.75 * v), p);
      keep(best.contrast, c, ed, p);
      keep(best.bright, c, v + 0.5 * ed, p);
      keep(best.dark, c, ed * (1 - v), p);
    }
  }

  const lum = new Float32Array(n);
  const spread = new Float32Array(n);
  for (let c = 0; c < n; c += 1) {
    const k = count[c] || 1;
    lum[c] = sum[c] / k;
    spread[c] = Math.sqrt(Math.max(0, sq[c] / k - lum[c] * lum[c]));
    edge[c] /= k;
  }
  const at = (cx, cy) => lum[Math.min(rows - 1, Math.max(0, cy)) * cols + Math.min(cols - 1, Math.max(0, cx))];
  const slope = new Float32Array(n);
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const gx = at(cx + 1, cy - 1) + 2 * at(cx + 1, cy) + at(cx + 1, cy + 1) - at(cx - 1, cy - 1) - 2 * at(cx - 1, cy) - at(cx - 1, cy + 1);
      const gy = at(cx - 1, cy + 1) + 2 * at(cx, cy + 1) + at(cx + 1, cy + 1) - at(cx - 1, cy - 1) - 2 * at(cx, cy - 1) - at(cx + 1, cy - 1);
      slope[cy * cols + cx] = Math.hypot(gx, gy) / 8;
    }
  }

  // Structure gate, in absolute luminance units: a cell must hold a real edge or a real spread of tones
  // before any mode may use it. Flat backgrounds, dark ones included, stay at zero.
  const gate = new Float32Array(n);
  for (let c = 0; c < n; c += 1) {
    gate[c] = Math.max(smooth(0.016, 0.045, spread[c]), smooth(0.04, 0.11, edgeMax[c]));
  }

  // Contrast energy: fine edges weigh most, so nodes follow contours and folds rather than soft gradients.
  const eTop = upper(edge);
  const sTop = upper(spread);
  const gTop = upper(slope);
  const contrast = new Float32Array(n);
  for (let c = 0; c < n; c += 1) {
    contrast[c] = gate[c] * (0.55 * clamp01(edge[c] / eTop) + 0.25 * clamp01(spread[c] / sTop) + 0.2 * clamp01(slope[c] / gTop));
  }
  return { w, h, cell, cols, rows, lum, peak, contrast, gate, best };
}

// One energy per cell for the chosen mode, before scaling.
function energyOf(sig, mode) {
  const { lum, peak, contrast, gate } = sig;
  const n = lum.length;
  const out = new Float32Array(n);
  for (let c = 0; c < n; c += 1) {
    const light = 0.6 * lum[c] + 0.4 * peak[c];
    const con = contrast[c];
    let v;
    if (mode === 'contrast') v = con;
    else if (mode === 'bright') v = light * light * (0.25 + 0.75 * con) * gate[c];
    // Dark: shadow edges that sit against some light (folds, rims, the outline), never flat black
    else if (mode === 'dark') v = (1 - lum[c]) * con * smooth(0.12, 0.45, peak[c]);
    // Combined: edges that catch light. Glowing contours score high, flat darkness scores zero.
    else v = con * (0.25 + 0.75 * light) + 0.35 * light * light * con;
    out[c] = v;
  }
  return out;
}

// The subject, as a weight per reading cell: near 1 on the subject and a little around it (so highlights
// on the silhouette's rim count), 0.06 elsewhere. `cut` is the Studio's cut-out ({ sw, sh, alpha }).
// A cut that finds almost nothing, or almost everything, is ignored.
const weightCache = new WeakMap();
function subjectWeights(sig, cut) {
  if (!cut || !cut.alpha || !cut.sw || !cut.sh) return null;
  let byGrid = weightCache.get(cut);
  if (!byGrid) {
    byGrid = new Map();
    weightCache.set(cut, byGrid);
  }
  const key = `${sig.w}x${sig.h}/${sig.cell}`;
  if (byGrid.has(key)) return byGrid.get(key);
  const { sw, sh, alpha } = cut;
  let share = 0;
  for (let i = 0; i < alpha.length; i += 1) share += alpha[i];
  share /= alpha.length;
  let out = null;
  if (share > 0.02 && share < 0.85) {
    // Grow the cut by a max filter, about 2.5 % of its short side, across then down
    const r = Math.max(1, Math.round(0.025 * Math.min(sw, sh)));
    const across = new Float32Array(sw * sh);
    const grown = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y += 1) {
      for (let x = 0; x < sw; x += 1) {
        let m = 0;
        for (let i = Math.max(0, x - r); i <= Math.min(sw - 1, x + r); i += 1) m = Math.max(m, alpha[y * sw + i]);
        across[y * sw + x] = m;
      }
    }
    for (let y = 0; y < sh; y += 1) {
      for (let x = 0; x < sw; x += 1) {
        let m = 0;
        for (let j = Math.max(0, y - r); j <= Math.min(sh - 1, y + r); j += 1) m = Math.max(m, across[j * sw + x]);
        grown[y * sw + x] = m;
      }
    }
    out = new Float32Array(sig.cols * sig.rows);
    for (let cy = 0; cy < sig.rows; cy += 1) {
      for (let cx = 0; cx < sig.cols; cx += 1) {
        const mx = Math.min(sw - 1, Math.floor((((cx + 0.5) * sig.cell) / sig.w) * sw));
        const my = Math.min(sh - 1, Math.floor((((cy + 0.5) * sig.cell) / sig.h) * sh));
        out[cy * sig.cols + cx] = 0.06 + 0.94 * smooth(0.15, 0.6, grown[my * sw + mx]);
      }
    }
  }
  byGrid.set(key, out);
  return out;
}

// Local maxima first, strongest first, then the rest of the strong cells, each kept only if no chosen node
// sits closer than `gap`. With a generous gap this spreads nodes evenly over the whole subject instead of
// piling them into its brightest corner. Each node sits on its cell's peak pixel for the mode.
//   o: { mode, cutoff (0–100), max, gap (px), subject (cut-out, optional) }
export function findNodes(sig, o) {
  const { cols, rows, w, h } = sig;
  const mode = sig.best[o.mode] ? o.mode : 'combined';
  const e = energyOf(sig, mode);
  const weight = subjectWeights(sig, o.subject);
  if (weight) for (let c = 0; c < e.length; c += 1) e[c] *= weight[c];
  const top = upper(e, 0.995);
  for (let c = 0; c < e.length; c += 1) e[c] = clamp01(e[c] / top);
  const spot = sig.best[mode].at;
  // Never below a small absolute floor, so a cutoff of 0 still leaves empty areas empty
  const floor = Math.max(0.05, clamp01((o.cutoff || 0) / 100));
  const max = Math.max(0, Math.round(o.max || 0));
  const gap = Math.max(1, o.gap || 1);

  const peaks = [];
  const rest = [];
  for (let cy = 1; cy < rows - 1; cy += 1) {
    for (let cx = 1; cx < cols - 1; cx += 1) {
      const c = cy * cols + cx;
      const v = e[c];
      if (v <= floor || sig.gate[c] < 0.25) continue;
      let isPeak = true;
      for (let dy = -1; dy <= 1 && isPeak; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const u = e[c + dy * cols + dx];
          if (u > v || (u === v && dy * cols + dx < 0)) {
            isPeak = false;
            break;
          }
        }
      }
      (isPeak ? peaks : rest).push(c);
    }
  }
  const byEnergy = (a, b) => e[b] - e[a];
  peaks.sort(byEnergy);
  rest.sort(byEnergy);

  const bw = Math.ceil(w / gap) + 1;
  const buckets = new Map();
  const nodes = [];
  const free = (x, y) => {
    const bx = Math.floor(x / gap);
    const by = Math.floor(y / gap);
    for (let j = by - 1; j <= by + 1; j += 1) {
      for (let i = bx - 1; i <= bx + 1; i += 1) {
        const list = buckets.get(j * bw + i);
        if (!list) continue;
        for (const q of list) if ((q.x - x) ** 2 + (q.y - y) ** 2 < gap * gap) return false;
      }
    }
    return true;
  };
  const place = (c) => {
    const p = spot[c];
    const x = (p % w) + 0.5;
    const y = Math.floor(p / w) + 0.5;
    if (x < 2 || y < 2 || x > w - 2 || y > h - 2 || !free(x, y)) return;
    const node = { x, y, e: e[c] };
    nodes.push(node);
    const key = Math.floor(y / gap) * bw + Math.floor(x / gap);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(node);
  };
  for (const c of peaks) {
    if (nodes.length >= max) break;
    place(c);
  }
  for (const c of rest) {
    if (nodes.length >= max) break;
    place(c);
  }

  const best = nodes.reduce((m, q) => Math.max(m, q.e), 0) || 1;
  nodes.forEach((q, i) => {
    q.e /= best;
    q.i = i;
  });
  return nodes;
}

// ───────────── 2. Mesh ─────────────

// Do segments ab and cd cross? Shared endpoints do not count.
function cross(a, b, c, d) {
  if (a === c || a === d || b === c || b === d) return false;
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(a, b, c);
  const d2 = o(a, b, d);
  const d3 = o(c, d, a);
  const d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

// A clean triangulation: candidate links (each node's nearest few within `reach`) are taken shortest first,
// and one is kept only if it crosses no link already kept. Each node aims for `neighbours` links; a node
// in a sparse spot may take a few more, which gives the mesh its hubs. 0 neighbours or 0 reach: no mesh.
//   returns [{ a, b, d }]
export function meshOf(nodes, reach, neighbours) {
  const links = [];
  const want = Math.round(neighbours || 0);
  if (!reach || reach <= 0 || want <= 0 || nodes.length < 2) return links;
  const per = Math.min(14, want * 2 + 4);
  const grid = new Map();
  const cellOf = (p) => `${Math.floor(p.x / reach)},${Math.floor(p.y / reach)}`;
  for (const p of nodes) {
    const key = cellOf(p);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  }
  const seen = new Set();
  const candidates = [];
  for (const p of nodes) {
    const bx = Math.floor(p.x / reach);
    const by = Math.floor(p.y / reach);
    const near = [];
    for (let j = by - 1; j <= by + 1; j += 1) {
      for (let i = bx - 1; i <= bx + 1; i += 1) {
        for (const q of grid.get(`${i},${j}`) || []) {
          if (q === p) continue;
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d <= reach) near.push({ q, d });
        }
      }
    }
    near.sort((u, v) => u.d - v.d);
    for (let n = 0; n < Math.min(per, near.length); n += 1) {
      const { q, d } = near[n];
      const key = p.i < q.i ? `${p.i}-${q.i}` : `${q.i}-${p.i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ a: p, b: q, d });
    }
  }
  candidates.sort((u, v) => u.d - v.d);
  const degree = new Map();
  const deg = (p) => degree.get(p) || 0;
  const cap = want * 2 + 2;
  for (const l of candidates) {
    const da = deg(l.a);
    const db = deg(l.b);
    if (Math.min(da, db) >= want || Math.max(da, db) >= cap) continue;
    let blocked = false;
    for (const m of links) {
      if (cross(l.a, l.b, m.a, m.b)) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    links.push(l);
    degree.set(l.a, da + 1);
    degree.set(l.b, db + 1);
  }
  return links;
}

// ───────────── 3. Ring spine ─────────────

// Ring centres and radii along the axis (0° upright, 90° level). The middle ring is the largest; each step
// away from it multiplies the radius by `curve`, the same on both sides, so the spine tapers both ways.
// Neighbouring centres sit `overlap` × (sum of radii) apart. The run is centred on its anchor.
export function ringsOf(w, h, s, k) {
  const count = Math.max(1, Math.round(s.fSpineCount));
  const a = (s.fSpineAngle * Math.PI) / 180;
  const ux = Math.sin(a);
  const uy = Math.cos(a);
  const mid = (count - 1) / 2;
  const radii = [];
  for (let i = 0; i < count; i += 1) radii.push(s.fSpineSize * k * s.fSpineCurve ** Math.abs(i - mid));
  const along = [0];
  for (let i = 1; i < count; i += 1) along.push(along[i - 1] + s.fSpineOverlap * (radii[i - 1] + radii[i]));
  const lo = Math.min(...along.map((t, i) => t - radii[i]));
  const hi = Math.max(...along.map((t, i) => t + radii[i]));
  const centre = (lo + hi) / 2;
  const ax = w / 2 + (s.fSpineX / 100) * w;
  const ay = h / 2 + (s.fSpineY / 100) * h;
  return radii.map((r, i) => ({ x: ax + (along[i] - centre) * ux, y: ay + (along[i] - centre) * uy, r, i }));
}

// Where two circles cross: none, or two points (a tangent counts as one).
export function crossings(p, q) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-9 || d > p.r + q.r || d < Math.abs(p.r - q.r)) return [];
  const a = (p.r * p.r - q.r * q.r + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, p.r * p.r - a * a));
  const mx = p.x + (a * dx) / d;
  const my = p.y + (a * dy) / d;
  const ox = (-dy * hh) / d;
  const oy = (dx * hh) / d;
  if (hh < 1e-6) return [{ x: mx, y: my }];
  return [
    { x: mx + ox, y: my + oy },
    { x: mx - ox, y: my - oy },
  ];
}

// The FA1N style draws no dial. app.js still asks where one is, to drag it on the poster;
// a point far off the canvas with no radius means nothing on the poster ever answers.
export function dialOf() {
  return { x: -1e9, y: -1e9, r: 0 };
}

// ───────────── Drawing ─────────────

const fix = (v) => Math.round(v);
const pad2 = (n) => String(n).padStart(2, '0');
const xy = (p) => `${fix(p.x)},${fix(p.y)}`;

function inkOf(pal) {
  // Light grounds (Ink on Paper) keep plain blending: a screen blend would wash dark lines out
  const glow = pal.id !== 'black-light';
  if (pal.id === 'white-dark') return { soft: '245,245,242', hot: '255,255,255', glow };
  const hex = (pal.line || '#ffffff').replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
  return { soft: rgb, hot: rgb, glow };
}

// Stroke widths. Sliders keep their meaning; at the defaults a shape or ring line is about 1 px and a mesh
// line about 0.95 px at a 1200 px short edge, never under 0.75 px, so neither breaks up when scaled down.
const lineOf = (v, k) => Math.max(0.75, v * 1.65 * k);
const meshLineOf = (v, k) => Math.max(0.7, v * 1.7 * k);

// Where lines cross their light adds up: on dark grounds they are laid with a screen blend.
function lineBlend(g, ink) {
  if (ink.glow) g.globalCompositeOperation = 'screen';
}

// Light lines vanish over the bright parts of a photo (a lit wall, sky, a white jacket). Under them goes a
// faint, slightly wider dark trace, drawn once for the whole layer: on dark photos it disappears into the
// ground; on bright ones it keeps every line readable, like ink with a soft edge.
function underlay(g, ink, width, trace) {
  if (!ink.glow) return;
  g.save();
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(0,0,0,0.26)';
  g.lineWidth = width;
  g.beginPath();
  trace();
  g.stroke();
  g.restore();
}

// Figures and dots get a soft dark shadow for the same reason
function softShadow(g, ink, k) {
  if (!ink.glow) return;
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = 2.5 * k;
}

// Label boxes already on the poster, so figures never sit on top of each other
function makeRoom(w, h) {
  const boxes = [];
  return (x0, y0, x1, y1) => {
    if (x0 < 4 || y0 < 4 || x1 > w - 4 || y1 > h - 4) return false;
    for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
    boxes.push([x0, y0, x1, y1]);
    return true;
  };
}

// A label beside a mark: right of it at the mark's height if it fits, else left, else above or below.
function labelBeside(g, text, x, y, off, size, room) {
  const tw = g.measureText(text).width;
  const half = size * 0.55;
  const spots = [
    [x + off, y],
    [x - off - tw, y],
    [x - tw / 2, y - off - half],
    [x - tw / 2, y + off + half],
  ];
  for (const [lx, ly] of spots) {
    if (room(lx - 1, ly - half, lx + tw + 1, ly + half)) {
      g.fillText(text, lx, ly);
      return true;
    }
  }
  return false;
}

function setText(g, size, ink, alpha) {
  g.font = `400 ${size}px ${MONO}`;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = `rgba(${ink.hot},${alpha})`;
}

function drawGuide(g, w, h, s, k, ink, fade, room) {
  const cx = w / 2;
  const cy = h / 2 + (s.fGuideShift / 100) * h;
  const dash = Math.max(1, s.fGuideDash * k);
  const side = (s.fGuideSize / 100) * Math.min(w, h);
  const at = (v) => fix(v) + 0.5;
  g.save();
  // Centre axes: longer dashes, a touch stronger than the box
  g.lineWidth = Math.max(0.75, 0.9 * k);
  g.strokeStyle = `rgba(${ink.soft},${0.3 * fade})`;
  g.setLineDash([dash * 2, dash * 1.4]);
  g.beginPath();
  g.moveTo(at(cx), 0);
  g.lineTo(at(cx), h);
  g.moveTo(0, at(cy));
  g.lineTo(w, at(cy));
  g.stroke();
  // Framing square: finer and fainter
  g.lineWidth = Math.max(0.7, 0.8 * k);
  g.strokeStyle = `rgba(${ink.soft},${0.22 * fade})`;
  g.setLineDash([dash, dash * 1.25]);
  g.beginPath();
  g.rect(at(cx - side / 2), at(cy - side / 2), fix(side), fix(side));
  g.stroke();
  g.setLineDash([]);

  // Reticle: a small hollow circle and four short ticks set off from it, like a fine plus sign
  const r = 5 * k;
  const t0 = r + 3.5 * k;
  const t1 = r + 12 * k;
  g.lineWidth = Math.max(0.8, 1 * k);
  g.strokeStyle = `rgba(${ink.hot},${0.9 * fade})`;
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.moveTo(cx, cy - t0);
  g.lineTo(cx, cy - t1);
  g.moveTo(cx, cy + t0);
  g.lineTo(cx, cy + t1);
  g.moveTo(cx - t0, cy);
  g.lineTo(cx - t1, cy);
  g.moveTo(cx + t0, cy);
  g.lineTo(cx + t1, cy);
  g.stroke();
  // Its coordinate, just above the axis to the right
  softShadow(g, ink, k);
  const size = Math.max(7, s.fCoordSize * k);
  setText(g, size, ink, 0.6 * fade);
  const text = `${fix(cx)},${fix(cy)}`;
  const tw = g.measureText(text).width;
  const lx = cx + t1 + 6 * k;
  const ly = cy - size * 0.9;
  if (room(lx - 1, ly - size * 0.55, lx + tw + 1, ly + size * 0.55)) g.fillText(text, lx, ly);
  g.restore();
}

function drawMesh(g, links, reach, s, k, ink, fade) {
  if (!links.length || reach <= 0) return;
  const lw = meshLineOf(s.fMeshLine, k);
  underlay(g, ink, lw + 1.6 * k, () => {
    for (const l of links) {
      g.moveTo(l.a.x, l.a.y);
      g.lineTo(l.b.x, l.b.y);
    }
  });
  g.save();
  lineBlend(g, ink);
  g.lineWidth = lw;
  g.lineCap = 'round';
  // Bright and crisp: alpha 0.7 on the shortest links, easing to 0.38 at full reach
  for (const l of links) {
    const t = clamp01(l.d / reach);
    g.strokeStyle = `rgba(${ink.soft},${(0.38 + 0.32 * (1 - t) ** 1.2) * fade})`;
    g.beginPath();
    g.moveTo(l.a.x, l.a.y);
    g.lineTo(l.b.x, l.b.y);
    g.stroke();
  }
  g.restore();
}

function drawRings(g, w, h, s, k, ink, fade, room) {
  const rings = ringsOf(w, h, s, k);
  const inside = (p, m = 0) => p.x >= m && p.y >= m && p.x <= w - m && p.y <= h - m;
  const size = Math.max(7, s.fCoordSize * k);
  underlay(g, ink, lineOf(s.fLine, k) + 1.6 * k, () => {
    for (const c of rings) {
      g.moveTo(c.x + c.r, c.y);
      g.arc(c.x, c.y, c.r, 0, TAU);
    }
  });
  g.save();
  lineBlend(g, ink);
  g.lineWidth = lineOf(s.fLine, k);
  g.strokeStyle = `rgba(${ink.soft},${0.5 * fade})`;
  for (const c of rings) {
    g.beginPath();
    g.arc(c.x, c.y, c.r, 0, TAU);
    g.stroke();
  }

  // Each ring's centre: a small dot, a short faint dashed cross and its coordinate
  g.globalCompositeOperation = 'source-over';
  softShadow(g, ink, k);
  g.lineWidth = Math.max(0.7, 0.8 * k);
  g.strokeStyle = `rgba(${ink.soft},${0.3 * fade})`;
  g.setLineDash([2.5 * k, 3 * k]);
  const marks = rings.filter((c) => inside(c, 8));
  const armOf = (c) => Math.max(8 * k, c.r * 0.22);
  g.beginPath();
  for (const c of marks) {
    const arm = armOf(c);
    g.moveTo(c.x - arm, c.y);
    g.lineTo(c.x + arm, c.y);
    g.moveTo(c.x, c.y - arm);
    g.lineTo(c.x, c.y + arm);
  }
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = `rgba(${ink.hot},${0.7 * fade})`;
  for (const c of marks) {
    g.beginPath();
    g.arc(c.x, c.y, Math.max(1.1, 1.5 * k), 0, TAU);
    g.fill();
  }

  // Crossings: only neighbouring rings, numbered from the middle outward, first one way along the spine
  // and then the other; each pair's two points take consecutive numbers.
  const hits = [];
  if (s.fCross) {
    const mid = (rings.length - 1) / 2;
    const a = (s.fSpineAngle * Math.PI) / 180;
    const nx = Math.cos(a);
    const ny = -Math.sin(a);
    const pairs = [];
    for (let i = 0; i + 1 < rings.length; i += 1) {
      const m = i + 0.5 - mid;
      const pts = crossings(rings[i], rings[i + 1]).sort((p, q) => p.x * nx + p.y * ny - (q.x * nx + q.y * ny));
      pairs.push({ ahead: m >= 0 ? 0 : 1, far: Math.abs(m), pts });
    }
    pairs.sort((p, q) => p.ahead - q.ahead || p.far - q.far);
    for (const p of pairs) for (const pt of p.pts) if (inside(pt)) hits.push(pt);

    // Bold solid dots: about 9 px across at the default, the brightest marks on the poster
    const dot = Math.max(2, s.fCrossSize * 1.3 * k);
    g.fillStyle = `rgba(${ink.hot},${Math.min(1, fade)})`;
    for (const p of hits) {
      g.beginPath();
      g.arc(p.x, p.y, dot, 0, TAU);
      g.fill();
    }
    // Crossing readouts claim their room before anything else
    setText(g, size, ink, 0.78 * fade);
    hits.forEach((p, n) => {
      const id = pad2(n + 1);
      const text = s.fReadout === 'p' ? `P${id} [${xy(p)}]` : `${id} / ${fix(p.x)}·${fix(p.y)}`;
      labelBeside(g, text, p.x, p.y, dot + 5 * k, size, room);
    });
  }
  setText(g, size, ink, 0.5 * fade);
  for (const c of marks) labelBeside(g, xy(c), c.x, c.y, armOf(c) + 5 * k, size, room);
  g.restore();
}

function drawNodes(g, nodes, s, k, ink, fade, room) {
  if (!nodes.length) return;
  const square = s.fShape === 'square';
  // Sizes stay related: every shape opens at least a quarter of the way between Smallest and Largest, and
  // the strongest reach Largest. Diameter at a 1200 px short edge is five times the slider value for
  // circles (defaults: about 30 to 75 px) and six times for squares, which read smaller at the same size.
  const unit = (square ? 6 : 5) * k * s.fScale;
  const sizeOf = (p) => {
    const t = 0.25 + 0.75 * p.e ** 1.3;
    return (s.fMinSize + (s.fMaxSize - s.fMinSize) * t) * unit * (0.88 + 0.24 * hash(p.i));
  };
  const shape = (p) => {
    const d = sizeOf(p);
    if (square) g.rect(fix(p.x - d / 2) + 0.5, fix(p.y - d / 2) + 0.5, fix(d), fix(d));
    else {
      g.moveTo(p.x + d / 2, p.y);
      g.arc(p.x, p.y, d / 2, 0, TAU);
    }
  };
  underlay(g, ink, lineOf(s.fLine, k) + 1.6 * k, () => nodes.forEach(shape));
  g.save();
  lineBlend(g, ink);
  g.lineWidth = lineOf(s.fLine, k);
  for (const p of nodes) {
    g.strokeStyle = `rgba(${ink.soft},${(0.4 + 0.18 * p.e) * fade})`;
    g.beginPath();
    shape(p);
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
  softShadow(g, ink, k);

  // A solid centre dot, about 4 px across
  const dot = Math.max(1.4, 1.8 * k);
  g.fillStyle = `rgba(${ink.hot},${Math.min(1, fade)})`;
  g.beginPath();
  for (const p of nodes) {
    g.moveTo(p.x + dot, p.y);
    g.arc(p.x, p.y, dot, 0, TAU);
  }
  g.fill();

  if (s.fCoords && s.fCoordCount > 0) {
    const size = Math.max(7, s.fCoordSize * k);
    setText(g, size, ink, 0.62 * fade);
    const strongest = [...nodes].sort((p, q) => q.e - p.e);
    let shown = 0;
    for (const p of strongest) {
      if (shown >= s.fCoordCount) break;
      // Just outside the shape's right edge, at the dot's height
      if (labelBeside(g, xy(p), p.x, p.y, sizeOf(p) / 2 + 4 * k, size, room)) shown += 1;
    }
  }
  g.restore();
}

// The whole FA1N overlay, on top of the photo. scene.nodes and scene.mesh come from findNodes and meshOf.
export function drawFa1n(g, w, h, scene, pal) {
  const s = scene.settings;
  const k = Math.min(w, h) / 1200;
  const ink = inkOf(pal);
  // The Ink slider scales every alpha; at its default (0.95) the alphas are exactly as written above
  const fade = Math.min(1.05, Math.max(0, (s.fInk ?? 0.95) / 0.95));
  if (fade <= 0) return;
  const room = makeRoom(w, h);
  g.save();
  g.setLineDash([]);
  g.globalAlpha = 1;
  if (s.fGuide) drawGuide(g, w, h, s, k, ink, fade, room);
  drawMesh(g, scene.mesh || [], s.fReach * k, s, k, ink, fade);
  if (s.fSpine) drawRings(g, w, h, s, k, ink, fade, room);
  drawNodes(g, scene.nodes || [], s, k, ink, fade, room);
  g.restore();
}

// FA1N Studio, Classic style: reads the photo on a grid of cells, marks the busiest ones with rings and
// their coordinates, joins near neighbours, and adds the dashed sight and the chain of rings.
// To retire Classic: delete this file, its sections in app.js, and its branch in engine.js.

import { font, seeded } from './shared.js';

// ───────────── Reading the photo ─────────────

// One reading per cell of a square grid: where it is, how light it is (0–255) and how much the light
// varies inside it (standard deviation of luminance).
export function readGrid(cover, cell) {
  const w = cover.width;
  const h = cover.height;
  const { data } = cover.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
  const cells = [];
  const step = Math.max(1, Math.floor(cell / 6)); // a sparse sample inside each cell is plenty
  for (let y0 = 0; y0 < h; y0 += cell) {
    for (let x0 = 0; x0 < w; x0 += cell) {
      const x1 = Math.min(w, x0 + cell);
      const y1 = Math.min(h, y0 + cell);
      let n = 0;
      let sum = 0;
      let sq = 0;
      for (let y = y0; y < y1; y += step) {
        let i = (y * w + x0) * 4;
        for (let x = x0; x < x1; x += step, i += step * 4) {
          // Rec. 709 luma
          const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          sum += l;
          sq += l * l;
          n += 1;
        }
      }
      if (!n) continue;
      const light = sum / n;
      const spread = Math.sqrt(Math.max(0, sq / n - light * light));
      cells.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, light, spread });
    }
  }
  return cells;
}

const SCORERS = {
  contrast: (c) => c.spread,
  bright: (c) => c.light,
  dark: (c) => 255 - c.light,
  // Busy cells count most when they are also far from mid-grey.
  combined: (c) => c.spread * (1 + Math.abs(c.light - 127.5) / 127.5),
};

// Grid cells → the points the poster marks. Strongest first; none closer than `spacing` to a stronger one.
export function pickPoints(cells, o) {
  const score = SCORERS[o.mode] || SCORERS.combined;
  let top = 0;
  const scored = cells.map((c) => {
    const s = score(c);
    if (s > top) top = s;
    return { x: c.x, y: c.y, s };
  });
  if (!top) return [];
  const cut = o.threshold / 100;
  const ranked = scored
    .map((p) => ({ x: p.x, y: p.y, s: p.s / top }))
    .filter((p) => p.s >= cut)
    .sort((a, b) => b.s - a.s);

  // Spacing test on a hash grid of `spacing`-sized buckets: only the 3×3 buckets around a point can hold
  // a neighbour that is too close.
  const gap = Math.max(1, o.spacing);
  const buckets = new Map();
  const key = (i, j) => `${i},${j}`;
  const tooClose = (p) => {
    const i = Math.floor(p.x / gap);
    const j = Math.floor(p.y / gap);
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        const list = buckets.get(key(i + di, j + dj));
        if (list && list.some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < gap * gap)) return true;
      }
    }
    return false;
  };

  const rand = seeded(o.seed);
  const out = [];
  for (const p of ranked) {
    if (out.length >= o.max) break;
    if (tooClose(p)) continue;
    const k = key(Math.floor(p.x / gap), Math.floor(p.y / gap));
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(p);
    // Size follows the score; the seed adds an even spread so equal scores do not look stamped.
    const jitter = 0.55 + rand() * 0.9;
    const r = Math.max(1, (o.minR + (o.maxR - o.minR) * p.s) * jitter);
    out.push({ x: p.x, y: p.y, s: p.s, r });
  }
  return out;
}

// Pairs of points no farther apart than `reach`.
export function linkPoints(points, reach) {
  if (!(reach > 0) || points.length < 2) return [];
  const buckets = new Map();
  points.forEach((p, n) => {
    const k = `${Math.floor(p.x / reach)},${Math.floor(p.y / reach)}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(n);
  });
  const pairs = [];
  points.forEach((p, n) => {
    const i = Math.floor(p.x / reach);
    const j = Math.floor(p.y / reach);
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        for (const m of buckets.get(`${i + di},${j + dj}`) || []) {
          if (m <= n) continue;
          const q = points[m];
          if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= reach * reach) pairs.push([p, q]);
        }
      }
    }
  });
  return pairs;
}

// ───────────── The chain ─────────────

// A row of circles through a centre point. The middle circle has the base radius; each step outward, on
// both sides, multiplies it by `ratio`. Neighbours overlap so each pair crosses at two points.
// angle: 0 runs the chain vertically, 90 horizontally.
export function chainOf(w, h, o) {
  const n = Math.max(0, Math.round(o.count));
  if (!n) return [];
  const cx = w / 2 + (w * o.offsetX) / 100;
  const cy = h / 2 + (h * o.offsetY) / 100;
  const a = (o.angle * Math.PI) / 180;
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  const middle = { x: cx, y: cy, r: o.radius, step: 0 };
  const after = [];
  const before = [];
  const grow = (list, sign) => {
    let prev = middle;
    let k = 1;
    return () => {
      const r = prev.r * o.ratio;
      const d = prev.r; // the next centre sits on this circle's edge, so neighbours always cross
      const c = { x: prev.x + ux * d * sign, y: prev.y + uy * d * sign, r, step: k * sign };
      list.push(c);
      prev = c;
      k += 1;
    };
  };
  const forward = grow(after, 1);
  const backward = grow(before, -1);
  for (let i = 1; i < n; i += 1) (i % 2 ? forward : backward)();
  return [...before.reverse(), middle, ...after];
}

// The two points where circles a and b cross, if they do.
export function crossing(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (!d || d > a.r + b.r || d < Math.abs(a.r - b.r)) return [];
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, a.r * a.r - along * along));
  const mx = a.x + (dx * along) / d;
  const my = a.y + (dy * along) / d;
  return [
    { x: mx - (dy * off) / d, y: my + (dx * off) / d },
    { x: mx + (dy * off) / d, y: my - (dx * off) / d },
  ];
}

// ───────────── Drawing ─────────────

const round = (v) => Math.round(v);
const coord = (p) => `${round(p.x)},${round(p.y)}`;

function drawCrosshair(g, w, h, s, pal) {
  const cx = w / 2;
  const cy = h / 2 + (h * s.crosshairOffsetY) / 100;
  const side = (Math.min(w, h) * s.crosshairFrameSize) / 100;
  g.strokeStyle = pal.line;
  g.lineWidth = s.crosshairStroke;

  // Dashed lines across the whole sheet and the dashed square
  g.globalAlpha = s.overlayOpacity;
  g.setLineDash([s.crosshairDash, s.crosshairDash]);
  g.beginPath();
  g.moveTo(0, cy);
  g.lineTo(w, cy);
  g.moveTo(cx, 0);
  g.lineTo(cx, h);
  g.rect(cx - side / 2, cy - side / 2, side, side);
  g.stroke();
  g.setLineDash([]);

  // The star: `points` lines crossing at the centre, evenly turned
  const arm = s.crosshairStarSize / 2;
  if (arm > 0) {
    g.globalAlpha = s.overlayOpacity;
    g.beginPath();
    for (let i = 0; i < s.crosshairStarPoints; i += 1) {
      const t = (i / s.crosshairStarPoints) * Math.PI;
      g.moveTo(cx - Math.cos(t) * arm, cy - Math.sin(t) * arm);
      g.lineTo(cx + Math.cos(t) * arm, cy + Math.sin(t) * arm);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

function drawLinks(g, pairs, s, pal) {
  if (!pairs.length) return;
  g.strokeStyle = pal.line;
  g.lineWidth = s.lineWeight;
  g.lineCap = 'round';
  g.globalAlpha = s.overlayOpacity;
  g.beginPath();
  for (const [a, b] of pairs) {
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
  }
  g.stroke();
  g.lineCap = 'butt';
  g.globalAlpha = 1;
}

function drawMarks(g, points, s, pal) {
  g.strokeStyle = pal.line;
  g.lineWidth = s.circleStroke;
  g.font = font(s.labelSize, s.font);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  for (const p of points) {
    g.globalAlpha = (0.3 + 0.4 * p.s) * s.overlayOpacity;
    g.beginPath();
    if (s.shape === 'square') g.rect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    else g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    g.stroke();
    // A point of light on the centre
    g.globalAlpha = (0.7 + 0.3 * p.s) * s.overlayOpacity;
    g.fillStyle = pal.line;
    g.beginPath();
    g.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    g.fill();
    if (s.labelSize > 0) {
      g.globalAlpha = s.overlayOpacity;
      g.fillText(coord(p), p.x + p.r + s.labelSize * 0.4, p.y);
    }
  }
  g.globalAlpha = 1;
}

function drawChain(g, w, h, s, pal) {
  const rings = chainOf(w, h, {
    count: s.chainCount,
    angle: s.chainAngle,
    radius: s.chainBaseRadius,
    ratio: s.chainRatio,
    offsetX: s.chainOffsetX,
    offsetY: s.chainOffsetY,
  });
  if (!rings.length) return;
  const o = s.overlayOpacity;
  g.strokeStyle = pal.line;
  g.fillStyle = pal.line;
  g.lineWidth = s.circleStroke;
  g.font = font(s.labelSize, s.font);
  g.textBaseline = 'middle';

  const unit = Math.min(w, h);
  for (const c of rings) {
    g.globalAlpha = 0.5 * o;
    g.beginPath();
    g.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    g.stroke();
    // A small dashed cross on each centre, with its coordinates
    const t = Math.max(8, c.r * 0.3);
    g.globalAlpha = 0.3 * o;
    g.lineWidth = Math.max(0.5, unit * 0.0006);
    g.setLineDash([unit * 0.004, unit * 0.004]);
    g.beginPath();
    g.moveTo(c.x - t, c.y);
    g.lineTo(c.x + t, c.y);
    g.moveTo(c.x, c.y - t);
    g.lineTo(c.x, c.y + t);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = s.circleStroke;
    g.globalAlpha = 0.6 * o;
    g.beginPath();
    g.arc(c.x, c.y, Math.max(1.5, unit * 0.002), 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.6 * o;
    g.textAlign = 'left';
    g.fillText(coord(c), c.x + t + 4, c.y - t);
  }

  if (!s.chainIntersections) {
    g.globalAlpha = 1;
    return;
  }
  const dot = s.chainIntersectionSize / 2;
  let n = 0;
  for (let i = 0; i + 1 < rings.length; i += 1) {
    for (const p of crossing(rings[i], rings[i + 1])) {
      n += 1;
      g.globalAlpha = o;
      g.beginPath();
      g.arc(p.x, p.y, dot, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 0.7 * o;
      g.textAlign = 'left';
      g.fillText(`${String(n).padStart(2, '0')} · ${coord(p)}`, p.x + dot + 5, p.y);
    }
  }
  g.globalAlpha = 1;
}

// Everything Classic draws over the photo.
export function drawClassic(g, w, h, scene, pal) {
  const s = scene.settings;
  if (s.crosshairEnabled) drawCrosshair(g, w, h, s, pal);
  drawLinks(g, scene.pairs, s, pal);
  drawMarks(g, scene.points, s, pal);
  if (s.chainEnabled) drawChain(g, w, h, s, pal);
}

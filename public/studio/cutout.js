// FA1N Studio: finds the subject of a photo with the cut-out worker.
//
// A person finder looks first. When it finds people, the cut-out model looks again at a crop around them
// only, at its full resolution, so a small figure in a wide scene still gets a sharp edge and nothing of
// the building or street around it is taken. With no one in the photo, the cut-out model looks at the
// whole picture and takes its main subject.
//
// The worker (and the models behind it, 36 MB and 47 MB) starts the first time a matte is asked for,
// which is soon after the first photo is on screen. The worker answers one request at a time; asking
// about a new photo makes the answer for the old one arrive and be ignored.

const SIDE = 1024;
const PEOPLE_SIDE = 640;
// The matte handed back is at most this long, so a crop's extra detail survives on a large poster
const MATTE_LONG_SIDE = 2048;
// A worker that has not answered by then is stuck (a lost graphics device, say): it is ended and the
// next photo starts a fresh one. Downloading a model is not counted.
const PATIENCE = 150000;

let worker = null;
let nextId = 1;
const waiting = new Map();
let progress = null;

function start() {
  worker = new Worker(new URL('./cutout-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      progress?.(data.loaded / data.total, data.model);
      for (const job of waiting.values()) job.wait();
      return;
    }
    const job = waiting.get(data.id);
    if (!job) return;
    clearTimeout(job.timer);
    waiting.delete(data.id);
    if (data.type === 'done') job.resolve(data);
    else job.reject(new Error(data.message));
  };
  worker.onerror = (e) => stop(e.message || 'cut-out worker failed');
}

function stop(message) {
  for (const job of waiting.values()) {
    clearTimeout(job.timer);
    job.reject(new Error(message));
  }
  waiting.clear();
  worker?.terminate();
  worker = null;
}

function ask(kind, pixels, w, h) {
  if (!worker) start();
  const id = nextId;
  nextId += 1;
  return new Promise((resolve, reject) => {
    const job = { resolve, reject, timer: 0 };
    job.wait = () => {
      clearTimeout(job.timer);
      job.timer = setTimeout(() => stop('cut-out timed out'), PATIENCE);
    };
    job.wait();
    waiting.set(id, job);
    worker.postMessage({ id, kind, pixels, w, h }, [pixels.buffer]);
  });
}

// A part of the picture drawn at a size, on a canvas that may be larger (the rest filled)
function pixelsOf(src, sx, sy, sw, sh, dw, dh, cw = dw, ch = dh, fill = null) {
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (fill) {
    g.fillStyle = fill;
    g.fillRect(0, 0, cw, ch);
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
  return g.getImageData(0, 0, cw, ch).data;
}

// The people that make the subject: the main one (the largest and surest) and anyone near their size.
// Small figures far off do not count. Returns their boxes and a crop around them all, or null.
function groupOf(boxes, W, H) {
  const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  const people = boxes.filter((b) => b[4] >= 0.4 && b[3] - b[1] >= 0.08 * H);
  if (!people.length) return null;
  const main = people.reduce((a, b) => (area(b) * b[4] > area(a) * a[4] ? b : a));
  const keep = people.filter((b) => area(b) >= 0.3 * area(main));
  let x0 = Math.min(...keep.map((b) => b[0]));
  let y0 = Math.min(...keep.map((b) => b[1]));
  let x1 = Math.max(...keep.map((b) => b[2]));
  let y1 = Math.max(...keep.map((b) => b[3]));
  // Room around them for hair, a raised hand, a coat's hem
  const mx = 0.15 * (x1 - x0);
  const my = 0.08 * (y1 - y0);
  x0 = Math.max(0, Math.floor(x0 - mx));
  y0 = Math.max(0, Math.floor(y0 - my));
  x1 = Math.min(W, Math.ceil(x1 + mx));
  y1 = Math.min(H, Math.ceil(y1 + my));
  return { boxes: keep, crop: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

// Only the parts of the matte that reach into a person stay: a column or a lamp the crop caught goes
function keepPeople(m, w, h, boxes) {
  const g = Math.min(1, 400 / Math.max(w, h));
  const gw = Math.max(1, Math.round(w * g));
  const gh = Math.max(1, Math.round(h * g));
  const at = (x, y) => m[Math.min(h - 1, Math.floor(((y + 0.5) / gh) * h)) * w + Math.min(w - 1, Math.floor(((x + 0.5) / gw) * w))];
  const label = new Int32Array(gw * gh).fill(-1);
  const core = new Uint8Array(gw * gh);
  for (const b of boxes) {
    // The middle of each person's box: their body, not the corners of it
    const bx0 = b[0] + 0.25 * (b[2] - b[0]);
    const bx1 = b[2] - 0.25 * (b[2] - b[0]);
    const by0 = b[1] + 0.1 * (b[3] - b[1]);
    const by1 = b[3] - 0.1 * (b[3] - b[1]);
    for (let y = Math.max(0, Math.floor((by0 / h) * gh)); y < Math.min(gh, Math.ceil((by1 / h) * gh)); y += 1) {
      for (let x = Math.max(0, Math.floor((bx0 / w) * gw)); x < Math.min(gw, Math.ceil((bx1 / w) * gw)); x += 1) core[y * gw + x] = 1;
    }
  }
  const keep = new Uint8Array(gw * gh);
  const stack = [];
  let kept = 0;
  for (let i = 0; i < gw * gh; i += 1) {
    if (label[i] >= 0 || at(i % gw, Math.floor(i / gw)) <= 0.5) continue;
    const part = [];
    let touches = false;
    label[i] = i;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop();
      part.push(j);
      if (core[j]) touches = true;
      const x = j % gw;
      const y = (j - x) / gw;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const n = ny * gw + nx;
        if (label[n] >= 0 || at(nx, ny) <= 0.5) continue;
        label[n] = i;
        stack.push(n);
      }
    }
    if (touches) {
      for (const j of part) keep[j] = 1;
      kept += part.length;
    }
  }
  if (!kept) return;
  // A little room around what is kept, so its soft edge stays
  const near = new Uint8Array(gw * gh);
  const r = 2;
  for (let y = 0; y < gh; y += 1) {
    for (let x = 0; x < gw; x += 1) {
      if (!keep[y * gw + x]) continue;
      for (let dy = -r; dy <= r; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= gh) continue;
        for (let dx = -r; dx <= r; dx += 1) {
          const xx = x + dx;
          if (xx >= 0 && xx < gw) near[yy * gw + xx] = 1;
        }
      }
    }
  }
  for (let y = 0; y < h; y += 1) {
    const gy = Math.min(gh - 1, Math.floor((y / h) * gh));
    for (let x = 0; x < w; x += 1) if (!near[gy * gw + Math.min(gw - 1, Math.floor((x / w) * gw))]) m[y * w + x] = 0;
  }
}

export const canCutOut = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';

// cover: the photo fitted to the poster (a canvas). onProgress(share 0–1, model) while a model downloads.
// Resolves to { matte: Float32Array, w, h, people, backend, ms }: w × h has the cover's proportions;
// people is how many people the subject is made of (0 when the photo has none).
export async function matteOf(cover, onProgress) {
  progress = onProgress;
  const W = cover.width;
  const H = cover.height;

  let boxes = [];
  try {
    const r = Math.min(PEOPLE_SIDE / W, PEOPLE_SIDE / H);
    const px = pixelsOf(cover, 0, 0, W, H, Math.round(W * r), Math.round(H * r), PEOPLE_SIDE, PEOPLE_SIDE, 'rgb(114,114,114)');
    const found = await ask('people', px, PEOPLE_SIDE, PEOPLE_SIDE);
    boxes = found.boxes.map(([x0, y0, x1, y1, s]) => [Math.max(0, x0 / r), Math.max(0, y0 / r), Math.min(W, x1 / r), Math.min(H, y1 / r), s]);
  } catch {
    // Without the person finder the whole picture is read, as before
  }
  const group = groupOf(boxes, W, H);

  if (!group) {
    const k = Math.min(1, SIDE / Math.max(W, H));
    const w = Math.max(1, Math.round(W * k));
    const h = Math.max(1, Math.round(H * k));
    const res = await ask('matte', pixelsOf(cover, 0, 0, W, H, w, h), w, h);
    return { ...res, people: 0 };
  }

  // The crop, at the model's full size (small figures are enlarged, up to 2.5 times)
  const { crop } = group;
  const k = Math.min(2.5, SIDE / Math.max(crop.w, crop.h));
  const cw = Math.max(1, Math.min(SIDE, Math.round(crop.w * k)));
  const ch = Math.max(1, Math.min(SIDE, Math.round(crop.h * k)));
  const res = await ask('matte', pixelsOf(cover, crop.x, crop.y, crop.w, crop.h, cw, ch), cw, ch);

  // Back into a matte with the cover's proportions; outside the crop is not subject. Where the crop
  // cuts through the picture (not at its edge), the matte fades over a short band instead of stopping.
  const f = Math.min(1, MATTE_LONG_SIDE / Math.max(W, H));
  const mw = Math.max(1, Math.round(W * f));
  const mh = Math.max(1, Math.round(H * f));
  const out = new Float32Array(mw * mh);
  const band = 0.04 * Math.max(crop.w, crop.h);
  const inner = { l: crop.x > 1, t: crop.y > 1, r: crop.x + crop.w < W - 1, b: crop.y + crop.h < H - 1 };
  const src = res.matte;
  const sample = (u, v) => {
    const x = Math.min(cw - 1, Math.max(0, u - 0.5));
    const y = Math.min(ch - 1, Math.max(0, v - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(cw - 1, x0 + 1);
    const y1 = Math.min(ch - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;
    const top = src[y0 * cw + x0] * (1 - fx) + src[y0 * cw + x1] * fx;
    const bottom = src[y1 * cw + x0] * (1 - fx) + src[y1 * cw + x1] * fx;
    return top * (1 - fy) + bottom * fy;
  };
  const yStart = Math.floor(crop.y * f);
  const yEnd = Math.min(mh, Math.ceil((crop.y + crop.h) * f));
  const xStart = Math.floor(crop.x * f);
  const xEnd = Math.min(mw, Math.ceil((crop.x + crop.w) * f));
  for (let y = yStart; y < yEnd; y += 1) {
    const cy = (y + 0.5) / f - crop.y;
    if (cy < 0 || cy > crop.h) continue;
    let fadeY = 1;
    if (inner.t) fadeY = Math.min(fadeY, cy / band);
    if (inner.b) fadeY = Math.min(fadeY, (crop.h - cy) / band);
    for (let x = xStart; x < xEnd; x += 1) {
      const cx = (x + 0.5) / f - crop.x;
      if (cx < 0 || cx > crop.w) continue;
      let fade = fadeY;
      if (inner.l) fade = Math.min(fade, cx / band);
      if (inner.r) fade = Math.min(fade, (crop.w - cx) / band);
      out[y * mw + x] = sample(cx * k, cy * k) * Math.max(0, Math.min(1, fade));
    }
  }
  const bodies = group.boxes.map((b) => b.map((v, i) => (i < 4 ? v * f : v)));
  keepPeople(out, mw, mh, bodies);
  // A person so blurred or faint that the cut takes little of their body is not counted as found
  let inside = 0;
  let covered = 0;
  for (const b of bodies) {
    for (let y = Math.floor(b[1] + 0.2 * (b[3] - b[1])); y < b[3] - 0.2 * (b[3] - b[1]); y += 4) {
      for (let x = Math.floor(b[0] + 0.3 * (b[2] - b[0])); x < b[2] - 0.3 * (b[2] - b[0]); x += 4) {
        inside += 1;
        if (out[y * mw + x] > 0.5) covered += 1;
      }
    }
  }
  const people = covered >= 0.25 * inside ? group.boxes.length : 0;
  return { matte: out, w: mw, h: mh, people, backend: res.backend, ms: res.ms };
}

// FA1N Studio: runs the cut-out models off the main thread.
//
//  - people: YOLOX-s (public/vendor/yolox-1) finds the people in a photo, as boxes
//  - matte:  ISNet (public/vendor/isnet-1) gives the subject's matte
//
// In:  { id, kind: 'people', pixels: Uint8ClampedArray (RGBA), w: 640, h: 640 }  the photo letterboxed
//                                                                                into the top-left, grey around
//      { id, kind: 'matte',  pixels, w, h }                                      w and h at most 1024
// Out: { type: 'progress', model, loaded, total }   while a model downloads (first use only)
//      { type: 'done', id, boxes: [[x0, y0, x1, y1, score], …], backend, ms }    people, in input pixels
//      { type: 'done', id, matte: Float32Array (w × h, 0–1), w, h, backend, ms }
//      { type: 'error', id, message }
//
// Each model is fetched once (the browser keeps it, the server marks it immutable) and its session is kept
// for every photo after. WebGPU is used when the browser has it; WebAssembly otherwise.

import * as ort from '/vendor/onnxruntime-1.31.1/ort.webgpu.min.mjs';

const MODELS = {
  matte: '/vendor/isnet-1/isnet-general-w8.onnx',
  people: '/vendor/yolox-1/yolox-s.onnx',
};
const SIDE = 1024;
const MEAN = [0.485, 0.456, 0.406];

// YOLOX-s reads 640 × 640 and answers at three strides; COCO class 0 is a person
const PEOPLE_SIDE = 640;
const STRIDES = [8, 16, 32];
const PEOPLE_FLOOR = 0.3;

ort.env.wasm.wasmPaths = '/vendor/onnxruntime-1.31.1/';
ort.env.logLevel = 'error';

const opening = {};

async function download(kind) {
  const res = await fetch(MODELS[kind]);
  if (!res.ok) throw new Error(`model ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const out = new Uint8Array(total);
  let loaded = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, loaded);
    loaded += value.length;
    if (loaded - last > total / 50 || loaded === total) {
      last = loaded;
      postMessage({ type: 'progress', model: kind, loaded, total });
    }
  }
  return out;
}

function open(kind) {
  opening[kind] ||= (async () => {
    const bytes = await download(kind);
    const options = { graphOptimizationLevel: 'all' };
    if (self.navigator?.gpu) {
      try {
        const session = await ort.InferenceSession.create(bytes, { ...options, executionProviders: ['webgpu'] });
        return { session, backend: 'webgpu' };
      } catch {
        // No usable adapter: fall through to WebAssembly
      }
    }
    const session = await ort.InferenceSession.create(bytes, { ...options, executionProviders: ['wasm'] });
    return { session, backend: 'wasm' };
  })();
  opening[kind].catch(() => {
    opening[kind] = null;
  });
  return opening[kind];
}

// The photo sits in the top-left of a 1024 square; the rest stays at the mean (zero after centring)
async function matte(session, pixels, w, h) {
  const plane = SIDE * SIDE;
  const input = new Float32Array(3 * plane);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const j = (y * w + x) * 4;
      const i = y * SIDE + x;
      input[i] = pixels[j] / 255 - MEAN[0];
      input[plane + i] = pixels[j + 1] / 255 - MEAN[1];
      input[2 * plane + i] = pixels[j + 2] / 255 - MEAN[2];
    }
  }
  const result = await session.run({ input_image: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]) });
  const out = await result.output_image.getData();
  const m = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = out[y * SIDE + x];
      m[y * w + x] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
  return m;
}

const overlap = (a, b) => {
  const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (iw <= 0 || ih <= 0) return 0;
  const inter = iw * ih;
  return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
};

// The people in a letterboxed 640 square, as boxes in its pixels. YOLOX reads BGR, 0–255, unscaled.
async function people(session, pixels) {
  const side = PEOPLE_SIDE;
  const plane = side * side;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i += 1) {
    const j = i * 4;
    input[i] = pixels[j + 2];
    input[plane + i] = pixels[j + 1];
    input[2 * plane + i] = pixels[j];
  }
  const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, side, side]) });
  const out = result[session.outputNames[0]];
  const d = await out.getData();
  const width = out.dims[2];
  const found = [];
  let row = 0;
  for (const stride of STRIDES) {
    const cols = side / stride;
    for (let gy = 0; gy < cols; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1, row += 1) {
        const o = row * width;
        const score = d[o + 4] * d[o + 5];
        if (score < PEOPLE_FLOOR) continue;
        const cx = (d[o] + gx) * stride;
        const cy = (d[o + 1] + gy) * stride;
        const bw = Math.exp(d[o + 2]) * stride;
        const bh = Math.exp(d[o + 3]) * stride;
        found.push([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2, score]);
      }
    }
  }
  // One box per person: the surest of those that overlap
  found.sort((a, b) => b[4] - a[4]);
  const boxes = [];
  for (const b of found) if (boxes.every((k) => overlap(k, b) < 0.45)) boxes.push(b);
  return boxes;
}

// One request at a time, in the order they came: a model must not run twice at once (two runs of one
// session overlap in WebAssembly memory and break it), and a new photo can be asked about mid-run.
let line = Promise.resolve();
self.onmessage = ({ data }) => {
  line = line.then(() => answer(data));
};

async function answer(data) {
  const { id, kind, pixels, w, h } = data;
  try {
    const { session, backend } = await open(kind);
    const t0 = performance.now();
    if (kind === 'people') {
      const boxes = await people(session, pixels);
      postMessage({ type: 'done', id, boxes, backend, ms: Math.round(performance.now() - t0) });
      return;
    }
    const m = await matte(session, pixels, w, h);
    postMessage({ type: 'done', id, matte: m, w, h, backend, ms: Math.round(performance.now() - t0) }, [m.buffer]);
  } catch (err) {
    postMessage({ type: 'error', id, message: String(err?.message || err) });
  }
}

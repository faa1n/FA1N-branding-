// FA1N Studio: finds the subject of a photo and cuts it out, so letters can sit behind it.
//
// No model and no library. The background is assumed to change slowly (a studio backdrop, a sky, a wall,
// a floor that brightens toward the camera). It is modelled as a smooth surface, a second-order
// polynomial in x and y for each colour channel, fitted to the photo's border. Fitting is robust: the
// border pixels that do not fit (a subject that runs off the edge) are dropped and the fit repeated.
// It is then fitted again to every pixel the first pass called background, which follows the backdrop
// across the whole frame. Whatever sits far from that surface is the subject.
//
// Cleaning: close small gaps, drop specks, keep the large pieces, fill holes inside the subject, then
// grow or shrink it as asked. The edge keeps a soft band from the colour distance so it is not stepped.
//
// A photo that already has a transparent background is used as it is: its own alpha is the cut.
//
// The AI cut-out (cutout-worker.js) gives a soft matte instead; fromMatte turns it into the same shape of
// cut, keeping the matte's full resolution for the drawn edge.

const WORK = 640; // long side of the working copy

// ───────────── Background surface ─────────────

const TERMS = 6; // 1, x, y, x², xy, y²
function basis(x, y, out) {
  out[0] = 1;
  out[1] = x;
  out[2] = y;
  out[3] = x * x;
  out[4] = x * y;
  out[5] = y * y;
}

// Least squares for the three channels at once over the chosen pixels. Returns 3 × 6 coefficients.
// `flat` keeps only the plane (1, x, y); `bend` damps the curved terms so the surface cannot curl into
// a region it has no samples for (a subject that fills the bottom edge, say).
function fit(px, sw, sh, pick, { flat = false, bend = 0 } = {}) {
  const A = new Float64Array(TERMS * TERMS);
  const B = new Float64Array(TERMS * 3);
  const v = new Float64Array(TERMS);
  for (const i of pick) {
    const x = (i % sw) / sw - 0.5;
    const y = Math.floor(i / sw) / sh - 0.5;
    basis(x, y, v);
    const j = i * 4;
    for (let a = 0; a < TERMS; a += 1) {
      for (let b = a; b < TERMS; b += 1) A[a * TERMS + b] += v[a] * v[b];
      B[a * 3] += v[a] * px[j];
      B[a * 3 + 1] += v[a] * px[j + 1];
      B[a * 3 + 2] += v[a] * px[j + 2];
    }
  }
  for (let a = 0; a < TERMS; a += 1) for (let b = 0; b < a; b += 1) A[a * TERMS + b] = A[b * TERMS + a];
  for (let a = 0; a < TERMS; a += 1) A[a * TERMS + a] += 1e-6;
  for (let a = 3; a < TERMS; a += 1) A[a * TERMS + a] += flat ? 1e12 : bend * pick.length;
  // Gaussian elimination with partial pivoting
  const M = TERMS;
  for (let c = 0; c < M; c += 1) {
    let p = c;
    for (let r = c + 1; r < M; r += 1) if (Math.abs(A[r * M + c]) > Math.abs(A[p * M + c])) p = r;
    if (p !== c) {
      for (let k = 0; k < M; k += 1) [A[c * M + k], A[p * M + k]] = [A[p * M + k], A[c * M + k]];
      for (let k = 0; k < 3; k += 1) [B[c * 3 + k], B[p * 3 + k]] = [B[p * 3 + k], B[c * 3 + k]];
    }
    const d = A[c * M + c] || 1e-9;
    for (let r = 0; r < M; r += 1) {
      if (r === c) continue;
      const f = A[r * M + c] / d;
      if (!f) continue;
      for (let k = c; k < M; k += 1) A[r * M + k] -= f * A[c * M + k];
      for (let k = 0; k < 3; k += 1) B[r * 3 + k] -= f * B[c * 3 + k];
    }
  }
  const coef = new Float64Array(TERMS * 3);
  for (let r = 0; r < M; r += 1) for (let k = 0; k < 3; k += 1) coef[r * 3 + k] = B[r * 3 + k] / (A[r * M + r] || 1e-9);
  return coef;
}

// Colour distance of every pixel from the fitted surface (weighted toward how the eye sees difference)
function residuals(px, sw, sh, coef) {
  const out = new Float32Array(sw * sh);
  const v = new Float64Array(TERMS);
  for (let i = 0; i < out.length; i += 1) {
    basis((i % sw) / sw - 0.5, Math.floor(i / sw) / sh - 0.5, v);
    let r = 0;
    let g = 0;
    let b = 0;
    for (let t = 0; t < TERMS; t += 1) {
      r += v[t] * coef[t * 3];
      g += v[t] * coef[t * 3 + 1];
      b += v[t] * coef[t * 3 + 2];
    }
    const j = i * 4;
    const dr = px[j] - r;
    const dg = px[j + 1] - g;
    const db = px[j + 2] - b;
    out[i] = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3;
  }
  return out;
}

const median = (arr) => {
  const s = Float32Array.from(arr).sort();
  return s[Math.floor(s.length / 2)] || 0;
};

// ───────────── Mask cleaning ─────────────

// Square max (grow) or min (shrink) of radius r, done as two passes
function morph(m, sw, sh, r, grow) {
  if (r <= 0) return m;
  const tmp = new Uint8Array(m.length);
  const out = new Uint8Array(m.length);
  const want = grow ? 1 : 0;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      let hit = !want;
      for (let d = -r; d <= r; d += 1) {
        const xx = x + d;
        if (xx < 0 || xx >= sw) continue;
        if (m[y * sw + xx] === want) {
          hit = want;
          break;
        }
      }
      tmp[y * sw + x] = hit ? 1 : 0;
    }
  }
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      let hit = !want;
      for (let d = -r; d <= r; d += 1) {
        const yy = y + d;
        if (yy < 0 || yy >= sh) continue;
        if (tmp[yy * sw + x] === want) {
          hit = want;
          break;
        }
      }
      out[y * sw + x] = hit ? 1 : 0;
    }
  }
  return out;
}

// Keeps the large pieces: the biggest, and any at least a sixth of its size
function keepLarge(m, sw, sh) {
  const label = new Int32Array(m.length);
  const sizes = [0];
  const stack = [];
  for (let i = 0; i < m.length; i += 1) {
    if (!m[i] || label[i]) continue;
    const id = sizes.length;
    let n = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop();
      n += 1;
      const x = p % sw;
      const y = (p - x) / sw;
      if (x > 0 && m[p - 1] && !label[p - 1]) (label[p - 1] = id), stack.push(p - 1);
      if (x < sw - 1 && m[p + 1] && !label[p + 1]) (label[p + 1] = id), stack.push(p + 1);
      if (y > 0 && m[p - sw] && !label[p - sw]) (label[p - sw] = id), stack.push(p - sw);
      if (y < sh - 1 && m[p + sw] && !label[p + sw]) (label[p + sw] = id), stack.push(p + sw);
    }
    sizes.push(n);
  }
  const biggest = Math.max(0, ...sizes);
  const floor = Math.max(biggest / 6, m.length * 0.002);
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i += 1) if (label[i] && sizes[label[i]] >= floor) out[i] = 1;
  return out;
}

// Background reachable from the border stays background; any other gap is a hole and joins the subject
function fillHoles(m, sw, sh) {
  const seen = new Uint8Array(m.length);
  const stack = [];
  const push = (i) => {
    if (!m[i] && !seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < sw; x += 1) push(x), push((sh - 1) * sw + x);
  for (let y = 0; y < sh; y += 1) push(y * sw), push(y * sw + sw - 1);
  while (stack.length) {
    const p = stack.pop();
    const x = p % sw;
    const y = (p - x) / sw;
    if (x > 0) push(p - 1);
    if (x < sw - 1) push(p + 1);
    if (y > 0) push(p - sw);
    if (y < sh - 1) push(p + sw);
  }
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i += 1) out[i] = m[i] || !seen[i] ? 1 : 0;
  return out;
}

// Fills a row's gap between two parts of the subject when the gap is narrow (under a fifth of the
// width) and the subject covers it from above: the inside of a sleeve, not the space beside an arm.
function underArches(m, sw, sh) {
  const out = Uint8Array.from(m);
  const above = new Uint8Array(sw);
  const widest = Math.round(sw * 0.2);
  for (let y = 0; y < sh; y += 1) {
    const row = y * sw;
    let last = -1;
    for (let x = 0; x < sw; x += 1) {
      if (!m[row + x]) continue;
      if (last >= 0 && x - last > 1 && x - last - 1 <= widest) {
        for (let i = last + 1; i < x; i += 1) if (above[i]) out[row + i] = 1;
      }
      last = x;
    }
    for (let x = 0; x < sw; x += 1) if (m[row + x]) above[x] = 1;
  }
  return out;
}

// ───────────── The cut ─────────────

// cover: the photo fitted to the poster. o: { sense (0–100), grow (−20–40, working pixels) }
// Returns { sw, sh, alpha: Float32Array (0–1), own: bool }
export function findSubject(cover, o) {
  const W = cover.width;
  const H = cover.height;
  const k = WORK / Math.max(W, H);
  const sw = Math.max(16, Math.round(W * k));
  const sh = Math.max(16, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.filter = 'blur(1px)';
  g.drawImage(cover, 0, 0, sw, sh);
  g.filter = 'none';
  const px = g.getImageData(0, 0, sw, sh).data;

  // A photo with its own transparent background: use that
  let clear = 0;
  for (let i = 3; i < px.length; i += 4 * 7) if (px[i] < 200) clear += 1;
  if (clear > px.length / 4 / 7 / 20) {
    const alpha = new Float32Array(sw * sh);
    for (let i = 0; i < alpha.length; i += 1) alpha[i] = px[i * 4 + 3] / 255;
    const m = new Uint8Array(alpha.length);
    for (let i = 0; i < m.length; i += 1) m[i] = alpha[i] > 0.5 ? 1 : 0;
    return finish(alpha, m, sw, sh, o, true);
  }

  // 1. Fit to the border band, dropping what does not fit, three times
  const band = Math.max(3, Math.round(Math.min(sw, sh) * 0.035));
  let pick = [];
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) if (x < band || y < band || x >= sw - band || y >= sh - band) pick.push(y * sw + x);
  }
  let coef = fit(px, sw, sh, pick, { flat: true });
  let res;
  // Trimmed fit: each round keeps the best-fitting share of the border, so a subject that covers up to
  // about 40 % of the edge drops out instead of dragging the surface toward it
  const border = pick;
  for (let pass = 0; pass < 6; pass += 1) {
    res = residuals(px, sw, sh, coef);
    const sorted = border.map((i) => res[i]).sort((a, b) => a - b);
    const keep = sorted[Math.floor(sorted.length * 0.55)];
    pick = border.filter((i) => res[i] <= keep);
    coef = fit(px, sw, sh, pick, { flat: true });
  }
  res = residuals(px, sw, sh, coef);

  // 2. Fit again to everything the border model calls background
  const noise1 = median(pick.map((i) => res[i])) * 1.48 + 1;
  const wide = [];
  for (let i = 0; i < res.length; i += 1) if (res[i] < noise1 * 3) wide.push(i);
  if (wide.length > res.length * 0.15) {
    // Twice: the second pass drops what the first still mistook for background
    for (let pass = 0; pass < 2; pass += 1) {
      coef = fit(px, sw, sh, pass ? wide.filter((i) => res[i] < noise1 * 2.5) : wide, { bend: 0.002 });
      res = residuals(px, sw, sh, coef);
    }
  }
  // Spread of the background, measured on the border pixels that fit
  const sigma = median(pick.map((i) => res[i])) * 1.48 + 1.5;

  // 3. Threshold, with a soft band; sense moves it (50 is the middle)
  const T = sigma * (11 - (o.sense / 100) * 9); // sense 0 → 11σ (strict), 100 → 2σ (loose)
  const alpha = new Float32Array(res.length);
  const m = new Uint8Array(res.length);
  for (let i = 0; i < res.length; i += 1) {
    const t = (res[i] - T * 0.6) / (T * 0.8);
    alpha[i] = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    m[i] = res[i] > T ? 1 : 0;
  }
  return finish(alpha, m, sw, sh, o, false);
}

function finish(alpha, m0, sw, sh, o, own) {
  let m = m0;
  if (!own) {
    m = morph(morph(m, sw, sh, 3, true), sw, sh, 3, false); // close gaps
    m = morph(morph(m, sw, sh, 1, false), sw, sh, 1, true); // drop specks
    m = keepLarge(m, sw, sh);
    m = fillHoles(m, sw, sh);
  }
  const grow = Math.round(o.grow || 0);
  if (grow > 0) m = morph(m, sw, sh, grow, true);
  else if (grow < 0) m = morph(m, sw, sh, -grow, false);
  // Solid inside, soft colour band at the rim, nothing outside
  const inner = morph(m, sw, sh, 1, false);
  const outer = morph(m, sw, sh, 1, true);
  const out = new Float32Array(m.length);
  for (let i = 0; i < m.length; i += 1) out[i] = inner[i] ? 1 : outer[i] ? (own ? alpha[i] : Math.max(alpha[i], m[i] * 0.6)) : 0;
  return { sw, sh, alpha: out, own };
}

// A matte from the AI cut-out: { w, h, matte }. sense (0–100) tightens or loosens the matte's edge;
// grow (working pixels) grows or trims it. Small stray pieces away from the subject are dropped.
export function fromMatte(m, o) {
  // Sensitivity bends the matte: above 50 faint parts count more, below 50 less
  const power = 2 ** ((50 - (o.sense ?? 50)) / 25);
  const hi = new Float32Array(m.matte.length);
  for (let i = 0; i < hi.length; i += 1) hi[i] = m.matte[i] ** power;

  // Working copy for placing letters and for cleaning
  const k = WORK / Math.max(m.w, m.h);
  const sw = Math.max(16, Math.round(m.w * Math.min(1, k)));
  const sh = Math.max(16, Math.round(m.h * Math.min(1, k)));
  const bin = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y += 1) {
    const yy = Math.min(m.h - 1, Math.floor(((y + 0.5) / sh) * m.h));
    for (let x = 0; x < sw; x += 1) bin[y * sw + x] = hi[yy * m.w + Math.min(m.w - 1, Math.floor(((x + 0.5) / sw) * m.w))] > 0.5 ? 1 : 0;
  }
  // The AI leaves out what it can see through, such as the dark inside of a sheer sleeve; those gaps are
  // filled where the subject closes them in on the left, the right and above
  let keep = fillHoles(underArches(keepLarge(bin, sw, sh), sw, sh), sw, sh);
  const grow = Math.round(o.grow || 0);
  if (grow > 0) keep = morph(keep, sw, sh, grow, true);
  else if (grow < 0) keep = morph(keep, sw, sh, -grow, false);
  // A margin around what is kept, so the soft edge survives the clean-up; well inside, the subject is
  // solid, so sheer clothes or a dark patch don't let what is behind show through
  const near = morph(keep, sw, sh, 2, true);
  const inner = morph(keep, sw, sh, 2, false);
  const alpha = new Float32Array(sw * sh);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = keep[i];

  // Full-resolution edge: the bent matte, limited to near what was kept, widened or narrowed with grow
  const out = new Float32Array(hi.length);
  for (let y = 0; y < m.h; y += 1) {
    const yy = Math.min(sh - 1, Math.floor((y / m.h) * sh));
    for (let x = 0; x < m.w; x += 1) {
      const i = y * m.w + x;
      const j = yy * sw + Math.min(sw - 1, Math.floor((x / m.w) * sw));
      if (inner[j]) out[i] = 1;
      else if (grow > 0) out[i] = keep[j] ? Math.max(hi[i], 0.999) : near[j] ? hi[i] : 0;
      else if (grow < 0) out[i] = keep[j] ? hi[i] : 0;
      else out[i] = near[j] ? hi[i] : 0;
    }
  }
  return { sw, sh, alpha, own: false, hi: { w: m.w, h: m.h, alpha: out } };
}

// The cut as a full-size alpha canvas (white where the subject is), softened by `feather` pixels
export function cutCanvas(cut, w, h, feather) {
  const src = cut.hi || { w: cut.sw, h: cut.sh, alpha: cut.alpha };
  const small = document.createElement('canvas');
  small.width = src.w;
  small.height = src.h;
  const sg = small.getContext('2d');
  const img = sg.createImageData(src.w, src.h);
  for (let i = 0; i < src.alpha.length; i += 1) {
    const j = i * 4;
    img.data[j] = 255;
    img.data[j + 1] = 255;
    img.data[j + 2] = 255;
    img.data[j + 3] = Math.round(src.alpha[i] * 255);
  }
  sg.putImageData(img, 0, 0);
  const big = document.createElement('canvas');
  big.width = w;
  big.height = h;
  const g = big.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (feather > 0) g.filter = `blur(${feather}px)`;
  g.drawImage(small, 0, 0, w, h);
  g.filter = 'none';
  return big;
}

// Where the head is, roughly: the thickest round part near the top of the subject, found as the centre
// of the largest circle that fits inside the cut, favouring higher places so the chest does not win.
// A trail, hair or an arm out to one side is thinner than the head, so it does not pull it.
// Returns the centre and the head's size in working pixels, or null.
export function headOf(cut) {
  const { sw, sh, alpha } = cut;
  // Chamfer distance to the outside, in two passes
  const big = sw * sh;
  const d = new Float32Array(big);
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const i = y * sw + x;
      if (alpha[i] <= 0.5) continue;
      if (top < 0) top = y;
      bottom = y;
      d[i] = 1e6;
    }
  }
  if (top < 0 || bottom - top < 8) return null;
  const D = 1.4142;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const i = y * sw + x;
      if (!d[i]) continue;
      let v = d[i];
      v = Math.min(v, x > 0 ? d[i - 1] + 1 : 1, y > 0 ? d[i - sw] + 1 : 1);
      v = Math.min(v, x > 0 && y > 0 ? d[i - sw - 1] + D : 1, x < sw - 1 && y > 0 ? d[i - sw + 1] + D : 1);
      d[i] = v;
    }
  }
  for (let y = sh - 1; y >= 0; y -= 1) {
    for (let x = sw - 1; x >= 0; x -= 1) {
      const i = y * sw + x;
      if (!d[i]) continue;
      let v = d[i];
      v = Math.min(v, x < sw - 1 ? d[i + 1] + 1 : 1, y < sh - 1 ? d[i + sw] + 1 : 1);
      v = Math.min(v, x < sw - 1 && y < sh - 1 ? d[i + sw + 1] + D : 1, x > 0 && y < sh - 1 ? d[i + sw - 1] + D : 1);
      d[i] = v;
    }
  }
  const reach = Math.max(8, Math.round((bottom - top) * 0.45));
  let best = -1;
  let bx = 0;
  let by = 0;
  let br = 0;
  for (let y = top; y <= Math.min(sh - 1, top + reach); y += 1) {
    const lean = 1 - 0.6 * ((y - top) / reach);
    for (let x = 0; x < sw; x += 1) {
      const v = d[y * sw + x];
      if (v * lean > best) {
        best = v * lean;
        bx = x;
        by = y;
        br = v;
      }
    }
  }
  if (best <= 0) return null;
  return { x: bx, y: by, size: br * 2 };
}

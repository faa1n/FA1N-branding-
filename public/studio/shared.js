// FA1N Studio: what both poster styles share. Formats, colours, typefaces, the seeded random numbers, the
// photo fitted to the format, the placeholder field, the grain and a font helper. Plain Canvas 2D.

// ───────────── Artboards and palettes ─────────────

export const ARTBOARDS = [
  { id: 'portrait', name: 'Portrait 3:4', w: 1200, h: 1600 },
  { id: 'square', name: 'Square', w: 1080, h: 1080 },
  { id: 'landscape', name: 'Landscape 16:9', w: 1920, h: 1080 },
  { id: 'story', name: 'Story 9:16', w: 1080, h: 1920 },
  { id: 'poster', name: 'Poster', w: 1400, h: 2000 },
];

// "Original" keeps the photo's shape; its long side is always this.
export const ORIGINAL_LONG_SIDE = 1920;

export const PALETTES = [
  { id: 'white-dark', name: 'Chalk', ground: '#0a0a0a', line: '#d8d8d8', faint: '#555555' },
  { id: 'black-light', name: 'Ink on Paper', ground: '#f0eeea', line: '#111111', faint: '#aaaaaa' },
  { id: 'gold-dark', name: 'Brass', ground: '#111110', line: '#c9a84c', faint: '#5a5540' },
  { id: 'green-dark', name: 'Signal Green', ground: '#080a08', line: '#44cc66', faint: '#1a4a2a' },
];

// Typefaces for the text drawn inside the poster: Telegraf (the site's own, in /fonts), then faces from Google
// Fonts under the SIL Open Font License.
export const FACES = [
  { id: 'telegraf', name: 'Telegraf', family: '"Telegraf"' },
  { id: 'jetbrains', name: 'JetBrains', family: '"JetBrains Mono"' },
  { id: 'inter', name: 'Inter', family: '"Inter"' },
  { id: 'grotesk', name: 'Grotesk', family: '"Space Grotesk"' },
  { id: 'mono', name: 'Mono', family: '"IBM Plex Mono"' },
  { id: 'playfair', name: 'Playfair', family: '"Playfair Display"' },
  { id: 'serif', name: 'Serif', family: '"Instrument Serif"' },
];

export const faceOf = (id) => FACES.find((f) => f.id === id) || FACES[0];
export const paletteOf = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

// ───────────── Seeded random numbers (mulberry32) ─────────────

export function seeded(seed) {
  let a = (Math.floor(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────── The photo, fitted to the artboard ─────────────

// The photo scaled to cover the whole artboard, centred, on its own canvas. Every later step reads this
// one copy, so the photo is resampled once per size, not on every redraw.
export function coverCanvas(source, w, h) {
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

// ───────────── Placeholder ─────────────

// Until a photo is chosen, the Studio works on a field drawn here: a warm dark ground, a few soft pools of
// light and some faint translucent planes, so both styles have edges and corners to read.
export function fieldCanvas(w, h, seed = 7) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const rand = seeded(seed);
  const base = g.createRadialGradient(w * 0.56, h * 0.4, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.62);
  base.addColorStop(0, '#3b3833');
  base.addColorStop(0.55, '#1b1a18');
  base.addColorStop(1, '#0a0a0a');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i += 1) {
    const x = w * (0.2 + rand() * 0.6);
    const y = h * (0.2 + rand() * 0.6);
    const r = Math.min(w, h) * (0.15 + rand() * 0.3);
    const pool = g.createRadialGradient(x, y, 0, x, y, r);
    pool.addColorStop(0, `rgba(236, 226, 208, ${0.08 + rand() * 0.12})`);
    pool.addColorStop(1, 'rgba(236, 226, 208, 0)');
    g.fillStyle = pool;
    g.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 12; i += 1) {
    const cx = w * rand();
    const cy = h * rand();
    const size = Math.min(w, h) * (0.08 + rand() * 0.2);
    const sides = 3 + Math.floor(rand() * 2);
    const turn = rand() * Math.PI * 2;
    g.beginPath();
    for (let k = 0; k < sides; k += 1) {
      const a = turn + (k / sides) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const d = size * (0.65 + rand() * 0.4);
      g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
    g.closePath();
    g.fillStyle = `rgba(230, 220, 200, ${0.04 + rand() * 0.1})`;
    g.fill();
  }
  return c;
}

// ───────────── Grain ─────────────

// The default texture: dark film grain with sparse bright specks of dust, made here rather than shipped
// as an image. Laid over the poster with a screen blend, the dark grain barely lifts the shadows and the
// specks catch the light. Half transparent, so the Texture Opacity slider has room at the top.
export function grainTile(size = 512, seed = 2024) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rand = seeded(seed);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    // Exponential grain: most pixels near black (median about 14), a long tail of brighter ones
    let v = Math.min(255, -Math.log(1 - rand() * 0.9999) * 20);
    if (rand() < 0.0015) v = 160 + rand() * 80; // a speck of dust
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 128;
  }
  g.putImageData(img, 0, 0);
  c.tile = true;
  return c;
}

// ───────────── Small drawing helpers ─────────────

export const font = (size, face, weight = 400) => `${weight} ${size}px ${faceOf(face).family}, system-ui, sans-serif`;
export const MONO = '"JetBrains Mono", ui-monospace, monospace';

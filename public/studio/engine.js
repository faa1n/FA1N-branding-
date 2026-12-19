// FA1N Studio engine: draws the poster in any of its styles on a 2D canvas.
// Ground, photo, mosaic squares, then the style's overlay (classic.js, fa1n.js or calligraphy.js), corner notes and grain.

import { drawClassic } from './classic.js';
import { drawFa1n } from './fa1n.js';
import { drawCalligraphy, showCut } from './calligraphy.js';
import { font, paletteOf } from './shared.js';

export * from './shared.js';
export { readGrid, pickPoints, linkPoints } from './classic.js';
export { readSignal, findNodes, meshOf, dialOf } from './fa1n.js';
export { placeDesign } from './calligraphy.js';
export { findSubject, cutCanvas } from './subject.js';

const round = (v) => Math.round(v);
const coord = (p) => `${round(p.x)},${round(p.y)}`;

// Square zones of mosaic: each block takes the average colour of the photo under it.
function drawZones(g, cover, zones, s, pal, alpha) {
  if (!zones.length) return;
  const w = cover.width;
  const h = cover.height;
  const src = cover.getContext('2d', { willReadFrequently: true });
  const block = Math.max(2, s.pixelSize);
  for (const z of zones) {
    const x0 = Math.max(0, Math.floor(z.x - s.pixelRadius));
    const y0 = Math.max(0, Math.floor(z.y - s.pixelRadius));
    const x1 = Math.min(w, Math.ceil(z.x + s.pixelRadius));
    const y1 = Math.min(h, Math.ceil(z.y + s.pixelRadius));
    if (x1 <= x0 || y1 <= y0) continue;
    const { data } = src.getImageData(x0, y0, x1 - x0, y1 - y0);
    const zw = x1 - x0;
    g.globalAlpha = alpha;
    for (let by = 0; by < y1 - y0; by += block) {
      for (let bx = 0; bx < zw; bx += block) {
        let r = 0;
        let gr = 0;
        let b = 0;
        let n = 0;
        const ex = Math.min(zw, bx + block);
        const ey = Math.min(y1 - y0, by + block);
        for (let y = by; y < ey; y += 2) {
          for (let x = bx; x < ex; x += 2) {
            const i = (y * zw + x) * 4;
            r += data[i];
            gr += data[i + 1];
            b += data[i + 2];
            n += 1;
          }
        }
        if (!n) continue;
        g.fillStyle = `rgb(${round(r / n)},${round(gr / n)},${round(b / n)})`;
        g.fillRect(x0 + bx, y0 + by, ex - bx, ey - by);
      }
    }
    if (s.pixelStroke) {
      g.globalAlpha = 0.4 * s.overlayOpacity;
      g.strokeStyle = pal.line;
      g.lineWidth = 1;
      g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
      g.globalAlpha = 0.8 * s.overlayOpacity;
      g.fillStyle = pal.line;
      g.font = font(s.labelSize, s.font);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(coord(z), z.x, z.y);
    }
  }
  g.globalAlpha = 1;
}

function drawCorners(g, w, h, s, pal) {
  const pad = 40;
  const size = s.frameTextSize;
  g.font = font(size, s.font, 500);
  g.fillStyle = pal.line;
  g.globalAlpha = s.overlayOpacity;
  const put = (text, x, y, align, base) => {
    if (!text) return;
    g.textAlign = align;
    g.textBaseline = base;
    g.fillText(text, x, y);
  };
  put(s.cornerTL, pad, pad, 'left', 'top');
  put(s.cornerTR, w - pad, pad, 'right', 'top');
  put(s.cornerBL, pad, h - pad, 'left', 'bottom');
  put(s.cornerBR, w - pad, h - pad, 'right', 'bottom');
  g.globalAlpha = 1;
}

// Everything, in order, on `canvas` at the format's full size.
//   scene: { style, w, h, cover, texture, points, pairs, nodes, mesh, cutMask, design, designAt, designBack, zones, palette, textureOpacity, settings }
export function draw(canvas, scene) {
  const { w, h, settings: s } = scene;
  const pal = paletteOf(scene.palette);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.setLineDash([]);
  g.fillStyle = pal.ground;
  g.fillRect(0, 0, w, h);

  if (scene.cover) {
    g.globalAlpha = s.imageOpacity;
    g.drawImage(scene.cover, 0, 0);
    g.globalAlpha = 1;
    drawZones(g, scene.cover, scene.zones, s, pal, s.imageOpacity);
  }
  if (scene.style === 'fa1n') drawFa1n(g, w, h, scene, pal);
  else if (scene.style === 'calligraphy') {
    drawCalligraphy(g, w, h, scene, pal);
    if (s.cShowCut) showCut(g, w, h, scene, pal);
  }
  else drawClassic(g, w, h, scene, pal);
  drawCorners(g, w, h, s, pal);

  if (scene.texture && scene.textureOpacity > 0) {
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = scene.textureOpacity;
    if (scene.texture.tile) {
      g.fillStyle = g.createPattern(scene.texture, 'repeat');
      g.fillRect(0, 0, w, h);
    } else g.drawImage(scene.texture, 0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
}

// FA1N Studio, Calligraphy style: a finished calligraphy piece behind the person in the photo.
//
// Two designs (public/presets/designs/), each a light piece on a clear ground with an optional faint
// background calligraphy laid over the whole poster. The piece stands behind the person, centred on the
// head; the person is cut out (cutout.js, subject.js) and drawn again on top, so the piece passes behind.
//
// Sizes are given for a 1200 px short edge and scale with the canvas. Plain Canvas 2D.

let layer = null;
function layerOf(w, h) {
  if (!layer) layer = document.createElement('canvas');
  if (layer.width !== w) layer.width = w;
  if (layer.height !== h) layer.height = h;
  const g = layer.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.shadowColor = 'transparent';
  g.clearRect(0, 0, w, h);
  return g;
}

// ───────────── Design ─────────────

// Where a design sits and how big it is, before their own moves (Across, Up and down) are added.
// It always stands behind the person, centred on the head, and fills most of the poster's height,
// kept inside the poster where it fits. Without a person it is centred.
export function placeDesign(w, h, s, img, head) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const fit = Math.min((0.88 * h) / ih, (0.9 * w) / iw) * s.cDesignSize;
  const dw = iw * fit;
  const dh = ih * fit;
  if (!head) return { x: w / 2, y: h / 2, dw, dh };
  const keep = (v, size, side) => (size >= side ? side / 2 : Math.min(side - size / 2, Math.max(size / 2, v)));
  return { x: keep(head.x, dw, w), y: keep(head.y, dh, h), dw, dh };
}

// A picture laid on the poster in the design's colour: as made, or filled with the palette's line colour
function lay(g, w, h, s, pal, put) {
  if (s.cDesignInk !== 'ink') {
    put(g);
    return;
  }
  const lg = layerOf(w, h);
  put(lg);
  lg.setTransform(1, 0, 0, 1, 0, 0);
  lg.globalCompositeOperation = 'source-in';
  lg.fillStyle = pal.line;
  lg.fillRect(0, 0, w, h);
  lg.globalCompositeOperation = 'source-over';
  g.drawImage(layer, 0, 0);
}

function drawDesign(g, w, h, scene, s, pal) {
  // The design's own background calligraphy, if it has one: faint, over the whole poster
  const back = scene.designBack;
  if (back && s.cBack > 0) {
    const bw = back.naturalWidth || back.width;
    const bh = back.naturalHeight || back.height;
    const k = Math.max(w / bw, h / bh);
    g.save();
    g.globalAlpha = s.cBack;
    lay(g, w, h, s, pal, (c) => c.drawImage(back, (w - bw * k) / 2, (h - bh * k) / 2, bw * k, bh * k));
    g.restore();
  }
  const img = scene.design;
  const at = scene.designAt;
  if (!img || !at) return;
  const x = at.x + (s.cDesignX / 100) * w;
  const y = at.y + (s.cDesignY / 100) * h;
  const turn = (s.cDesignTurn * Math.PI) / 180;
  g.save();
  g.globalAlpha = s.cOpacity;
  lay(g, w, h, s, pal, (c) => {
    c.translate(x, y);
    c.rotate(turn);
    c.drawImage(img, -at.dw / 2, -at.dh / 2, at.dw, at.dh);
  });
  g.restore();
}

// Everything Calligraphy draws over the photo.
export function drawCalligraphy(g, w, h, scene, pal) {
  // Until the person is found the photo stays as it is, so the design never shows in a passing place
  if (!scene.ready) return;
  const s = scene.settings;
  const k = Math.min(w, h) / 1200;

  // The photo darkened behind the design, if they ask
  if (s.cDesignDim > 0) {
    g.save();
    g.globalAlpha = s.cDesignDim;
    g.fillStyle = pal.ground;
    g.fillRect(0, 0, w, h);
    g.restore();
  }
  drawDesign(g, w, h, scene, s, pal);

  // The cut-out subject goes back on top, solid, looking just as it does in the photo layer (the photo
  // over the ground at the photo's opacity), with a soft shadow that lifts it off the design
  if (scene.cutMask && scene.cover) {
    const lg = layerOf(w, h);
    lg.fillStyle = pal.ground;
    lg.fillRect(0, 0, w, h);
    lg.globalAlpha = s.imageOpacity;
    lg.drawImage(scene.cover, 0, 0);
    lg.globalAlpha = 1;
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(scene.cutMask, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    g.save();
    if (s.cLift > 0) {
      g.shadowColor = `rgba(0,0,0,${(0.85 * s.cLift).toFixed(3)})`;
      g.shadowBlur = 40 * k * s.cLift;
      g.shadowOffsetY = 6 * k * s.cLift;
    }
    g.drawImage(layer, 0, 0);
    g.restore();
  }
}

// While tuning the cut: everything outside it is tinted so the subject's outline is plain to see
export function showCut(g, w, h, scene) {
  if (!scene.cutMask) return;
  const lg = layerOf(w, h);
  lg.fillStyle = '#e0245e';
  lg.fillRect(0, 0, w, h);
  lg.globalCompositeOperation = 'destination-out';
  lg.drawImage(scene.cutMask, 0, 0);
  lg.globalCompositeOperation = 'source-over';
  g.save();
  g.globalAlpha = 0.55;
  g.drawImage(layer, 0, 0);
  g.restore();
}

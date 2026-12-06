// Uploaded images are checked by their bytes, never by their name or the browser's claim:
// only real PNG, JPEG and WebP files get in, and their pixel size is read from the file itself.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { newId } from './util.js';

export const UPLOADS_DIR = path.join(config.dataDir, 'uploads');

const TYPES = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

function pngInfo(b) {
  if (b.length < 24) return null;
  if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  if (b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function jpegInfo(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let off = 2;
  while (off + 9 < b.length) {
    if (b[off] !== 0xff) {
      off += 1;
      continue;
    }
    const marker = b[off + 1];
    if (marker === 0xff) {
      off += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      off += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const len = b.readUInt16BE(off + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { type: 'jpeg', height: b.readUInt16BE(off + 5), width: b.readUInt16BE(off + 7) };
    off += 2 + len;
  }
  return null;
}

function webpInfo(b) {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return { type: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = b.readUInt32LE(21);
    return { type: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    return { type: 'webp', width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  return null;
}

export function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  const info = pngInfo(buffer) || jpegInfo(buffer) || webpInfo(buffer);
  if (!info || !info.width || !info.height) return null;
  return { ...info, ...TYPES[info.type] };
}

// Same picture, smaller copy: the aspect ratio has to match within 2% (rounding of small thumbnails).
export function sameShape(a, b) {
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  return Math.abs(ra - rb) / ra < 0.02 || Math.abs(b.width / ra - b.height) <= 2;
}

export function storeImage(folder, buffer, info, label) {
  const key = `${folder}/${newId(10)}-${label}.${info.ext}`;
  const file = path.join(UPLOADS_DIR, key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer, { flag: 'wx' });
  return key;
}

export function removeImage(key) {
  if (!key) return;
  const file = path.join(UPLOADS_DIR, key);
  if (!file.startsWith(UPLOADS_DIR + path.sep)) return;
  fs.rm(file, { force: true }, () => {
    // Drop the folder too once it is empty.
    fs.rmdir(path.dirname(file), () => {});
  });
}

export function mediaUrl(key) {
  return key ? `/media/${key}` : null;
}

export function mediaPath(key) {
  const file = path.join(UPLOADS_DIR, key);
  return file.startsWith(UPLOADS_DIR + path.sep) ? file : null;
}

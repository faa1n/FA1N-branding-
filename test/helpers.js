import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

// Builds a real PNG of any size (solid colour), so uploads go through the same checks as in the browser.
export function makePng(width, height, rgb = [200, 120, 60]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function tempDataDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'fa1n-test-'));
}

// A tiny cookie-keeping client for one browser.
export function client(base) {
  let cookie = '';
  const remember = (res) => {
    const set = res.headers.getSetCookie?.() || [];
    for (const line of set) {
      const [pair] = line.split(';');
      const [name, value] = pair.split('=');
      if (!value) cookie = '';
      else cookie = `${name}=${value}`;
    }
  };
  async function call(method, url, { json, form, headers = {}, raw = false, origin = true } = {}) {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (origin) {
      h.origin = base;
      h['x-requested-with'] = 'fa1n';
    }
    let body;
    if (json !== undefined) {
      h['content-type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      body = form;
    }
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    remember(res);
    if (raw) return res;
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }
  return {
    get: (url, o) => call('GET', url, o),
    post: (url, o) => call('POST', url, o),
    patch: (url, o) => call('PATCH', url, o),
    put: (url, o) => call('PUT', url, o),
    del: (url, o) => call('DELETE', url, o),
    get cookie() {
      return cookie;
    },
    set cookie(v) {
      cookie = v;
    },
  };
}

export function workForm({ w = 400, h = 500, title = 'Test poster', caption = '', visibility = 'public', pin = false, small = false } = {}) {
  const form = new FormData();
  form.append('title', title);
  form.append('caption', caption);
  form.append('visibility', visibility);
  form.append('tone', '#334455');
  if (pin) form.append('pin', 'true');
  form.append('original', new Blob([makePng(w, h)], { type: 'image/png' }), 'poster.png');
  form.append('display', new Blob([makePng(Math.round(w / 2), Math.round(h / 2))], { type: 'image/png' }), 'display.png');
  form.append('thumb', new Blob([makePng(Math.round(w / 4), Math.round(h / 4))], { type: 'image/png' }), 'thumb.png');
  if (small) form.append('small', new Blob([makePng(Math.round(w / 8), Math.round(h / 8))], { type: 'image/png' }), 'small.png');
  return form;
}

// Social links on a profile. People type a handle or paste a whole address; only the handle is stored,
// and the address is always rebuilt from it, so a profile can never link anywhere but the network itself.

export const NETWORKS = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], handle: /^[A-Za-z0-9._]{1,30}$/, url: (h) => `https://www.instagram.com/${h}/` },
  { key: 'behance', label: 'Behance', hosts: ['behance.net'], handle: /^[A-Za-z0-9_-]{1,40}$/, url: (h) => `https://www.behance.net/${h}` },
  { key: 'dribbble', label: 'Dribbble', hosts: ['dribbble.com'], handle: /^[A-Za-z0-9_-]{1,40}$/, url: (h) => `https://dribbble.com/${h}` },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], handle: /^[A-Za-z0-9_]{1,15}$/, url: (h) => `https://x.com/${h}` },
  { key: 'linkedin', label: 'LinkedIn', hosts: ['linkedin.com'], path: 'in', handle: /^[A-Za-z0-9_-]{3,100}$/, url: (h) => `https://www.linkedin.com/in/${h}` },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], at: true, handle: /^[A-Za-z0-9._]{2,24}$/, url: (h) => `https://www.tiktok.com/@${h}` },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com'], at: true, handle: /^[A-Za-z0-9._-]{3,30}$/, url: (h) => `https://www.youtube.com/@${h}` },
];

const byKey = new Map(NETWORKS.map((n) => [n.key, n]));

// Turns what someone typed into a bare handle. Returns '' for empty, null when it is not a valid handle.
function toHandle(network, value) {
  let v = String(value ?? '').trim();
  if (!v) return '';
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
    if (!network.hosts.includes(host)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (network.path) {
      if (parts[0] !== network.path) return null;
      parts.shift();
    }
    v = parts[0] || '';
  }
  v = v.replace(/^@/, '');
  try {
    v = decodeURIComponent(v);
  } catch {
    return null;
  }
  return network.handle.test(v) ? v : null;
}

// Checks every network in `input`. Returns { links, errors } where errors is keyed like the form fields.
export function cleanLinks(input) {
  const links = {};
  const errors = {};
  const source = input && typeof input === 'object' ? input : {};
  for (const network of NETWORKS) {
    if (!(network.key in source)) continue;
    const handle = toHandle(network, source[network.key]);
    if (handle === null) errors[`link-${network.key}`] = `That does not look like your ${network.label} handle or the address of your page.`;
    else if (handle) links[network.key] = handle;
  }
  return { links, errors };
}

export function parseLinks(json) {
  try {
    const value = JSON.parse(json || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

// What a profile shows, in a fixed order.
export function linkList(json) {
  const stored = parseLinks(json);
  return NETWORKS.filter((n) => typeof stored[n.key] === 'string' && n.handle.test(stored[n.key])).map((n) => ({
    network: n.key,
    label: n.label,
    handle: stored[n.key],
    url: n.url(stored[n.key]),
  }));
}

export const networkByKey = (key) => byKey.get(key);

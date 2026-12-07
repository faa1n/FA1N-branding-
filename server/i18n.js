// Which language a visitor reads, and Arabic for text the server writes itself (page titles, the HTML of
// each page, e-mails, the Google sign-in window). The words live in public/platform/i18n/ar.js, shared with
// the browser.
import { arCount, nouns, patterns, words } from '../public/platform/i18n/ar.js';
import { parseCookies } from './util.js';

export const LANGS = ['en', 'ar'];
export const LANG_COOKIE = 'fa1n_lang';

// A choice the person made (the cookie) wins; otherwise the browser's own language list decides.
export function pickLang(req) {
  const saved = parseCookies(req.headers.cookie)[LANG_COOKIE];
  if (LANGS.includes(saved)) return saved;
  return langFromHeader(req.headers['accept-language']);
}

export function langFromHeader(header) {
  const ranked = String(header || '')
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().toLowerCase().split(';');
      const q = Number((params.find((p) => p.trim().startsWith('q=')) || 'q=1').trim().slice(2));
      return { tag, q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { tag } of ranked) {
    if (tag.startsWith('ar')) return 'ar';
    if (tag.startsWith('en')) return 'en';
  }
  return 'en';
}

function translateText(text) {
  const key = text.replace(/\s+/g, ' ').trim();
  if (!key || !/[A-Za-z]/.test(key)) return null;
  if (words[key] !== undefined) return words[key];
  for (const [re, fn] of patterns) {
    const m = key.match(re);
    if (m) return fn(...m.slice(1));
  }
  return null;
}

// tr(lang, 'Hi {name}', { name }) → the text in that language, with {name} filled in.
export function tr(lang, text, vars = null) {
  let out = (lang === 'ar' && translateText(text)) || text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
  return out;
}

export const countOf = (lang, n, one, many) =>
  lang === 'ar' && nouns[one] ? arCount(n, nouns[one]) : `${n} ${Number(n) === 1 ? one : many}`;

const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&times;/g, '×')
    .replace(/&amp;/g, '&');
const encode = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = (s) => encode(s).replace(/"/g, '&quot;');

// The Arabic HTML of a page: <html lang dir>, then every text and label in the markup. Scripts, styles and
// anything inside translate="no" stay as they are.
export function translateHtml(html) {
  let out = html.replace(/<html lang="en"/, '<html lang="ar" dir="rtl"');
  const parts = out.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->)/i);
  out = parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part
        .replace(/>([^<>]+)</g, (m, text) => {
          const ar = translateText(decode(text));
          if (ar === null) return m;
          const lead = /^\s/.test(text) ? text.match(/^\s+/)[0] : '';
          const trail = /\s$/.test(text) ? text.match(/\s+$/)[0] : '';
          return `>${lead}${encode(ar)}${trail}<`;
        })
        .replace(/\s(aria-label|placeholder|title)="([^"]*)"/g, (m, name, value) => {
          const ar = translateText(decode(value));
          return ar === null ? m : ` ${name}="${encodeAttr(ar)}"`;
        });
    })
    .join('');
  return out;
}

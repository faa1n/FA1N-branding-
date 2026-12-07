// The site's language. The server picks it (a saved choice, or the browser's language) and writes it on
// <html lang dir>; the page is then translated as it is drawn:
//   - text on the server's HTML is already in Arabic when it arrives (server/i18n.js);
//   - everything drawn later (by these scripts, by the Studio, messages from the server) is translated here
//     the moment it enters the page, before the browser paints it.
// Text people write themselves sits in translate="no" and is left alone.
import { arCount, blocks, contexts, nouns, patterns, words } from './i18n/ar.js';

export const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
export const isAr = lang === 'ar';
// Dates and numbers in Arabic, with the digits used everywhere else on the site (0–9).
export const locale = isAr ? 'ar-u-nu-latn' : 'en';

const squash = (s) => s.replace(/\s+/g, ' ').trim();

export function translateText(text, el = null) {
  const key = squash(text);
  if (!key || !/[A-Za-z]/.test(key)) return null;
  if (el) {
    for (const [selector, table] of contexts) if (table[key] !== undefined && el.closest(selector)) return table[key];
  }
  if (words[key] !== undefined) return words[key];
  for (const [re, fn] of patterns) {
    const m = key.match(re);
    if (m) return fn(...m.slice(1));
  }
  return null;
}

// t('Some English', { name }) for text built in code: Arabic when the page is Arabic, else the English,
// with {name} filled in either way.
export function t(text, vars = null) {
  let out = (isAr && translateText(text)) || text;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
  return out;
}

// "3 works" in the page's language.
export function countOf(n, one, many, shown = String(n)) {
  if (isAr && nouns[one]) return arCount(shown, nouns[one]);
  return `${shown} ${Number(n) === 1 ? one : many}`;
}

const ATTRS = ['aria-label', 'placeholder', 'title', 'data-size'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);

function leftAlone(el) {
  return !el || SKIP.has(el.nodeName) || el.closest('[translate="no"]');
}

// What we wrote into a text node, and the English it held before, so a later change by the page (React
// putting a new count into one piece of a sentence) can be told apart from our own writes.
const written = new WeakMap();
const original = new WeakMap();
const englishOf = (c) => (written.has(c) && written.get(c) === c.nodeValue ? original.get(c) : c.nodeValue);
function write(c, v) {
  if (c.nodeValue === v) return;
  original.set(c, englishOf(c));
  written.set(c, v);
  c.nodeValue = v;
}

function doText(node) {
  const el = node.parentElement;
  if (leftAlone(el)) return;
  if (written.has(node) && written.get(node) === node.nodeValue) return; // our own write
  // A sentence split over several text pieces of one element.
  if (el.childNodes.length > 1) {
    const texts = [...el.childNodes].filter((c) => c.nodeType === Node.TEXT_NODE);
    const whole = squash(texts.map(englishOf).join(''));
    for (const [re, fn] of blocks) {
      const m = whole.match(re);
      if (!m) continue;
      const ar = fn(...m.slice(1));
      texts.forEach((c, i) => write(c, i === 0 ? ar : ''));
      return;
    }
  }
  const value = node.nodeValue;
  const ar = translateText(value, el);
  if (ar === null) return;
  const lead = /^\s/.test(value) ? ' ' : '';
  const trail = /\s$/.test(value) ? ' ' : '';
  write(node, ar ? lead + ar + trail : ar);
}

function doAttrs(el) {
  // A text box's own text is the person's, but its placeholder and label are ours.
  if (!el || (el.nodeName !== 'TEXTAREA' && SKIP.has(el.nodeName)) || el.closest('[translate="no"]')) return;
  for (const name of ATTRS) {
    const v = el.getAttribute(name);
    if (!v) continue;
    const ar = translateText(v, el);
    if (ar !== null && ar !== v) el.setAttribute(name, ar);
  }
  // Buttons drawn as <input type="button" value="…">.
  if (el.nodeName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) {
    const ar = translateText(el.value, el);
    if (ar !== null && ar !== el.value) el.value = ar;
  }
  // A <select>'s options are text too, but its chosen value stays English for the app.
}

export function translateTree(root) {
  if (!isAr || !root) return;
  if (root.nodeType === Node.TEXT_NODE) return doText(root);
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) {
    doAttrs(root);
    if (leftAlone(root)) return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.nodeType === Node.ELEMENT_NODE && n.nodeName === 'TEXTAREA') doAttrs(n);
      if (n.nodeType === Node.ELEMENT_NODE && (SKIP.has(n.nodeName) || n.getAttribute('translate') === 'no')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n);
    else doAttrs(n);
  }
}

let started = false;
export function startTranslating() {
  if (!isAr || started) return;
  started = true;
  translateTree(document.documentElement);
  // Runs before the browser paints, so English never shows.
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') doAttrs(r.target);
      else r.addedNodes.forEach((n) => translateTree(n));
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

// Change language: remembered in a cookie for a year (and on the account, for e-mails), then the page reloads.
export async function setLang(next, { save } = {}) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `fa1n_lang=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  try {
    await save?.(next);
  } catch {
    /* the cookie is enough for this browser */
  }
  location.reload();
}

startTranslating();

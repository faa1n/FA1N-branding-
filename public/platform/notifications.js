// Notifications: who followed you and who appreciated which work, newest first.
// Several people doing the same thing to the same work in the same period read as one line
// ("Layla and 3 others appreciated “Dune”"). Opening the page marks everything as read.
import { $, api, avatar, getMe, h, icon, initPage, plural, raw, revealImages, setMe, site, t, timeAgo, toast } from './core.js';

initPage();

const root = $('#notifications');
const DAY = 24 * 3600 * 1000;

let items = [];
let cursor = null;
let loading = false;
let fresh = 0; // how many were unread when the page opened

// Today, this week, earlier: grouping never reaches across these, so an old appreciation
// does not get folded into today's line.
function period(iso) {
  const age = Date.now() - new Date(iso).getTime();
  if (age < DAY) return 'today';
  if (age < 7 * DAY) return 'week';
  return 'earlier';
}
const PERIODS = [
  ['today', 'Today'],
  ['week', 'This week'],
  ['earlier', 'Earlier'],
];

function groups() {
  const out = [];
  const byKey = new Map();
  for (const n of items) {
    const key = `${period(n.createdAt)}:${n.type}:${n.work?.id || ''}`;
    let g = byKey.get(key);
    if (!g) {
      g = { key, period: period(n.createdAt), type: n.type, work: n.work, createdAt: n.createdAt, unread: false, actors: [] };
      byKey.set(key, g);
      out.push(g);
    }
    if (!n.read) g.unread = true;
    if (!g.actors.some((a) => a.id === n.actor.id)) g.actors.push(n.actor);
  }
  return out;
}

const who = (a) => h`<a href="/@${a.username}" translate="no">${a.displayName}</a>`;

// Sentences are translated whole, with the names and the work's title (already escaped HTML) put in after.
const say = (text, vars) => raw(t(text, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, String(v)]))));

function names(actors) {
  const [a, b] = actors;
  if (actors.length === 1) return who(a);
  if (actors.length === 2) return say('{a} and {b}', { a: who(a), b: who(b) });
  return say('{a} and {others}', { a: who(a), others: plural(actors.length - 1, 'other', 'others') });
}

function line(g) {
  if (g.type === 'follow') return say('{who} started following you.', { who: names(g.actors) });
  if (g.type === 'like') {
    return say('{who} appreciated {work}.', { who: names(g.actors), work: h`<a href="${g.work.url}" translate="no">“${g.work.title}”</a>` });
  }
  return say('{who} did something new.', { who: names(g.actors) });
}

function row(g, i) {
  const faces = g.actors.slice(0, 3);
  return h`
    <li class="fx-note${g.unread ? ' is-new' : ''}" style="--i:${Math.min(i, 12)}">
      <span class="fx-note__faces${faces.length > 1 ? ' is-many' : ''}" aria-hidden="true">${faces.map((a) => avatar(a, 'sm'))}</span>
      <p class="fx-note__text">${line(g)}<time datetime="${g.createdAt}">${timeAgo(g.createdAt)}</time></p>
      ${g.type === 'like' && g.work
        ? h`<a class="fx-note__art" href="${g.work.url}" tabindex="-1" aria-hidden="true" style="--tone:${g.work.tone || '#1C1C1E'}">
            <img src="${g.work.thumb}" alt="" loading="lazy" decoding="async" width="${g.work.width}" height="${g.work.height}"></a>`
        : g.type === 'follow'
          ? h`<a class="fx-note__go" href="/@${g.actors[0].username}" tabindex="-1" aria-hidden="true">${icon.user()}</a>`
          : ''}
      ${g.unread ? h`<span class="fx-sr">New.</span>` : ''}
    </li>`;
}

function empty() {
  return h`
    <div class="fx-empty">
      <div class="fx-empty__mark" aria-hidden="true"></div>
      <h3>Nothing yet.</h3>
      <p>When someone follows you or appreciates one of your works, it shows up here.</p>
      <a class="fx-btn" href="/explore">See what others made</a>
    </div>`;
}

function render() {
  const all = groups();
  root.innerHTML = String(h`
    <div class="fx-notes">
      <header class="fx-mod__head">
        <div>
          <p class="fx-eyebrow">Your account</p>
          <h1 class="fx-title">Notifications</h1>
        </div>
        <a class="fx-btn fx-btn--sm fx-btn--quiet" href="/settings#notifications">${icon.settings()}E-mail settings</a>
      </header>
      ${fresh ? h`<p class="fx-hint" role="status">${fresh === 1 ? 'One new since you last looked.' : `${fresh} new since you last looked.`}</p>` : ''}
      ${all.length
        ? PERIODS.map(([key, label]) => {
            const list = all.filter((g) => g.period === key);
            if (!list.length) return '';
            return h`<section class="fx-notes__period" aria-label="${label}">
              <p class="fx-section-label">${label}</p>
              <ol class="fx-notes__list">${list.map((g, i) => row(g, i))}</ol>
            </section>`;
          })
        : empty()}
      ${cursor ? h`<button class="fx-btn fx-btn--quiet fx-notes__more" type="button" data-more>Show older</button>` : ''}
    </div>`);
  revealImages(root);
  $('[data-more]', root)?.addEventListener('click', load);
}

async function load() {
  if (loading) return;
  loading = true;
  const button = $('[data-more]', root);
  if (button) button.disabled = true;
  try {
    const data = await api('GET', `/me/notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
    const first = items.length === 0;
    if (first) fresh = data.unread;
    items = items.concat(data.items);
    cursor = data.nextCursor;
    render();
    if (first) root.querySelector('.fx-notes')?.classList.add('is-first');
    // Seen now: clear the count everywhere (the highlight stays on this page until it is opened again).
    if (data.unread > 0) {
      await api('POST', '/me/notifications/read');
      const me = getMe();
      if (me) setMe({ ...me, unreadNotifications: 0 });
    }
  } catch (err) {
    if (button) button.disabled = false;
    toast(err.message);
  } finally {
    loading = false;
  }
}

document.title = `Notifications · ${site.name}`;
root.innerHTML = String(h`<div class="fx-notes" aria-busy="true"><p class="fx-hint">Loading…</p></div>`);
load();

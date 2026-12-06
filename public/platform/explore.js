import { $, $$, api, getMe, h, icon, initPage, pager, signInUrl, skeletonTiles, tile } from './core.js';

initPage();

const grid = $('#grid');
const more = $('#more');
const tabs = $$('[data-sort]');
const SORTS = ['latest', 'top', 'following'];

let sort = new URLSearchParams(location.search).get('sort');
if (!SORTS.includes(sort)) sort = 'latest';

function emptyState() {
  const copy = {
    latest: h`<h3>Nothing on the wall yet.</h3><p>Be the first: make a poster from one of your photos and publish it.</p>
      <a class="fx-btn fx-btn--primary" href="/">Open the Studio</a>`,
    top: h`<h3>No appreciations yet.</h3><p>When people appreciate a work, it rises here.</p>
      <a class="fx-btn" href="/explore">See the latest</a>`,
    following: h`<h3>Your wall is quiet.</h3><p>Follow people from their profiles, and their new works will hang here.</p>
      <a class="fx-btn" href="/explore">Find people in Latest</a>`,
  }[sort];
  grid.innerHTML = String(h`<div class="fx-empty" style="grid-column:1/-1"><div class="fx-empty__mark" aria-hidden="true"></div>${copy}</div>`);
}

const list = pager({
  grid,
  more,
  autostart: false,
  load: (cursor) => api('GET', `/explore?sort=${sort}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
  render: (work, i) => tile(work, i, { showAuthor: true }),
  empty: emptyState,
});

function select(next, { push = true } = {}) {
  sort = next;
  tabs.forEach((t) => {
    const on = t.dataset.sort === next;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  if (push) history.replaceState(null, '', next === 'latest' ? '/explore' : `/explore?sort=${next}`);

  if (next === 'following' && !getMe()) {
    list.stop();
    grid.innerHTML = String(h`<div class="fx-empty" style="grid-column:1/-1"><div class="fx-empty__mark" aria-hidden="true"></div>
      <h3>Follow the people you like.</h3><p>Sign in, follow makers from their profiles, and their new works collect here.</p>
      <a class="fx-btn fx-btn--primary" href="${signInUrl('/explore?sort=following')}">Sign in ${icon.arrow()}</a></div>`);
    return;
  }
  grid.innerHTML = String(skeletonTiles(8));
  list.reset();
}

tabs.forEach((t) => t.addEventListener('click', () => select(t.dataset.sort)));
$('[role="tablist"]').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = SORTS.indexOf(sort);
  const n = SORTS[(i + (e.key === 'ArrowRight' ? 1 : SORTS.length - 1)) % SORTS.length];
  select(n);
  tabs.find((t) => t.dataset.sort === n).focus();
});

select(sort, { push: false });

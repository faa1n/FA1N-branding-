import { $, $$, SMALL_SIDE, api, avatar, copyWidth, getMe, h, icon, initPage, pager, revealImages, signInUrl, site } from './core.js';

initPage();

const grid = $('#grid');
const more = $('#more');
const tabs = $$('[data-sort]');
const SORTS = ['latest', 'top', 'following'];

let sort = new URLSearchParams(location.search).get('sort');
if (!SORTS.includes(sort)) sort = 'latest';

// ───────────── The wall: masonry, like Pinterest ─────────────
// Every poster keeps its own shape. Columns are filled in order, each new work going to the shortest column,
// so the reading order stays newest-first and nothing jumps when the next page arrives at the bottom.

const columnsFor = () => (innerWidth >= 1200 ? 4 : innerWidth >= 820 ? 3 : 2);

function pinImage(work) {
  const { small, thumb } = work.images;
  const alt = work.title;
  if (!small) return h`<img src="${thumb}" alt="${alt}" loading="lazy" decoding="async" width="${work.width}" height="${work.height}">`;
  return h`<img src="${small}" srcset="${small} ${copyWidth(work, SMALL_SIDE)}w, ${thumb} ${copyWidth(work, 800)}w"
    sizes="(max-width: 819px) calc(50vw - 26px), (max-width: 1199px) calc(33vw - 34px), 300px"
    alt="${alt}" loading="lazy" decoding="async" width="${work.width}" height="${work.height}">`;
}

function pin(work, index) {
  const a = work.author;
  return h`
    <a class="fx-pin" href="${work.url}" style="--ratio:${work.width / work.height};--tone:${work.tone || '#1c1c1e'};--i:${index % 12}" data-id="${work.id}">
      <span class="fx-pin__art">${pinImage(work)}</span>
      <span class="fx-pin__meta">
        <span class="fx-pin__title" translate="no">${work.title}</span>
        ${a ? h`<span class="fx-pin__by">${avatar(a, 'xs')}<span translate="no">${a.displayName}</span></span>` : ''}
      </span>
    </a>`;
}

const skeletonPin = (ratio, i) =>
  `<div class="fx-pin fx-pin--skeleton" style="--ratio:${ratio};--i:${i}" aria-hidden="true"><span class="fx-pin__art"></span><span class="fx-pin__meta"><span></span><span></span></span></div>`;

function masonry(el) {
  let cols = [];
  let heights = [];
  let placed = []; // { html, ratio } in order, to lay out again when the number of columns changes

  function build() {
    el.innerHTML = '';
    cols = Array.from({ length: columnsFor() }, () => {
      const col = document.createElement('div');
      col.className = 'fx-masonry__col';
      el.appendChild(col);
      return col;
    });
    heights = cols.map(() => 0);
  }
  function place(item) {
    const i = heights.indexOf(Math.min(...heights));
    cols[i].insertAdjacentHTML('beforeend', item.html);
    // Height in column widths: the poster itself, plus about a fifth of a width for the title and name.
    heights[i] += 1 / item.ratio + 0.22;
  }
  return {
    clear() {
      placed = [];
      build();
    },
    add(items) {
      if (!cols.length || !el.contains(cols[0])) build();
      items.forEach((item) => {
        placed.push(item);
        place(item);
      });
      revealImages(el);
    },
    relayout() {
      if (!cols.length || !el.contains(cols[0]) || columnsFor() === cols.length) return;
      const items = placed;
      build();
      placed = items;
      items.forEach(place);
      revealImages(el);
    },
    skeleton() {
      placed = [];
      build();
      [0.75, 1, 0.8, 0.7, 0.9, 0.75, 1.25, 0.8].forEach((r, i) => place({ html: skeletonPin(r, i), ratio: r }));
    },
  };
}

const wall = masonry(grid);
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => wall.relayout(), 150);
});

function emptyState() {
  const copy = {
    latest: h`<h3>Nothing on the wall yet.</h3><p>Be the first: make a poster from one of your photos and publish it.</p>
      <a class="fx-btn fx-btn--primary" href="/">Open the Studio</a>`,
    top: h`<h3>No likes yet.</h3><p>When people like a work, it rises here.</p>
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
  render: pin,
  append: (works, start) => wall.add(works.map((w, i) => ({ html: String(pin(w, start + i)), ratio: w.width / w.height }))),
  clear: () => wall.clear(),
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
  wall.skeleton();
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

// Explore is for people with an account: a guest gets the reason and the way in, and the Studio, which needs none.
if (getMe()) select(sort, { push: false });
else {
  $('.fx-hero')?.setAttribute('hidden', '');
  $('.fx-toolbar')?.setAttribute('hidden', '');
  more.hidden = true;
  grid.classList.add('fx-gate-wrap');
  grid.innerHTML = String(h`<div class="fx-gate">
    <div class="fx-gate__wall" aria-hidden="true">${[0.75, 1, 0.8, 1.25, 0.7, 0.9, 1, 0.8].map((r, i) => h`<span style="--ratio:${r};--i:${i}"></span>`)}</div>
    <div class="fx-gate__card">
      <p class="fx-eyebrow">Members only</p>
      <h2>Sign in to explore.</h2>
      <p class="fx-muted">Every poster people have published is here, with likes and the people behind them. Your account is free. The Studio works without one.</p>
      <div class="fx-gate__actions">
        ${site.signups ? h`<a class="fx-btn fx-btn--primary fx-btn--lg" href="/signup?next=%2Fexplore">Create a free account</a>` : ''}
        <a class="fx-btn fx-btn--lg${site.signups ? '' : ' fx-btn--primary'}" href="${signInUrl('/explore')}">Sign in</a>
      </div>
      <a class="fx-link" href="/">Or open the Studio ${icon.arrow()}</a>
    </div>
  </div>`);
}

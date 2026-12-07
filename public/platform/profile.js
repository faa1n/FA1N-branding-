import {
  $,
  $$,
  api,
  avatar,
  copyWidth,
  formatCount,
  formatDate,
  getMe,
  h,
  raw,
  icon,
  initPage,
  page,
  pager,
  plural,
  revealImages,
  safeUrl,
  share,
  signInUrl,
  sizeLabel,
  site,
  t,
  timeAgo,
  toast,
} from './core.js';
import { openArrange } from './arrange.js';

initPage();

const root = $('#profile');
const username = decodeURIComponent(location.pathname.slice(2)).toLowerCase();

const prettyUrl = (u) => String(u).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

// The collection open in the Index (from ?c= in the address), or null for every work.
let current = new URLSearchParams(location.search).get('c') || null;
let list = null;
// Every work loaded so far, in Index order. The grid and the feed are two views of this one list.
let loaded = [];
let feed = null;

// ───────────── The Index: a tight grid of cropped squares-ish cells, like a profile on Instagram ─────────────

function cell(w, i, { showBadge }) {
  const small = w.images.small || w.images.thumb;
  const srcset = w.images.small ? `${w.images.small} ${copyWidth(w, 560)}w, ${w.images.thumb} ${copyWidth(w, 800)}w` : '';
  return h`<a class="fx-ig__cell" href="${w.url}" data-index="${i}" style="--i:${i % 12};--tone:${w.tone || '#1c1c1e'}" aria-label="${w.title}">
    <img src="${small}" ${srcset ? raw(`srcset="${srcset}" sizes="(max-width: 960px) 40vw, 360px"`) : ''} alt="" loading="lazy" decoding="async" width="${w.width}" height="${w.height}">
    ${showBadge && w.visibility === 'unlisted' ? h`<span class="fx-ig__badge">Unlisted</span>` : ''}
    <span class="fx-ig__hover" aria-hidden="true">${icon.heart()}<span>${formatCount(w.likes)}</span></span>
  </a>`;
}

const cellSkeletons = (count) =>
  raw(Array.from({ length: count }, (_, i) => `<span class="fx-ig__cell fx-ig__cell--skeleton" style="--i:${i}" aria-hidden="true"></span>`).join(''));

// ───────────── The feed: the same works one under another, full width, with the like under each ─────────────

function likeButton(w, isSelf) {
  return h`<button class="fx-like fx-like--sm" type="button" ${isSelf ? raw('disabled') : raw('data-feed-like')} data-id="${w.id}"
    aria-pressed="${w.liked ? 'true' : 'false'}" aria-label="${isSelf ? `${w.likes} likes` : w.liked ? 'Unlike' : 'Like'}">
    ${icon.heart()}<span class="fx-like__count" data-likes>${formatCount(w.likes)}</span></button>`;
}

function post(w, i, isSelf) {
  return h`<article class="fx-post" data-index="${i}" aria-label="${w.title}">
    <a class="fx-post__art" href="${w.url}" style="--ratio:${w.width / w.height};--tone:${w.tone || '#1c1c1e'}" tabindex="-1">
      <img src="${w.images.display}" srcset="${w.images.thumb} ${copyWidth(w, 800)}w, ${w.images.display} ${copyWidth(w, 1600)}w"
        sizes="(max-width: 660px) 100vw, 620px" alt="${w.title}" loading="lazy" decoding="async" width="${w.width}" height="${w.height}">
    </a>
    <div class="fx-post__bar">
      ${likeButton(w, isSelf)}
      <a class="fx-post__open" href="${w.url}">View work${icon.arrow()}</a>
    </div>
    <div class="fx-post__text">
      <h3 class="fx-post__title" translate="no">${w.title}</h3>
      ${w.caption ? h`<p class="fx-post__caption" translate="no">${w.caption}</p>` : ''}
      <p class="fx-post__when">${isSelf && w.visibility === 'unlisted' ? 'Unlisted · ' : ''}<time datetime="${w.createdAt}">${timeAgo(w.createdAt)}</time></p>
    </div>
  </article>`;
}

function openFeed(index, data, { push = true } = {}) {
  if (feed || !loaded[index]) return;
  const { user, viewer } = data;
  const from = document.activeElement;
  const layer = document.createElement('div');
  layer.className = 'fx-feed';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', `Works by ${user.displayName}`);
  layer.innerHTML = String(h`
    <header class="fx-feed__bar">
      <button class="fx-feed__back" type="button" aria-label="Back to the profile">${icon.back()}</button>
      <div class="fx-feed__who">${avatar(user, 'xs')}<span><strong translate="no">${user.displayName}</strong><small>Works</small></span></div>
    </header>
    <div class="fx-feed__list">${loaded.map((w, i) => post(w, i, viewer.isSelf))}</div>
    <div class="fx-feed__end" aria-hidden="true"></div>`);
  document.body.append(layer);
  document.documentElement.classList.add('fx-feed-open');
  const listEl = $('.fx-feed__list', layer);
  revealImages(listEl);

  // Start at the work that was pressed, and load that one and its neighbours first.
  const target = listEl.children[index];
  $$('img', target).forEach((img) => (img.loading = 'eager'));
  layer.scrollTop = target.offsetTop - $('.fx-feed__bar', layer).offsetHeight - 12;

  // The work most in view, so closing lands the grid on it.
  let seen = index;
  const watch = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) seen = Number(e.target.dataset.index);
    });
  }, { root: layer, rootMargin: '-45% 0px -45% 0px' });
  [...listEl.children].forEach((el) => watch.observe(el));

  // Near the end, ask the Index for its next page; it arrives through add() below.
  const more = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) list?.next();
  }, { root: layer, rootMargin: '1200px 0px' });
  more.observe($('.fx-feed__end', layer));

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-feed-like]');
    if (btn) toggleLike(btn);
  });

  const onKey = (e) => {
    if (e.key === 'Escape') leave();
  };
  document.addEventListener('keydown', onKey);
  const leave = () => (pushed ? history.back() : close());
  $('.fx-feed__back', layer).addEventListener('click', leave);

  let pushed = false;
  if (push) {
    const url = new URL(location.href);
    url.searchParams.set('p', loaded[index].id);
    history.pushState({ feed: true }, '', url.pathname + url.search);
    pushed = true;
  }

  function close() {
    if (!feed) return;
    feed = null;
    watch.disconnect();
    more.disconnect();
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('fx-feed-open');
    layer.classList.add('is-leaving');
    setTimeout(() => layer.remove(), 200);
    const cellEl = $(`.fx-ig__cell[data-index="${seen}"]`, root);
    if (cellEl) {
      const r = cellEl.getBoundingClientRect();
      if (r.top < 80 || r.bottom > innerHeight) cellEl.scrollIntoView({ block: 'center' });
      cellEl.focus({ preventScroll: true });
    } else from?.focus?.({ preventScroll: true });
  }

  feed = {
    close,
    add(works, start) {
      listEl.insertAdjacentHTML('beforeend', works.map((w, i) => String(post(w, start + i, viewer.isSelf))).join(''));
      revealImages(listEl);
      [...listEl.children].slice(start).forEach((el) => watch.observe(el));
    },
  };
  requestAnimationFrame(() => $('.fx-feed__back', layer).focus({ preventScroll: true }));
}

async function toggleLike(btn) {
  if (!getMe()) {
    location.href = signInUrl();
    return;
  }
  const w = loaded.find((x) => x.id === btn.dataset.id);
  if (!w) return;
  const paint = (pop) => {
    btn.setAttribute('aria-pressed', String(w.liked));
    btn.setAttribute('aria-label', w.liked ? 'Unlike' : 'Like');
    $('[data-likes]', btn).textContent = formatCount(w.likes);
    const hover = $(`.fx-ig__cell[href="${w.url}"] .fx-ig__hover span`, root);
    if (hover) hover.textContent = formatCount(w.likes);
    if (pop) {
      btn.classList.remove('is-popping');
      void btn.offsetWidth;
      btn.classList.add('is-popping');
      setTimeout(() => btn.classList.remove('is-popping'), 420);
    }
  };
  const on = !w.liked;
  // Show the change at once; put it back if the server says no.
  w.liked = on;
  w.likes += on ? 1 : -1;
  paint(on);
  try {
    const res = await api(on ? 'POST' : 'DELETE', `/works/${w.id}/like`);
    w.likes = res.likes;
    w.liked = res.liked;
    paint(false);
  } catch (err) {
    w.liked = !on;
    w.likes += on ? -1 : 1;
    paint(false);
    toast(err.message);
  }
}

// Back (the button, the key or the phone gesture) closes the feed.
addEventListener('popstate', () => {
  const id = new URLSearchParams(location.search).get('p');
  if (!id && feed) feed.close();
});

function featured(w) {
  return h`
    <section class="fx-featured" aria-labelledby="featured-title">
      <div class="fx-featured__stage">
        <a class="fx-art" href="${w.url}" style="--ratio:${w.width / w.height};--tone:${w.tone || '#1c1c1e'}" data-size="${sizeLabel(w.width, w.height)}" aria-label="${w.title}">
          <img src="${w.images.display}" srcset="${w.images.thumb} ${copyWidth(w, 800)}w, ${w.images.display} ${copyWidth(w, 1600)}w"
            sizes="(max-width: 640px) 40vw, 50vw" alt="${w.title}" decoding="async" width="${w.width}" height="${w.height}">
        </a>
      </div>
      <div class="fx-featured__text">
        <p class="fx-eyebrow">Featured work</p>
        <h2 class="fx-title" id="featured-title" translate="no">${w.title}</h2>
        ${w.caption ? h`<p class="fx-caption" translate="no">${w.caption}</p>` : ''}
        <dl class="fx-facts">
          <div><dt>Size</dt><dd>${sizeLabel(w.width, w.height)}</dd></div>
          <div><dt>Published</dt><dd>${formatDate(w.createdAt)}</dd></div>
          <div><dt>Appreciations</dt><dd>${formatCount(w.likes)}</dd></div>
        </dl>
        <a class="fx-btn" href="${w.url}">View work ${icon.arrow()}</a>
      </div>
    </section>`;
}

function followButton(viewer) {
  if (viewer.isSelf) return '';
  return viewer.following
    ? h`<button class="fx-btn fx-btn--on" type="button" data-follow aria-pressed="true">${icon.check()}Following</button>`
    : h`<button class="fx-btn fx-btn--primary" type="button" data-follow aria-pressed="false">${icon.plus()}Follow</button>`;
}

const shown = (data) => (data.collections || []).find((c) => c.id === current) || null;

function indexCount(data) {
  const c = shown(data);
  return plural(c ? c.count : data.stats.works, 'work', 'works');
}

// "All works" and one chip per collection. Hidden while there are no collections.
function collectionChips(data) {
  const all = data.collections || [];
  if (!all.length) return '';
  const chip = (id, label, count) => h`
    <button type="button" class="fx-collection" data-collection="${id || ''}" aria-pressed="${String((id || null) === current)}">
      <span>${label}</span><small class="fx-measure">${formatCount(count)}</small></button>`;
  return h`<div class="fx-collections" role="group" aria-label="Collections">
    ${chip(null, 'All works', data.stats.works)}
    ${all.map((c) => chip(c.id, c.title, c.count))}
  </div>`;
}

function render(data) {
  const { user, stats, pinned, viewer } = data;
  // A collection that is gone (or empty, for visitors) falls back to every work.
  if (current && !shown(data)) current = null;
  document.title = `${user.displayName} (@${user.username}) · ${site.name}`;

  root.innerHTML = String(h`
    <section class="fx-profile-head">
      <span class="fx-orbit">${avatar(user, 'xl')}</span>
      <div class="fx-profile-id">
        <p class="fx-handle" translate="no">@${user.username}${user.role === 'admin' ? h` <span class="fx-badge">Team</span>` : ''}</p>
        <h1 class="fx-display" translate="no">${user.displayName}</h1>
        ${user.bio
          ? h`<p class="fx-bio" translate="no">${user.bio}</p>`
          : viewer.isSelf
            ? h`<p class="fx-bio fx-hint">Say who you are in a line or two. <a class="fx-link" href="/settings">Add a bio</a></p>`
            : ''}
        <ul class="fx-meta-row">
          ${user.location ? h`<li>${icon.mapPin()}<span translate="no">${user.location}</span></li>` : ''}
          ${user.website ? h`<li>${icon.globe()}<a href="${safeUrl(user.website)}" target="_blank" rel="noopener nofollow ugc" translate="no">${prettyUrl(user.website)}</a></li>` : ''}
          <li>${icon.calendar()}<span>Joined ${formatDate(user.createdAt, 'month')}</span></li>
        </ul>
        ${user.links?.length
          ? h`<ul class="fx-social" aria-label="${t('{name} elsewhere', { name: user.displayName })}" translate="no">
              ${user.links.map(
                (l) => h`<li><a href="${safeUrl(l.url)}" target="_blank" rel="me noopener nofollow ugc" title="@${l.handle} on ${l.label}">${l.label}${icon.arrowUpRight()}</a></li>`,
              )}
            </ul>`
          : ''}
      </div>
      <div class="fx-profile-actions">
        ${viewer.isSelf
          ? h`<a class="fx-btn" href="/settings">${icon.edit()}Edit profile</a>
              <a class="fx-btn fx-btn--primary" href="/">${icon.plus()}New work</a>`
          : followButton(viewer)}
        <button class="fx-btn" type="button" data-share>${icon.share()}Share</button>
      </div>
      <dl class="fx-stats">
        <div><dt>Works</dt><dd>${formatCount(stats.works)}</dd></div>
        <div><dt>Appreciations</dt><dd>${formatCount(stats.appreciations)}</dd></div>
        <div><dt>Followers</dt><dd data-followers>${formatCount(stats.followers)}</dd></div>
        <div><dt>Following</dt><dd>${formatCount(stats.following)}</dd></div>
      </dl>
    </section>
    ${pinned ? featured(pinned) : ''}
    <section aria-labelledby="index-title">
      <div class="fx-section-label fx-index-head">
        <h2 id="index-title">Index</h2>
        <span class="fx-index-head__end"><small data-index-count>${indexCount(data)}</small>
          ${viewer.isSelf && stats.works > 0 ? h`<button class="fx-btn fx-btn--sm" type="button" data-arrange>${icon.layers()}Arrange</button>` : ''}</span>
      </div>
      ${collectionChips(data)}
      <div class="fx-ig" id="grid">${cellSkeletons(Math.min(Math.max(stats.works, 1), 9))}</div>
      <div class="fx-more"><button class="fx-btn" type="button" id="more" hidden>Load more</button></div>
    </section>`);

  revealImages(root);
  wire(data);
}

function wire(data) {
  const { user, viewer } = data;
  const grid = $('#grid');

  list = pager({
    grid,
    more: $('#more'),
    load: (cursor) => {
      const q = new URLSearchParams();
      if (current) q.set('collection', current);
      if (cursor) q.set('cursor', cursor);
      const qs = q.toString();
      return api('GET', `/users/${user.username}/works${qs ? `?${qs}` : ''}`);
    },
    clear: () => {
      loaded = [];
      grid.innerHTML = '';
    },
    append: (works, start) => {
      loaded.push(...works);
      grid.insertAdjacentHTML('beforeend', works.map((w, i) => String(cell(w, start + i, { showBadge: viewer.isSelf }))).join(''));
      feed?.add(works, start);
    },
    empty: () => {
      if (current) {
        grid.innerHTML = String(h`<div class="fx-empty" style="grid-column:1/-1"><div class="fx-empty__mark" aria-hidden="true"></div>
          <h3>Nothing in this collection yet.</h3>
          <p>${viewer.isSelf ? 'Press Arrange and choose this collection next to the works that belong in it.' : 'Its works are not public yet.'}</p></div>`);
        return;
      }
      grid.innerHTML = String(
        viewer.isSelf
          ? h`<div class="fx-empty" style="grid-column:1/-1"><div class="fx-empty__mark" aria-hidden="true"></div>
              <h3>Your index is empty.</h3>
              <p>Open a photo in the Studio, tune the poster, and press Publish. It hangs here the moment you do.</p>
              <a class="fx-btn fx-btn--primary" href="/">Open the Studio</a></div>`
          : h`<div class="fx-empty" style="grid-column:1/-1"><div class="fx-empty__mark" aria-hidden="true"></div>
              <h3>Nothing published yet.</h3><p>${user.displayName} has not published a public work so far.</p></div>`,
      );
    },
  });

  // A plain press on a cell opens the feed there; a new-tab click still goes to the work's own page.
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.fx-ig__cell[data-index]');
    if (!c || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openFeed(Number(c.dataset.index), data);
  });

  $('[data-share]', root)?.addEventListener('click', () => share({ url: `/@${user.username}`, title: t('{name} on {site}', { name: user.displayName, site: site.name }) }));

  // Collections filter the Index in place; the address keeps the choice so it can be shared.
  $('.fx-collections', root)?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-collection]');
    if (!chip) return;
    const next = chip.dataset.collection || null;
    if (next === current) return;
    current = next;
    $$('[data-collection]', root).forEach((c) => c.setAttribute('aria-pressed', String((c.dataset.collection || null) === current)));
    $('[data-index-count]', root).textContent = indexCount(data);
    const url = new URL(location.href);
    if (current) url.searchParams.set('c', current);
    else url.searchParams.delete('c');
    history.replaceState(null, '', url.pathname + url.search);
    grid.innerHTML = String(cellSkeletons(6));
    list.reset();
  });

  $('[data-arrange]', root)?.addEventListener('click', () =>
    openArrange({
      onSaved: async () => {
        try {
          render(await api('GET', `/users/${encodeURIComponent(user.username)}`));
        } catch (err) {
          toast(err.message);
        }
      },
    }),
  );

  bindFollow(data);
}

// Follow / Following: one button that swaps itself after every change.
function bindFollow(data) {
  const { user, viewer } = data;
  const btn = $('[data-follow]', root);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (!getMe()) {
      location.href = signInUrl();
      return;
    }
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.disabled = true;
    try {
      const res = await api(on ? 'POST' : 'DELETE', `/users/${user.username}/follow`);
      viewer.following = res.following;
      $('[data-followers]', root).textContent = formatCount(res.stats.followers);
      btn.outerHTML = String(followButton(viewer));
      bindFollow(data);
      $('[data-follow]', root)?.focus();
      if (on) toast(`You follow ${user.displayName}. Their new works collect in Explore › Following.`);
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  });
}

async function start() {
  if (page && page.profile) {
    render(page.profile);
  } else {
    try {
      render(await api('GET', `/users/${encodeURIComponent(username)}`));
    } catch (err) {
      root.innerHTML = String(h`<div class="fx-empty" style="margin-top:64px"><h3>${err.message}</h3><a class="fx-btn" href="/explore">Explore works</a></div>`);
    }
  }
  // A feed address from before a reload opens the profile itself.
  if (new URLSearchParams(location.search).has('p')) {
    const url = new URL(location.href);
    url.searchParams.delete('p');
    history.replaceState(null, '', url.pathname + url.search);
  }
  if (new URLSearchParams(location.search).get('welcome') === '1') {
    history.replaceState(null, '', location.pathname);
    toast('Your profile is live. Make a poster in the Studio and publish it here.', { duration: 6000 });
  }
}

start();

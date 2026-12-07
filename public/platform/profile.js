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
  skeletonTiles,
  site,
  tile,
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
        <h2 class="fx-title" id="featured-title">${w.title}</h2>
        ${w.caption ? h`<p class="fx-caption">${w.caption}</p>` : ''}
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
        <p class="fx-handle">@${user.username}${user.role === 'admin' ? h` <span class="fx-badge">Team</span>` : ''}</p>
        <h1 class="fx-display">${user.displayName}</h1>
        ${user.bio
          ? h`<p class="fx-bio">${user.bio}</p>`
          : viewer.isSelf
            ? h`<p class="fx-bio fx-hint">Say who you are in a line or two. <a class="fx-link" href="/settings">Add a bio</a></p>`
            : ''}
        <ul class="fx-meta-row">
          ${user.location ? h`<li>${icon.mapPin()}<span>${user.location}</span></li>` : ''}
          ${user.website ? h`<li>${icon.globe()}<a href="${safeUrl(user.website)}" target="_blank" rel="noopener nofollow ugc">${prettyUrl(user.website)}</a></li>` : ''}
          <li>${icon.calendar()}<span>Joined ${formatDate(user.createdAt, 'month')}</span></li>
        </ul>
        ${user.links?.length
          ? h`<ul class="fx-social" aria-label="${user.displayName} elsewhere">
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
      <div class="fx-grid" id="grid">${skeletonTiles(Math.min(Math.max(stats.works, 1), 8))}</div>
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
    render: (w, i) => tile(w, i, { showBadge: viewer.isSelf }),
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

  $('[data-share]', root)?.addEventListener('click', () => share({ url: `/@${user.username}`, title: `${user.displayName} on ${site.name}` }));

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
    grid.innerHTML = String(skeletonTiles(4));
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
  if (new URLSearchParams(location.search).get('welcome') === '1') {
    history.replaceState(null, '', location.pathname);
    toast('Your profile is live. Make a poster in the Studio and publish it here.', { duration: 6000 });
  }
}

start();

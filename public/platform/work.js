import {
  $,
  api,
  avatar,
  busy,
  confirmSheet,
  encodeCompact,
  formatCount,
  formatDate,
  getMe,
  h,
  icon,
  raw,
  initPage,
  loadImage,
  openSheet,
  page,
  revealImages,
  setMe,
  share,
  showErrors,
  signInUrl,
  site,
  sizeLabel,
  tile,
  t,
  timeAgo,
  toast,
} from './core.js';

// A work page has its own bar along the bottom on phones (Appreciate, Share, Save) instead of the tab bar.
initPage({ tabbar: false });

const root = $('#work');
const workId = location.pathname.split('/')[2];
let state = null;

function followButton() {
  const { viewer } = state;
  if (viewer.isOwner) return '';
  return viewer.following
    ? h`<button class="fx-btn fx-btn--sm fx-btn--on" type="button" data-follow aria-pressed="true">Following</button>`
    : h`<button class="fx-btn fx-btn--sm" type="button" data-follow aria-pressed="false">${icon.plus()}Follow</button>`;
}

// The like sits under the poster and nowhere else: a sharp heart and the count. The author sees the count but
// cannot like their own work.
function likeButton() {
  const { work, viewer } = state;
  const label = viewer.isOwner ? `${work.likes} likes` : work.liked ? 'Unlike' : 'Like';
  return h`<button class="fx-like" type="button" ${viewer.isOwner ? raw('disabled') : raw('data-like')} aria-pressed="${work.liked ? 'true' : 'false'}" aria-label="${label}">
    ${icon.heart()}<span class="fx-like__count" data-likes>${formatCount(work.likes)}</span></button>`;
}

function render() {
  const { work, viewer, more } = state;
  const a = work.author;
  document.title = `${t("{title} by {name}", { title: work.title, name: a.displayName })} · ${site.name}`;

  root.innerHTML = String(h`
    <div class="fx-work">
      <div class="fx-work__stage">
        <figure class="fx-art" style="--ratio:${work.width / work.height};--tone:${work.tone || '#1c1c1e'}" data-size="${sizeLabel(work.width, work.height)}">
          <img src="${work.images.display}" alt="${work.title}, a poster by ${a.displayName}" decoding="async" fetchpriority="high" width="${work.width}" height="${work.height}">
        </figure>
        <div class="fx-work__like">${likeButton()}</div>
      </div>
      <aside>
        <div class="fx-panel fx-work__panel">
          <div>
            <p class="fx-eyebrow">${work.visibility === 'unlisted' ? 'Unlisted · only people with the link' : `Published ${timeAgo(work.createdAt)}`}</p>
            <h1 class="fx-title" style="margin-top:12px" translate="no">${work.title}</h1>
          </div>
          <div class="fx-author">
            <a href="/@${a.username}">${avatar(a, 'md')}<span translate="no"><b>${a.displayName}</b><small>@${a.username}</small></span></a>
            ${followButton()}
          </div>
          ${work.caption ? h`<p class="fx-caption" translate="no">${work.caption}</p>` : ''}
          <dl class="fx-facts">
            ${work.collection
              ? h`<div><dt>Collection</dt><dd><a class="fx-facts__link" translate="no" href="/@${a.username}?c=${encodeURIComponent(work.collection.id)}">${work.collection.title}</a></dd></div>`
              : ''}
            <div><dt>Size</dt><dd>${sizeLabel(work.width, work.height)}</dd></div>
            <div><dt>Published</dt><dd>${formatDate(work.createdAt)}</dd></div>
            <div><dt>Views</dt><dd>${formatCount(work.views)}</dd></div>
          </dl>
          <div class="fx-actions">
            <button class="fx-btn" type="button" data-share>${icon.share()}Share</button>
            <a class="fx-btn" href="/p/${work.id}/download" download>${icon.download()}PNG</a>
          </div>
          ${viewer.isOwner
            ? h`<div class="fx-owner">
                <p class="fx-eyebrow">Your work</p>
                <div class="fx-owner__grid">
                  <button class="fx-btn fx-btn--sm" type="button" data-edit>${icon.edit()}Edit details</button>
                  <button class="fx-btn fx-btn--sm" type="button" data-pin aria-pressed="${viewer.pinned ? 'true' : 'false'}">${icon.pin()}${viewer.pinned ? 'Unfeature' : 'Feature'}</button>
                  <button class="fx-btn fx-btn--sm" type="button" data-avatar>${icon.user()}Profile picture</button>
                  <button class="fx-btn fx-btn--sm" type="button" data-delete>${icon.trash()}Delete</button>
                </div>
              </div>`
            : ''}
          ${!viewer.isOwner && viewer.isAdmin
            ? h`<div class="fx-owner"><p class="fx-eyebrow">Moderation</p>
                <button class="fx-btn fx-btn--sm" type="button" data-delete>${icon.trash()}Remove this work</button></div>`
            : ''}
          ${!viewer.isOwner && viewer.signedIn ? h`<button class="fx-link fx-report" type="button" data-report>Report this work</button>` : ''}
        </div>
      </aside>
    </div>
    ${more.length
      ? h`<section class="fx-related" aria-labelledby="more-title">
          <h2 class="fx-section-label" id="more-title"><span>${t('More from {who}', { who: `@${a.username}` })}</span><a class="fx-link" href="/@${a.username}">View profile</a></h2>
          <div class="fx-grid">${more.map((w, i) => tile(w, i))}</div>
        </section>`
      : ''}`);

  renderBar();
  revealImages(root);
  wire();
}

// Phones: the actions stay in reach along the bottom edge while the poster and its details scroll.
function renderBar() {
  const { viewer } = state;
  let bar = $('.fx-workbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'fx-workbar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'This work');
    document.body.appendChild(bar);
    document.body.classList.add('has-workbar');
  }
  bar.innerHTML = String(h`
    <button class="fx-btn" type="button" data-share>${icon.share()}<span>Share</span></button>
    <button class="fx-btn" type="button" data-save>${icon.download()}<span>Save</span></button>`);
}

// Phones have no tab bar here, so the top bar gets a way back: to the page they came from on this
// site (scrolled where they left it), or to Explore when they arrived from elsewhere.
function addBack() {
  const bar = $('.fx-topbar');
  if (!bar) return;
  const back = document.createElement('a');
  back.className = 'fx-back';
  back.href = '/explore';
  back.setAttribute('aria-label', 'Back');
  back.innerHTML = String(icon.back());
  back.addEventListener('click', (e) => {
    let fromHere = false;
    try {
      fromHere = new URL(document.referrer).origin === location.origin;
    } catch {
      fromHere = false;
    }
    if (fromHere && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
  bar.prepend(back);
  bar.classList.add('has-back');
}

addBack();

function wire() {
  const { work, viewer } = state;

  const shareIt = () => share({ url: work.url, title: t('{title} by {name}', { title: work.title, name: work.author.displayName }) });
  document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', shareIt));
  $('[data-save]')?.addEventListener('click', (e) => save(e.currentTarget));

  // The panel and the phone bar each have an Appreciate button; both always show the same state.
  document.querySelectorAll('[data-like]').forEach((like) =>
    like.addEventListener('click', async () => {
      if (!getMe()) {
        location.href = signInUrl();
        return;
      }
      const on = !work.liked;
      // Show the change at once; put it back if the server says no.
      work.liked = on;
      work.likes += on ? 1 : -1;
      paintLike(on);
      try {
        const res = await api(on ? 'POST' : 'DELETE', `/works/${work.id}/like`);
        work.likes = res.likes;
        work.liked = res.liked;
        paintLike(res.liked, false);
      } catch (err) {
        work.liked = !on;
        work.likes += on ? -1 : 1;
        paintLike(!on, false);
        toast(err.message);
      }
    }),
  );

  bindFollow();

  $('[data-edit]', root)?.addEventListener('click', editDetails);
  $('[data-pin]', root)?.addEventListener('click', togglePin);
  $('[data-avatar]', root)?.addEventListener('click', useAsAvatar);
  $('[data-delete]', root)?.addEventListener('click', remove);
  $('[data-report]', root)?.addEventListener('click', report);
  void viewer;
}

function paintLike(on, pop = on) {
  const { work } = state;
  document.querySelectorAll('[data-like]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Unlike' : 'Like');
    $('[data-likes]', btn).textContent = formatCount(work.likes);
    if (pop) {
      btn.classList.remove('is-popping');
      void btn.offsetWidth;
      btn.classList.add('is-popping');
      setTimeout(() => btn.classList.remove('is-popping'), 420);
    }
  });
}

// Phones: Save hands the PNG itself to the share sheet, where "Save Image" puts it in Photos.
// With a mouse, or where the browser cannot share files, it is an ordinary download.
let saved = null;
async function save(btn) {
  const { work } = state;
  const url = `/p/${work.id}/download`;
  const label = $('span', btn);
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare) return download(url);
  try {
    if (!saved) {
      busy(btn, true);
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const name = /filename="?([^";]+)"?/i.exec(res.headers.get('content-disposition') || '')?.[1] || `${work.id}.png`;
      saved = new File([blob], name, { type: blob.type || 'image/png' });
      busy(btn, false);
    }
    if (!navigator.canShare({ files: [saved] })) return download(url);
    await navigator.share({ files: [saved] });
    label.textContent = 'Save';
  } catch (err) {
    busy(btn, false);
    if (err && err.name === 'AbortError') {
      label.textContent = 'Save';
      return;
    }
    // The PNG took longer to arrive than the browser lets a tap count: the next tap opens the sheet at once.
    if (err && err.name === 'NotAllowedError' && saved) {
      label.textContent = 'Tap to save';
      return;
    }
    download(url);
  }
}

function download(url) {
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function bindFollow() {
  const btn = $('[data-follow]', root);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (!getMe()) {
      location.href = signInUrl();
      return;
    }
    const on = !state.viewer.following;
    btn.disabled = true;
    try {
      const res = await api(on ? 'POST' : 'DELETE', `/users/${state.work.author.username}/follow`);
      state.viewer.following = res.following;
      btn.outerHTML = String(followButton());
      bindFollow();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  });
}

function editDetails() {
  const { work } = state;
  const sheet = openSheet({
    label: 'Edit details',
    content: h`
      <h2>Edit details</h2>
      <p>Change how this work is labelled. The image stays as published.</p>
      <form class="fx-form" novalidate>
        <label class="fx-field"><span class="fx-label"><span>Title</span><output data-count="title"></output></span>
          <input class="fx-input" name="title" maxlength="80" value="${work.title}" required></label>
        <label class="fx-field"><span class="fx-label"><span>Caption</span><output data-count="caption"></output></span>
          <textarea class="fx-textarea" name="caption" maxlength="1000" placeholder="The photo, the place, what you tuned">${work.caption}</textarea></label>
        <div class="fx-field"><span class="fx-label">Who can see it</span>
          <div class="fx-segment" role="radiogroup" aria-label="Visibility">
            <button type="button" role="radio" data-vis="public" aria-pressed="${work.visibility === 'public' ? 'true' : 'false'}">Public</button>
            <button type="button" role="radio" data-vis="unlisted" aria-pressed="${work.visibility === 'unlisted' ? 'true' : 'false'}">Only with link</button>
          </div></div>
        <p class="fx-error" data-error="form"></p>
        <div class="fx-sheet__actions">
          <button class="fx-btn" type="button" data-cancel>Cancel</button>
          <button class="fx-btn fx-btn--primary" type="submit">Save</button>
        </div>
      </form>`,
  });
  const form = $('form', sheet.body);
  let visibility = work.visibility;
  form.querySelectorAll('[data-vis]').forEach((b) =>
    b.addEventListener('click', () => {
      visibility = b.dataset.vis;
      form.querySelectorAll('[data-vis]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }),
  );
  counters(form);
  $('[data-cancel]', form).addEventListener('click', () => sheet.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    busy(submit, true);
    try {
      const res = await api('PATCH', `/works/${work.id}`, { title: form.title.value, caption: form.caption.value, visibility });
      Object.assign(state.work, res.work, { author: state.work.author, liked: state.work.liked });
      sheet.close();
      render();
      toast('Saved');
    } catch (err) {
      busy(submit, false);
      showErrors(form, err);
    }
  });
}

function counters(form) {
  form.querySelectorAll('[data-count]').forEach((out) => {
    const input = form.elements[out.dataset.count];
    const paint = () => {
      out.textContent = `${input.value.length} / ${input.maxLength}`;
    };
    input.addEventListener('input', paint);
    paint();
  });
}

async function togglePin() {
  const on = !state.viewer.pinned;
  try {
    const res = await api('PUT', '/me/pinned', { workId: on ? state.work.id : null });
    setMe(res.user);
    state.viewer.pinned = on;
    render();
    toast(on ? 'Featured at the top of your profile' : 'No longer featured');
  } catch (err) {
    toast(err.message);
  }
}

// The centre square of the poster becomes the profile picture.
async function useAsAvatar() {
  const btn = $('[data-avatar]', root);
  busy(btn, true);
  try {
    const img = await loadImage(state.work.images.display);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 512, 512);
    const blob = await encodeCompact(c, 0.9);
    const form = new FormData();
    form.append('avatar', blob, `avatar.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`);
    const res = await api('POST', '/me/avatar', form);
    setMe(res.user);
    toast(h`Profile picture updated. <a href="/@${res.user.username}">See your profile</a>`, { html: true });
  } catch (err) {
    toast(err.message);
  } finally {
    busy(btn, false);
  }
}

async function remove() {
  const { work, viewer } = state;
  const answer = await confirmSheet({
    title: viewer.isOwner ? 'Delete this work?' : 'Remove this work?',
    body: viewer.isOwner
      ? `“${work.title}” and its PNG will be removed from your profile and from Explore. This cannot be undone.`
      : `“${work.title}” by @${work.author.username} will be removed from the site.`,
    confirmLabel: viewer.isOwner ? 'Delete' : 'Remove',
  });
  if (!answer) return;
  try {
    await api('DELETE', `/works/${work.id}`);
    answer.sheet.close();
    location.href = viewer.isOwner ? `/@${work.author.username}` : '/explore';
  } catch (err) {
    answer.sheet.close();
    toast(err.message);
  }
}

function report() {
  const sheet = openSheet({
    label: 'Report this work',
    content: h`
      <h2>Report this work</h2>
      <p>Tell the moderators what is wrong. The author will not see who reported it.</p>
      <form class="fx-form" novalidate>
        <label class="fx-field"><span class="fx-label">What is wrong</span>
          <textarea class="fx-textarea" name="reason" maxlength="500" required placeholder="For example: this photo is mine and was used without permission."></textarea>
          <p class="fx-error" data-error="reason"></p></label>
        <div class="fx-sheet__actions">
          <button class="fx-btn" type="button" data-cancel>Cancel</button>
          <button class="fx-btn fx-btn--primary" type="submit">Send report</button>
        </div>
      </form>`,
  });
  const form = $('form', sheet.body);
  $('[data-cancel]', form).addEventListener('click', () => sheet.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    busy(submit, true);
    try {
      await api('POST', `/works/${state.work.id}/report`, { reason: form.reason.value });
      sheet.close();
      toast('Thank you. The report reached the moderators.');
    } catch (err) {
      busy(submit, false);
      showErrors(form, err);
    }
  });
}

async function start() {
  try {
    state = page && page.work ? page.work : await api('GET', `/works/${encodeURIComponent(workId)}`);
    render();
  } catch (err) {
    root.innerHTML = String(h`<div class="fx-empty" style="margin-top:64px"><h3>${err.message}</h3><a class="fx-btn" href="/explore">Explore works</a></div>`);
  }
}

start();

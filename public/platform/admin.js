// Moderation: how the site is doing (its own numbers), then the works people reported, one card per work,
// newest report first.
// Keep closes the reports and leaves the work up; Remove deletes the work and its files;
// Suspend hides the author's profile and works and signs them out, until an admin restores them.
import { $, api, busy, confirmSheet, formatCount, getMe, h, icon, initPage, matFit, plural, revealImages, setMe, tileImage, timeAgo, toast } from './core.js';

initPage();

const root = $('#admin');
let items = [];
let overview = null;
let painted = false;

const week = (n) => (n ? h`<small>+${formatCount(n)} this week</small>` : h`<small>None this week</small>`);

// The site's own numbers. Visitors, countries and pages come from the analytics provider, if one is set.
function siteSection() {
  if (!overview) return '';
  const n = overview.numbers;
  return h`
    <section class="fx-mod__site" aria-labelledby="site-title">
      <header class="fx-mod__head">
        <div>
          <p class="fx-eyebrow">Admin</p>
          <h1 class="fx-title" id="site-title">The site</h1>
        </div>
        <p class="fx-hint">Counted by this server</p>
      </header>
      <dl class="fx-stats fx-mod__numbers">
        <div><dt>Accounts</dt><dd>${formatCount(n.accounts)}</dd>${week(n.accountsWeek)}
          ${overview.confirmEmail ? h`<small>${formatCount(n.confirmed)} confirmed their e-mail</small>` : ''}</div>
        <div><dt>Works</dt><dd>${formatCount(n.works)}</dd>${week(n.worksWeek)}</div>
        <div><dt>Work views</dt><dd>${formatCount(n.views)}</dd><small>One per visitor per work, every 6 hours</small></div>
        <div><dt>Appreciations</dt><dd>${formatCount(n.appreciations)}</dd>${week(n.appreciationsWeek)}</div>
      </dl>
      ${overview.mostViewed.length
        ? h`<p class="fx-section-label">Most viewed<small>Public works</small></p>
          <ol class="fx-mod__top">
            ${overview.mostViewed.map(
              (w) => h`<li>
                <a href="${w.url}"><img src="${w.images.small || w.images.thumb}" alt="" loading="lazy" decoding="async" width="${w.width}" height="${w.height}">
                  <span translate="no"><b>${w.title}</b><small>@${w.author.username}</small></span></a>
                <span class="fx-measure">${formatCount(w.views)}</span>
              </li>`,
            )}
          </ol>`
        : ''}
      <p class="fx-hint">${overview.analytics
        ? `Visitors, countries and the pages they read are in your ${overview.analytics} dashboard.`
        : 'Visitor counts (how many people, from where) are not switched on. The launch guide shows how to add Cloudflare Web Analytics in a few minutes.'}</p>
    </section>`;
}

function head() {
  const n = items.length;
  return h`
    <header class="fx-mod__head">
      <div>
        <p class="fx-eyebrow">Moderation</p>
        <h2 class="fx-title">Reports</h2>
      </div>
      <p class="fx-mod__count"><span class="fx-measure">${String(n).padStart(2, '0')}</span>${n === 1 ? 'work waiting' : 'works waiting'}</p>
    </header>
    <p class="fx-mod__lead">Keep closes the reports and leaves the work up. Remove deletes the work and its files for good.
      Suspend signs the author out and hides their profile and every work until you restore them.</p>`;
}

function empty() {
  return h`
    <div class="fx-empty">
      <div class="fx-empty__mark" aria-hidden="true"></div>
      <h3>Nothing to review.</h3>
      <p>When someone reports a work, it shows up here with their reason.</p>
    </div>`;
}

function card(entry, i) {
  const { work, reports, authorStatus } = entry;
  const a = work.author;
  const suspended = authorStatus === 'suspended';
  // A suspended author's pages are hidden, so there is nothing to link to.
  const open = suspended ? null : work.url;
  const fit = matFit(work.width, work.height, 80);
  const art = h`
    <span class="fx-tile__mat">
      <span class="fx-tile__art" style="--w:${fit.w};--h:${fit.h};--tone:${work.tone || '#1c1c1e'}">
        ${tileImage(work)}
      </span>
    </span>`;
  return h`
    <li class="fx-mod__item fx-panel" data-id="${work.id}" style="--i:${i % 12}">
      ${open
        ? h`<a class="fx-mod__art" href="${open}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">${art}</a>`
        : h`<div class="fx-mod__art" aria-hidden="true">${art}</div>`}
      <div class="fx-mod__body">
        <div class="fx-mod__title">
          <h2 translate="no">${open ? h`<a href="${open}" target="_blank" rel="noopener">${work.title}</a>` : work.title}</h2>
          <p>
            by <span translate="no">${suspended ? a.displayName : h`<a href="/@${a.username}">${a.displayName}</a>`}</span>
            <span class="fx-muted" translate="no">@${a.username}</span>
            ${suspended ? h`<span class="fx-badge">Suspended</span>` : ''}
            ${work.visibility === 'unlisted' ? h`<span class="fx-badge">Unlisted</span>` : ''}
          </p>
        </div>
        <p class="fx-section-label">${plural(reports.length, 'report', 'reports')}<small>${work.width} × ${work.height} px</small></p>
        <ul class="fx-mod__reports">
          ${reports.map(
            (r) => h`
              <li>
                <p translate="no">${r.reason}</p>
                <small>${r.reporter ? `@${r.reporter}` : 'A deleted account'} · <time datetime="${r.createdAt}">${timeAgo(r.createdAt)}</time></small>
              </li>`,
          )}
        </ul>
        <div class="fx-mod__actions">
          <button class="fx-btn fx-btn--sm" type="button" data-keep>${icon.check()}Keep it</button>
          <button class="fx-btn fx-btn--sm" type="button" data-remove>${icon.trash()}Remove work</button>
          <button class="fx-btn fx-btn--sm fx-btn--quiet" type="button" data-suspend>
            ${suspended ? `Restore @${a.username}` : `Suspend @${a.username}`}
          </button>
        </div>
      </div>
    </li>`;
}

function render() {
  // Cards rise in on the first paint only; later changes (keep, remove, suspend) redraw in place.
  root.innerHTML = String(h`
    <section class="fx-mod${painted ? ' is-settled' : ''}">
      ${siteSection()}
      ${head()}
      ${items.length ? h`<ol class="fx-mod__list">${items.map(card)}</ol>` : empty()}
    </section>`);
  revealImages(root);
  painted = true;
  // Keep the count in the account menu in step with the queue.
  const me = getMe();
  if (me && me.openReports !== items.length) setMe({ ...me, openReports: items.length });
}

function entryFor(button) {
  const li = button.closest('[data-id]');
  return { li, entry: items.find((x) => x.work.id === li.dataset.id) };
}

function drop(workId, message) {
  items = items.filter((x) => x.work.id !== workId);
  const focusNext = document.activeElement?.closest?.('[data-id]');
  render();
  toast(message);
  // Land keyboard users on the next card instead of the top of the page.
  if (focusNext) $('.fx-mod__item [data-keep]', root)?.focus({ preventScroll: true });
}

async function keep(button) {
  const { entry } = entryFor(button);
  busy(button, true);
  try {
    await api('POST', `/admin/works/${entry.work.id}/resolve`);
    drop(entry.work.id, 'Kept. Its reports are closed.');
  } catch (err) {
    busy(button, false);
    toast(err.message);
  }
}

async function remove(button) {
  const { entry } = entryFor(button);
  const answer = await confirmSheet({
    title: 'Remove this work?',
    body: `“${entry.work.title}” by @${entry.work.author.username} is deleted with its files, from the profile and from Explore. This cannot be undone.`,
    confirmLabel: 'Remove',
  });
  if (!answer) return;
  const submit = $('[type="submit"]', answer.form);
  busy(submit, true);
  try {
    await api('DELETE', `/works/${entry.work.id}`);
    answer.sheet.close();
    drop(entry.work.id, 'Removed.');
  } catch (err) {
    busy(submit, false);
    answer.sheet.close();
    toast(err.message);
  }
}

async function suspend(button) {
  const { entry } = entryFor(button);
  const username = entry.work.author.username;
  const suspending = entry.authorStatus !== 'suspended';
  if (suspending) {
    const answer = await confirmSheet({
      title: `Suspend @${username}?`,
      body: 'They are signed out everywhere and cannot sign in. Their profile and every work they published are hidden until you restore them. Nothing is deleted.',
      confirmLabel: 'Suspend',
    });
    if (!answer) return;
    answer.sheet.close();
  }
  busy(button, true);
  try {
    const res = await api('POST', `/admin/users/${username}/status`, { status: suspending ? 'suspended' : 'active' });
    items.forEach((x) => {
      if (x.work.author.username === username) x.authorStatus = res.status;
    });
    render();
    toast(res.status === 'suspended' ? `@${username} is suspended.` : `@${username} is back.`);
  } catch (err) {
    busy(button, false);
    toast(err.message);
  }
}

root.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button || button.disabled) return;
  if (button.matches('[data-keep]')) keep(button);
  else if (button.matches('[data-remove]')) remove(button);
  else if (button.matches('[data-suspend]')) suspend(button);
});

async function load() {
  root.innerHTML = String(h`<section class="fx-mod"><p class="fx-hint" role="status">Loading reports…</p></section>`);
  try {
    const [reports, site] = await Promise.all([api('GET', '/admin/reports'), api('GET', '/admin/overview').catch(() => null)]);
    items = reports.items;
    overview = site;
    render();
  } catch (err) {
    root.innerHTML = String(h`<section class="fx-mod"><p class="fx-notice" role="alert">${err.message}</p></section>`);
  }
}

load();

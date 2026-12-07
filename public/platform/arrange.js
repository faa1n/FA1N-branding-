// The Arrange sheet on your own profile: put works in the order you want, and group them into collections.
// Rows move by dragging the grip (mouse or touch), with the arrow keys on the grip, or with the small
// up/down buttons. Nothing is saved until "Save".
import { $, $$, api, busy, h, icon, openSheet, showErrors, toast } from './core.js';

const MAX_COLLECTIONS = 30;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function openArrange({ onSaved } = {}) {
  let data;
  try {
    data = await api('GET', '/me/arrangement');
  } catch (err) {
    toast(err.message);
    return;
  }

  // Collections by key: existing ones keep their id, new ones get a key made here.
  let collections = data.collections.map((c) => ({ key: c.id, title: c.title }));
  let works = data.works.map((w) => ({ ...w, collection: w.collectionId }));
  let made = 0;
  let dirty = false;

  const sheet = openSheet({
    label: 'Arrange your profile',
    content: h`
      <form class="fx-arrange" novalidate>
        <h2>Arrange your profile</h2>
        <p class="fx-muted">Drag works into the order you want people to see them. Group them into collections, and visitors can open one at a time.</p>
        <div class="fx-arrange__scroll" data-scroll>
          <section class="fx-arrange__block" aria-labelledby="arr-col">
            <p class="fx-section-label" id="arr-col">Collections<small data-col-count></small></p>
            <ol class="fx-arrange__cols" data-cols></ol>
            <div class="fx-arrange__add">
              <input class="fx-input" data-new-col maxlength="48" placeholder="New collection, for example “Posters 2026”" aria-label="Name of a new collection">
              <button class="fx-btn" type="button" data-add-col>${icon.plus()}Add</button>
            </div>
          </section>
          <section class="fx-arrange__block" aria-labelledby="arr-order">
            <div class="fx-section-label" id="arr-order"><span>Order<small> · ${works.length === 1 ? '1 work' : `${works.length} works`}</small></span>
              <button class="fx-link" type="button" data-newest>Newest first</button></div>
            <ol class="fx-arrange__list" data-list></ol>
          </section>
        </div>
        <p class="fx-error" data-error="form"></p>
        <p class="fx-sr" aria-live="polite" data-live></p>
        <div class="fx-sheet__actions">
          <button class="fx-btn" type="button" data-cancel>Cancel</button>
          <button class="fx-btn fx-btn--primary" type="submit">Save</button>
        </div>
      </form>`,
  });
  sheet.el.classList.add('fx-sheet--arrange');

  const form = $('form', sheet.body);
  const scroller = $('[data-scroll]', form);
  const list = $('[data-list]', form);
  const cols = $('[data-cols]', form);
  const live = $('[data-live]', form);
  const say = (text) => {
    live.textContent = '';
    requestAnimationFrame(() => (live.textContent = text));
  };

  // ── Collections ──

  const options = (selected) => h`
    <option value="" ${selected ? '' : 'selected'}>No collection</option>
    ${collections.map((c) => h`<option value="${c.key}" ${c.key === selected ? 'selected' : ''}>${c.title || 'Untitled'}</option>`)}`;

  function paintCollections() {
    $('[data-col-count]', form).textContent = collections.length ? `${collections.length} of ${MAX_COLLECTIONS}` : 'None yet';
    cols.innerHTML = String(
      collections.length
        ? collections.map(
            (c, i) => h`
            <li data-key="${c.key}">
              <input class="fx-input" name="collection-${i}" value="${c.title}" maxlength="48" aria-label="Collection ${i + 1} name">
              <span class="fx-arrange__n fx-measure" title="Works in it">${works.filter((w) => w.collection === c.key).length}</span>
              <button class="fx-icon-btn" type="button" data-col-up aria-label="Move “${c.title}” up" ${i === 0 ? 'disabled' : ''}>${icon.up()}</button>
              <button class="fx-icon-btn" type="button" data-col-down aria-label="Move “${c.title}” down" ${i === collections.length - 1 ? 'disabled' : ''}>${icon.down()}</button>
              <button class="fx-icon-btn" type="button" data-col-remove aria-label="Remove “${c.title}”">${icon.trash()}</button>
              <p class="fx-error" data-error="collection-${i}"></p>
            </li>`,
          )
        : h`<li class="fx-arrange__none">Collections are optional. Make one for a series, a client or a year.</li>`,
    );
    $('[data-new-col]', form).disabled = collections.length >= MAX_COLLECTIONS;
    $('[data-add-col]', form).disabled = collections.length >= MAX_COLLECTIONS;
    // Every work's menu lists the collections in their new order and names.
    $$('select', list).forEach((sel) => {
      sel.innerHTML = String(options(sel.value));
    });
  }

  cols.addEventListener('input', (e) => {
    const li = e.target.closest('li[data-key]');
    if (!li) return;
    const c = collections.find((x) => x.key === li.dataset.key);
    c.title = e.target.value;
    dirty = true;
    $$(`option[value="${CSS.escape(c.key)}"]`, list).forEach((o) => (o.textContent = c.title.trim() || 'Untitled'));
  });

  cols.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    const li = e.target.closest('li[data-key]');
    if (!btn || !li) return;
    const i = collections.findIndex((x) => x.key === li.dataset.key);
    const c = collections[i];
    if (btn.hasAttribute('data-col-remove')) {
      collections.splice(i, 1);
      works.forEach((w) => {
        if (w.collection === c.key) w.collection = null;
      });
      say(`Removed the collection “${c.title}”. Its works stay on your profile.`);
    } else {
      const j = btn.hasAttribute('data-col-up') ? i - 1 : i + 1;
      if (j < 0 || j >= collections.length) return;
      [collections[i], collections[j]] = [collections[j], collections[i]];
      say(`“${c.title}” is now number ${j + 1}.`);
    }
    dirty = true;
    paintCollections();
    const again = $(`li[data-key="${CSS.escape(c.key)}"] ${btn.hasAttribute('data-col-up') ? '[data-col-up]' : '[data-col-down]'}`, cols);
    (again && !again.disabled ? again : $('[data-new-col]', form)).focus();
  });

  function addCollection() {
    const input = $('[data-new-col]', form);
    const title = input.value.trim();
    if (!title) {
      input.focus();
      return;
    }
    if (collections.length >= MAX_COLLECTIONS) return;
    made += 1;
    collections.push({ key: `new-${made}`, title });
    input.value = '';
    dirty = true;
    paintCollections();
    say(`Added “${title}”. Choose it in the menu next to a work to put the work in it.`);
    input.focus();
  }
  $('[data-add-col]', form).addEventListener('click', addCollection);
  $('[data-new-col]', form).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCollection();
    }
  });

  // ── Works ──

  const row = (w) => h`
    <li data-id="${w.id}">
      <button class="fx-arrange__grip" type="button" aria-label="Move “${w.title}”. Arrow keys move it up and down.">${icon.grip()}</button>
      <span class="fx-arrange__thumb" style="--tone:${w.tone || '#1C1C1E'}"><img src="${w.thumb}" alt="" loading="lazy" decoding="async"></span>
      <span class="fx-arrange__title"><b translate="no">${w.title}</b>${w.visibility === 'unlisted' ? h`<small>Unlisted</small>` : ''}</span>
      <select class="fx-select" aria-label="Collection for “${w.title}”">${options(w.collection)}</select>
      <span class="fx-arrange__steps">
        <button class="fx-icon-btn" type="button" data-up aria-label="Move “${w.title}” up">${icon.up()}</button>
        <button class="fx-icon-btn" type="button" data-down aria-label="Move “${w.title}” down">${icon.down()}</button>
      </span>
    </li>`;

  function paintWorks() {
    list.innerHTML = works.length
      ? String(h`${works.map(row)}`)
      : String(h`<li class="fx-arrange__none">Publish a work from the Studio, then come back to arrange your profile.</li>`);
  }

  const orderFromDom = () => {
    const byId = new Map(works.map((w) => [w.id, w]));
    works = $$('li[data-id]', list).map((li) => byId.get(li.dataset.id));
  };
  const position = (li) => $$('li[data-id]', list).indexOf(li) + 1;

  // Slides a row from where it was to where it is now, so a swap reads as movement.
  function slide(el, fromTop) {
    const d = fromTop - el.offsetTop;
    if (!d || reduceMotion()) return;
    el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  function step(li, dir) {
    const other = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return false;
    const a = li.offsetTop;
    const b = other.offsetTop;
    if (dir < 0) other.before(li);
    else other.after(li);
    slide(li, a);
    slide(other, b);
    orderFromDom();
    dirty = true;
    return true;
  }

  list.addEventListener('change', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || e.target.tagName !== 'SELECT') return;
    works.find((w) => w.id === li.dataset.id).collection = e.target.value || null;
    dirty = true;
    paintCounts();
  });

  const paintCounts = () =>
    $$('li[data-key]', cols).forEach((li) => {
      $('.fx-arrange__n', li).textContent = String(works.filter((w) => w.collection === li.dataset.key).length);
    });

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-up], [data-down]');
    if (!btn) return;
    const li = btn.closest('li');
    if (step(li, btn.hasAttribute('data-up') ? -1 : 1)) {
      say(`Moved to position ${position(li)} of ${works.length}.`);
      btn.focus();
    }
  });

  list.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.fx-arrange__grip');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const li = grip.closest('li');
    if (step(li, e.key === 'ArrowUp' ? -1 : 1)) {
      grip.focus();
      li.scrollIntoView({ block: 'nearest' });
      say(`Moved to position ${position(li)} of ${works.length}.`);
    }
  });

  // Dragging: the row follows the pointer; it trades places with a neighbour once it passes the
  // neighbour's middle. Near the top or bottom edge the list scrolls on its own.
  // Positions are measured inside the list (it is the rows' offset parent), so scrolling needs no sums.
  let drag = null;
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.fx-arrange__grip');
    if (!grip || e.button > 0) return;
    e.preventDefault();
    const li = grip.closest('li');
    grip.setPointerCapture(e.pointerId);
    drag = { li, pointer: e.pointerId, y: e.clientY, grab: e.clientY - list.getBoundingClientRect().top - li.offsetTop, raf: 0 };
    li.classList.add('is-dragging');
    list.classList.add('is-sorting');
    drag.raf = requestAnimationFrame(autoscroll);
  });

  function follow() {
    if (!drag) return;
    const { li } = drag;
    const want = drag.y - list.getBoundingClientRect().top - drag.grab;
    for (let guard = 0; guard < 500; guard += 1) {
      const next = li.nextElementSibling;
      const prev = li.previousElementSibling;
      if (next && want - li.offsetTop > next.offsetHeight / 2) swap(li, next, 1);
      else if (prev && li.offsetTop - want > prev.offsetHeight / 2) swap(li, prev, -1);
      else break;
    }
    li.style.transform = `translateY(${want - li.offsetTop}px)`;
  }

  function swap(li, other, dir) {
    const b = other.offsetTop;
    if (dir > 0) other.after(li);
    else other.before(li);
    slide(other, b);
  }

  function autoscroll() {
    if (!drag) return;
    const box = scroller.getBoundingClientRect();
    const edge = 56;
    let v = 0;
    if (drag.y < box.top + edge) v = -Math.ceil((box.top + edge - drag.y) / 6);
    else if (drag.y > box.bottom - edge) v = Math.ceil((drag.y - (box.bottom - edge)) / 6);
    if (v) {
      const was = scroller.scrollTop;
      scroller.scrollTop += v;
      if (scroller.scrollTop !== was) follow();
    }
    drag.raf = requestAnimationFrame(autoscroll);
  }

  list.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    drag.y = e.clientY;
    follow();
  });

  function drop(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { li, raf } = drag;
    cancelAnimationFrame(raf);
    const offset = parseFloat(li.style.transform.replace(/[^-\d.]/g, '')) || 0;
    li.style.transform = '';
    li.classList.remove('is-dragging');
    list.classList.remove('is-sorting');
    if (offset && !reduceMotion()) {
      li.animate([{ transform: `translateY(${offset}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.34, 1.25, 0.64, 1)' });
    }
    const before = works.map((w) => w.id).join();
    orderFromDom();
    if (works.map((w) => w.id).join() !== before) {
      dirty = true;
      say(`Moved to position ${position(li)} of ${works.length}.`);
    }
    drag = null;
  }
  list.addEventListener('pointerup', drop);
  list.addEventListener('pointercancel', drop);

  $('[data-newest]', form).addEventListener('click', () => {
    works.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || (a.id < b.id ? 1 : -1));
    dirty = true;
    paintWorks();
    say('Sorted newest first.');
  });

  // ── Save ──

  $('[data-cancel]', form).addEventListener('click', () => sheet.close());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    showErrors(form, null);
    if (!dirty) {
      sheet.close();
      return;
    }
    busy(submit, true);
    try {
      await api('PUT', '/me/arrangement', {
        collections: collections.map((c) => ({ key: c.key, title: c.title })),
        works: works.map((w) => ({ id: w.id, collection: w.collection || null })),
      });
      sheet.close();
      toast('Your profile is arranged.');
      onSaved?.();
    } catch (err) {
      busy(submit, false);
      showErrors(form, err);
      if (err.status === 409) $('[data-error="form"]', form).scrollIntoView({ block: 'nearest' });
    }
  });

  paintCollections();
  paintWorks();
}

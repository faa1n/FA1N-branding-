import {
  $,
  $$,
  api,
  avatar,
  busy,
  encodeCompact,
  getMe,
  h,
  icon,
  initPage,
  loadImage,
  needsConfirmation,
  onMe,
  openSheet,
  resendConfirmation,
  scaled,
  setMe,
  showErrors,
  signInUrl,
  site,
  siteHost as host,
  toast,
  watchUsername,
} from './core.js';

initPage();

const root = $('#settings');
const BIO_MAX = 280;

// The networks a profile can link to, in the order the profile shows them. The server checks and stores
// only the handle; people may also paste a whole address.
const NETWORKS = [
  ['instagram', 'Instagram', 'instagram.com/'],
  ['behance', 'Behance', 'behance.net/'],
  ['dribbble', 'Dribbble', 'dribbble.com/'],
  ['x', 'X', 'x.com/'],
  ['linkedin', 'LinkedIn', 'linkedin.com/in/'],
  ['tiktok', 'TikTok', 'tiktok.com/@'],
  ['youtube', 'YouTube', 'youtube.com/@'],
];
const handleOf = (user, key) => (user.links || []).find((l) => l.network === key)?.handle || '';

function render(user) {
  document.title = `Settings · ${site.name}`;
  root.innerHTML = String(h`
    <div class="fx-settings">
      <nav class="fx-settings__nav" aria-label="Settings">
        <p class="fx-eyebrow">Settings</p>
        <a href="#profile" aria-current="true">${icon.user()}Profile</a>
        <a href="#email">${icon.globe()}E-mail</a>
        <a href="#notifications">${icon.bell()}Notifications</a>
        <a href="#password">${icon.settings()}Password</a>
        <a href="#delete">${icon.trash()}Delete account</a>
      </nav>

      <div class="fx-settings__body">
        <section class="fx-panel" id="profile" aria-labelledby="profile-title">
          <h2 id="profile-title">Profile</h2>
          <p>Everything here is public. It is what people see at the top of your page.</p>

          <div class="fx-avatar-edit">
            <span class="fx-orbit" data-avatar>${avatar(user, 'xl')}</span>
            <div>
              <b>Profile picture</b>
              <p class="fx-hint">A square crop of any photo. You place it after choosing.</p>
              <div class="fx-avatar-edit__actions">
                <button class="fx-btn fx-btn--sm" type="button" data-pick>${icon.upload()}Choose a photo</button>
                <button class="fx-btn fx-btn--sm fx-btn--quiet" type="button" data-remove ${user.avatarUrl ? '' : 'hidden'}>Remove</button>
              </div>
              <input type="file" accept="image/png,image/jpeg,image/webp" data-file hidden>
            </div>
          </div>

          <form class="fx-form" data-form="profile" novalidate>
            <div class="fx-cols">
              <label class="fx-field"><span class="fx-label">Name</span>
                <input class="fx-input" name="displayName" autocomplete="name" maxlength="48" required value="${user.displayName}">
                <p class="fx-error" data-error="displayName"></p></label>
              <label class="fx-field"><span class="fx-label">Username</span>
                <span class="fx-prefix"><span>@</span><input class="fx-input" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" required value="${user.username}"></span>
                <p class="fx-ok" data-username-ok></p>
                <p class="fx-error" data-error="username"></p></label>
            </div>
            <label class="fx-field"><span class="fx-label"><span>Bio</span><span data-count></span></span>
              <textarea class="fx-textarea" name="bio" maxlength="${BIO_MAX}" rows="3" placeholder="What you make, where, and why.">${user.bio || ''}</textarea>
              <p class="fx-error" data-error="bio"></p></label>
            <div class="fx-cols">
              <label class="fx-field"><span class="fx-label">Location</span>
                <input class="fx-input" name="location" maxlength="48" placeholder="City, country" value="${user.location || ''}">
                <p class="fx-error" data-error="location"></p></label>
              <label class="fx-field"><span class="fx-label">Website</span>
                <input class="fx-input" name="website" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="200" placeholder="yoursite.com" value="${user.website || ''}">
                <p class="fx-error" data-error="website"></p></label>
            </div>
            <fieldset class="fx-links-edit">
              <legend class="fx-label">Elsewhere</legend>
              <p class="fx-hint">Optional. Type your handle, or paste the address of your page.</p>
              <div class="fx-links-edit__grid">
                ${NETWORKS.map(
                  ([key, label, prefix]) => h`<label class="fx-field"><span class="fx-label">${label}</span>
                    <span class="fx-prefix"><span>${prefix}</span><input class="fx-input" name="link-${key}" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="200" value="${handleOf(user, key)}"></span>
                    <p class="fx-error" data-error="link-${key}"></p></label>`,
                )}
              </div>
            </fieldset>
            <p class="fx-error" data-error="form"></p>
            <div class="fx-formbar">
              <span class="fx-hint" data-public>Public at <a class="fx-link" href="/@${user.username}">${host}/@${user.username}</a></span>
              <button class="fx-btn fx-btn--primary" type="submit">Save profile</button>
            </div>
          </form>
        </section>

        <section class="fx-panel" id="email" aria-labelledby="email-title">
          <h2 id="email-title">E-mail</h2>
          <p>Where confirmation and password-reset links go. It is never shown on your profile.</p>
          <div data-email-status></div>
          <form class="fx-form" data-form="email" novalidate>
            <div class="fx-cols">
              <label class="fx-field"><span class="fx-label">E-mail</span>
                <input class="fx-input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required value="${user.email}">
                <p class="fx-error" data-error="email"></p></label>
              ${user.hasPassword ? h`<label class="fx-field"><span class="fx-label">Your password</span>
                <input class="fx-input" type="password" name="password" autocomplete="current-password" required>
                <p class="fx-error" data-error="password"></p></label>` : ''}
            </div>
            <p class="fx-error" data-error="form"></p>
            <div class="fx-formbar"><button class="fx-btn" type="submit">Change e-mail</button></div>
          </form>
        </section>

        <section class="fx-panel" id="notifications" aria-labelledby="notifications-title">
          <h2 id="notifications-title">Notifications</h2>
          <p>New followers and appreciations always collect under the bell at the top of every page.</p>
          <label class="fx-check"><input type="checkbox" name="notifyEmail" data-digest ${user.notifyEmail ? 'checked' : ''}>
            <span><strong>Weekly summary by e-mail</strong>A short note of who followed you and what people appreciated. At most once a week, and only when something new happened that you have not seen on the site.</span></label>
        </section>

        <section class="fx-panel" id="password" aria-labelledby="password-title">
          <h2 id="password-title">Password</h2>
          <p>${user.hasPassword ? 'Changing it signs you out on every other device.' : 'You sign in with Google. Add a password to also sign in with your e-mail or username.'}</p>
          <form class="fx-form" data-form="password" novalidate>
            <input type="text" name="username" autocomplete="username" value="${user.email}" hidden>
            <div class="fx-cols">
              ${user.hasPassword ? h`<label class="fx-field"><span class="fx-label">Current password</span>
                <input class="fx-input" type="password" name="currentPassword" autocomplete="current-password" required>
                <p class="fx-error" data-error="currentPassword"></p></label>` : ''}
              <label class="fx-field"><span class="fx-label">New password</span>
                <input class="fx-input" type="password" name="newPassword" autocomplete="new-password" minlength="8" required>
                <span class="fx-hint">At least 8 characters.</span>
                <p class="fx-error" data-error="newPassword"></p></label>
            </div>
            <p class="fx-error" data-error="form"></p>
            <div class="fx-formbar"><button class="fx-btn" type="submit">${user.hasPassword ? 'Change password' : 'Add password'}</button></div>
          </form>
        </section>

        <section class="fx-panel" id="delete" aria-labelledby="delete-title">
          <h2 id="delete-title">Delete account</h2>
          <p>Removes your profile, every work you published and the appreciations you gave. There is no undo.</p>
          <div class="fx-formbar"><button class="fx-btn" type="button" data-delete>${icon.trash()}Delete my account</button></div>
        </section>
      </div>
    </div>`);

  wireProfile(user);
  wireEmail();
  wireNotifications();
  wirePassword();
  $('[data-delete]', root).addEventListener('click', () => deleteAccount(getMe()));
  wireNav();
}

// ───────────── Profile ─────────────

function wireProfile(user) {
  const form = $('[data-form="profile"]', root);
  const bio = form.bio;
  const count = $('[data-count]', form);
  const paintCount = () => {
    count.textContent = `${bio.value.length} / ${BIO_MAX}`;
  };
  bio.addEventListener('input', paintCount);
  paintCount();

  // Username: tell at once whether the new one is free.
  const ok = $('[data-username-ok]', form);
  watchUsername({ input: form.username, ok, err: $('[data-error="username"]', form), current: () => getMe()?.username });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    showErrors(form, null);
    ok.textContent = '';
    busy(submit, true);
    try {
      const { user: next } = await api('PATCH', '/me/profile', {
        displayName: form.displayName.value,
        username: form.username.value,
        bio: form.bio.value,
        location: form.location.value,
        website: form.website.value,
        links: Object.fromEntries(NETWORKS.map(([key]) => [key, form[`link-${key}`].value])),
      });
      setMe(next);
      form.website.value = next.website || '';
      for (const [key] of NETWORKS) form[`link-${key}`].value = handleOf(next, key);
      form.displayName.value = next.displayName;
      $('[data-public]', form).innerHTML = String(h`Public at <a class="fx-link" href="/@${next.username}">${host}/@${next.username}</a>`);
      toast('Profile saved.');
    } catch (err2) {
      showErrors(form, err2);
    } finally {
      busy(submit, false);
    }
  });

  // Picture
  const file = $('[data-file]', root);
  $('[data-pick]', root).addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (f) cropAvatar(f);
  });
  const remove = $('[data-remove]', root);
  remove.addEventListener('click', async () => {
    busy(remove, true);
    try {
      const { user: next } = await api('DELETE', '/me/avatar');
      setMe(next);
      toast('Profile picture removed.');
    } catch (err2) {
      toast(err2.message);
    } finally {
      busy(remove, false);
    }
  });

  onMe((me) => {
    if (!me) return;
    $('[data-avatar]', root).innerHTML = String(avatar(me, 'xl'));
    remove.hidden = !me.avatarUrl;
  });
  void user;
}

// ───────────── Notifications ─────────────

function wireNotifications() {
  const box = $('[data-digest]', root);
  box.addEventListener('change', async () => {
    const on = box.checked;
    box.disabled = true;
    try {
      const { user: next } = await api('PATCH', '/me/preferences', { notifyEmail: on });
      setMe(next);
      toast(on ? 'The weekly summary is on.' : 'No more weekly e-mails.');
    } catch (err) {
      box.checked = !on;
      toast(err.message);
    } finally {
      box.disabled = false;
    }
  });
}

// Square crop: drag to place, slider / wheel / pinch to zoom, arrow keys for fine moves.
async function cropAvatar(file) {
  let img;
  const url = URL.createObjectURL(file);
  try {
    img = await loadImage(url);
  } catch {
    toast('Could not open that image. Use a PNG, JPEG or WebP file.');
    return;
  } finally {
    URL.revokeObjectURL(url);
  }

  const src = scaled(img, 2048);
  const iw = src.width;
  const ih = src.height;
  const VIEW = 640;
  const base = Math.max(VIEW / iw, VIEW / ih);
  let zoom = 1;
  let cx = iw / 2;
  let cy = ih / 2;

  const sheet = openSheet({
    label: 'Profile picture',
    content: h`
      <h2>Place your picture</h2>
      <p>Drag the photo to frame it in the circle.</p>
      <div class="fx-crop" tabindex="0" role="img" aria-label="Picture position. Arrow keys move it, plus and minus zoom."><canvas width="${VIEW}" height="${VIEW}"></canvas></div>
      <label class="fx-field fx-crop__zoom"><span class="fx-label"><span>Zoom</span><output>100%</output></span>
        <input class="fx-range" type="range" min="1" max="4" step="0.01" value="1"></label>
      <div class="fx-sheet__actions">
        <button class="fx-btn" type="button" data-cancel>Cancel</button>
        <button class="fx-btn fx-btn--primary" type="button" data-save>Save picture</button>
      </div>`,
  });

  const canvas = $('canvas', sheet.body);
  const ctx = canvas.getContext('2d');
  const range = $('.fx-range', sheet.body);
  const out = $('output', sheet.body);
  const box = $('.fx-crop', sheet.body);

  const span = () => VIEW / (base * zoom); // side of the visible square, in image pixels
  const draw = () => {
    const half = span() / 2;
    cx = Math.min(Math.max(cx, half), iw - half);
    cy = Math.min(Math.max(cy, half), ih - half);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0B0B0C';
    ctx.fillRect(0, 0, VIEW, VIEW);
    ctx.drawImage(src, cx - half, cy - half, half * 2, half * 2, 0, 0, VIEW, VIEW);
  };
  const setZoom = (z) => {
    zoom = Math.min(4, Math.max(1, z));
    range.value = String(zoom);
    out.textContent = `${Math.round(zoom * 100)}%`;
    draw();
  };
  draw();

  range.addEventListener('input', () => setZoom(Number(range.value)));

  const points = new Map();
  let pinch = null;
  const distance = () => {
    const [a, b] = [...points.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };
  box.addEventListener('pointerdown', (e) => {
    box.setPointerCapture(e.pointerId);
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = points.size === 2 ? { d: distance(), zoom } : null;
  });
  box.addEventListener('pointermove', (e) => {
    const last = points.get(e.pointerId);
    if (!last) return;
    if (points.size === 2 && pinch) {
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      setZoom((pinch.zoom * distance()) / pinch.d);
      return;
    }
    const k = VIEW / box.clientWidth / (base * zoom);
    cx -= (e.clientX - last.x) * k;
    cy -= (e.clientY - last.y) * k;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    draw();
  });
  const lift = (e) => {
    points.delete(e.pointerId);
    pinch = null;
  };
  box.addEventListener('pointerup', lift);
  box.addEventListener('pointercancel', lift);
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setZoom(zoom * Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
  box.addEventListener('keydown', (e) => {
    const step = (e.shiftKey ? 48 : 12) / (base * zoom);
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      cx += moves[e.key][0];
      cy += moves[e.key][1];
      draw();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setZoom(zoom * 1.1);
    } else if (e.key === '-') {
      e.preventDefault();
      setZoom(zoom / 1.1);
    }
  });

  $('[data-cancel]', sheet.body).addEventListener('click', () => sheet.close());
  const save = $('[data-save]', sheet.body);
  save.addEventListener('click', async () => {
    busy(save, true);
    sheet.dismissible = false;
    try {
      const side = Math.max(1, Math.round(span()));
      const crop = document.createElement('canvas');
      crop.width = side;
      crop.height = side;
      const c = crop.getContext('2d');
      c.imageSmoothingQuality = 'high';
      c.drawImage(src, Math.round(cx - side / 2), Math.round(cy - side / 2), side, side, 0, 0, side, side);
      const blob = await encodeCompact(scaled(crop, 512), 0.9);
      const form = new FormData();
      form.append('avatar', blob, blob.type === 'image/webp' ? 'avatar.webp' : 'avatar.jpg');
      const { user } = await api('POST', '/me/avatar', form);
      setMe(user);
      sheet.dismissible = true;
      sheet.close();
      toast('Profile picture updated.');
    } catch (err) {
      sheet.dismissible = true;
      busy(save, false);
      toast(err.message);
    }
  });
}

// ───────────── E-mail and password ─────────────

// Says whether the address is confirmed, with a way to send the link again.
function paintEmailStatus() {
  const slot = $('[data-email-status]', root);
  const me = getMe();
  if (!slot || !me) return;
  if (!site.confirmEmail) {
    slot.innerHTML = '';
    return;
  }
  slot.innerHTML = String(
    needsConfirmation(me)
      ? h`<div class="fx-notice fx-email-status"><p><strong>Not confirmed yet.</strong> We sent a link to <b>${me.email}</b>. Until you open it, your works stay out of Explore and you cannot appreciate or follow.</p>
          <button class="fx-btn fx-btn--sm" type="button" data-resend>${icon.mail()}Send it again</button></div>`
      : h`<p class="fx-ok fx-email-status">${icon.check()}Confirmed.</p>`,
  );
  const resend = $('[data-resend]', slot);
  if (resend) resend.addEventListener('click', () => resendConfirmation(resend));
}

function wireEmail() {
  paintEmailStatus();
  onMe(paintEmailStatus);
  const form = $('[data-form="email"]', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    showErrors(form, null);
    busy(submit, true);
    try {
      const res = await api('PATCH', '/me/email', { email: form.email.value, password: form.password?.value });
      setMe(res.user);
      if (form.password) form.password.value = '';
      form.email.value = res.user.email;
      if (!res.changed) toast('That is already your e-mail.');
      else if (needsConfirmation(res.user)) toast(`E-mail changed. Open the link we sent to ${res.user.email} to confirm it.`, { duration: 6000 });
      else toast('E-mail changed.');
    } catch (err) {
      showErrors(form, err);
    } finally {
      busy(submit, false);
    }
  });
}

function wirePassword() {
  const form = $('[data-form="password"]', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type="submit"]', form);
    showErrors(form, null);
    busy(submit, true);
    try {
      const first = !form.currentPassword;
      await api('POST', '/me/password', { currentPassword: form.currentPassword?.value, newPassword: form.newPassword.value });
      if (first) {
        // The form now needs the current-password field: draw the page again with the account as it is.
        toast('Password added. You can sign in with it or with Google.');
        setTimeout(() => location.reload(), 1200);
        return;
      }
      form.currentPassword.value = '';
      form.newPassword.value = '';
      toast('Password changed. Other devices are signed out.');
    } catch (err) {
      showErrors(form, err);
    } finally {
      busy(submit, false);
    }
  });
}

// ───────────── Delete ─────────────

function deleteAccount(user) {
  const sheet = openSheet({
    label: 'Delete account',
    content: h`
      <h2>Delete your account?</h2>
      <p>Your profile at ${host}/@${user.username}, every work on it and every appreciation you gave are removed for good.</p>
      <form class="fx-form" novalidate>
        <label class="fx-field"><span class="fx-label"><span>Type ${user.username} to confirm</span></span>
          <input class="fx-input" name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        ${user.hasPassword ? h`<label class="fx-field"><span class="fx-label">Your password</span>
          <input class="fx-input" type="password" name="password" autocomplete="current-password" required>
          <p class="fx-error" data-error="password"></p></label>` : ''}
        <p class="fx-error" data-error="form"></p>
        <div class="fx-sheet__actions">
          <button class="fx-btn" type="button" data-cancel>Keep my account</button>
          <button class="fx-btn fx-btn--primary" type="submit" disabled>Delete for good</button>
        </div>
      </form>`,
  });
  const form = $('form', sheet.body);
  const submit = $('[type="submit"]', form);
  const ready = () => {
    submit.disabled = form.confirm.value.trim().toLowerCase() !== user.username || (form.password && !form.password.value);
  };
  form.confirm.addEventListener('input', ready);
  form.password?.addEventListener('input', ready);
  $('[data-cancel]', form).addEventListener('click', () => sheet.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    showErrors(form, null);
    busy(submit, true);
    try {
      await api('DELETE', '/me', { password: form.password?.value, username: form.confirm.value });
      setMe(null);
      location.href = '/?goodbye=1';
    } catch (err) {
      busy(submit, false);
      showErrors(form, err);
      ready();
    }
  });
}

// ───────────── Side navigation follows the scroll ─────────────

function wireNav() {
  const links = $$('.fx-settings__nav a', root);
  const panels = links.map((a) => $(a.getAttribute('href'), root));
  const mark = (id) => links.forEach((a) => a.setAttribute('aria-current', String(a.getAttribute('href') === `#${id}`)));
  const io = new IntersectionObserver(
    (entries) => {
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (seen[0]) mark(seen[0].target.id);
    },
    { rootMargin: '-20% 0px -60% 0px' },
  );
  panels.forEach((p) => p && io.observe(p));
  links.forEach((a) => a.addEventListener('click', () => mark(a.getAttribute('href').slice(1))));
  if (location.hash && $(location.hash, root)) {
    requestAnimationFrame(() => $(location.hash, root).scrollIntoView());
    mark(location.hash.slice(1));
  }
}

const user = getMe();
if (!user) location.replace(signInUrl('/settings'));
else render(user);

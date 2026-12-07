import { $, api, busy, getMe, h, humanCheck, initPage, page, setMe, showErrors, site, siteHost, watchUsername } from './core.js';

initPage();

const panel = $('#auth');
const mode = location.pathname.replace(/^\//, '');
const params = new URLSearchParams(location.search);
const nextParam = params.get('next');
// Follow ?next= only when it stays on this site ("/\host" and tabs/newlines would let it leave).
const next =
  nextParam && nextParam.startsWith('/') && !/[\\\u0000-\u001f\u007f]/.test(nextParam) && new URL(nextParam, location.origin).origin === location.origin && !nextParam.startsWith('//')
    ? nextParam
    : null;

const passwordField = (name, label, autocomplete, hint = '') => h`
  <label class="fx-field"><span class="fx-label">${label}</span>
    <span class="fx-pw">
      <input class="fx-input" type="password" name="${name}" autocomplete="${autocomplete}" required minlength="8" maxlength="200">
      <button type="button" data-reveal aria-label="Show password">Show</button>
    </span>
    ${hint ? h`<span class="fx-hint">${hint}</span>` : ''}
    <p class="fx-error" data-error="${name}"></p>
  </label>`;

const withNext = (path) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

// Sign in with Google: one button above the form, shown once the site owner has set the Google keys.
// The four-colour G is Google's own mark, which its sign-in guidelines ask for on this button.
const googleMark = h`<svg class="fx-google__g" viewBox="0 0 18 18" aria-hidden="true" width="18" height="18">
  <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"/>
  <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"/>
  <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"/>
  <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"/>
</svg>`;
const googleErrors = {
  google_failed: 'Google sign-in did not finish. Try again.',
  google_email: 'Google did not confirm an e-mail for that account. Use another account, or sign up with e-mail.',
  google_off: 'Google sign-in is not set up on this site yet.',
  suspended: 'This account is suspended.',
  signups_closed: 'New accounts are closed for now.',
};
const googleBlock = () => {
  const error = googleErrors[params.get('error')] || '';
  if (!site.google) return error ? h`<p class="fx-error fx-google__error">${error}</p>` : '';
  return h`
    ${error ? h`<p class="fx-error fx-google__error">${error}</p>` : ''}
    <a class="fx-btn fx-btn--lg fx-btn--block fx-google" href="${withNext('/auth/google')}">${googleMark}<span>Continue with Google</span></a>
    <p class="fx-or"><span>or with e-mail</span></p>`;
};

const unsubscribed = (already = false) => h`
  <p class="fx-eyebrow">${site.name} e-mail</p>
  <h1>${already ? 'Already off.' : 'Done. No more weekly e-mails.'}</h1>
  <p>Your notifications still collect on the site, under the bell. To get the summary again, switch it on in Settings.</p>
  <a class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" href="${getMe() ? '/settings#notifications' : '/signin?next=%2Fsettings%23notifications'}">${getMe() ? 'Open Settings' : 'Sign in'}</a>
  <p class="fx-auth__alt"><a class="fx-link" href="/">Open the Studio</a></p>`;

const views = {
  signin: () => h`
    <p class="fx-eyebrow">${site.name} account</p>
    <h1>Welcome back.</h1>
    <p>Sign in to publish your posters and keep your portfolio.</p>
    ${googleBlock()}
    <form class="fx-form" novalidate>
      <label class="fx-field"><span class="fx-label">E-mail or username</span>
        <input class="fx-input" name="login" autocomplete="username" autocapitalize="off" spellcheck="false" required autofocus>
        <p class="fx-error" data-error="login"></p></label>
      ${passwordField('password', 'Password', 'current-password')}
      <div class="fx-auth__row"><span></span><a class="fx-link" href="/forgot-password">Forgot your password?</a></div>
      <p class="fx-error" data-error="form"></p>
      <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="submit">Sign in</button>
    </form>
    ${site.signups ? h`<p class="fx-auth__alt">New here? <a class="fx-link" href="${withNext('/signup')}">Create an account</a></p>` : ''}`,

  signup: () => h`
    <p class="fx-eyebrow">${site.name} account</p>
    <h1>Make your portfolio.</h1>
    <p>One account: a public profile, and every poster you publish from the Studio hangs on it.</p>
    ${googleBlock()}
    <form class="fx-form" novalidate>
      <label class="fx-field"><span class="fx-label">Your name</span>
        <input class="fx-input" name="displayName" autocomplete="name" maxlength="48" required autofocus placeholder="The name people will see">
        <p class="fx-error" data-error="displayName"></p></label>
      <label class="fx-field"><span class="fx-label">Username</span>
        <span class="fx-prefix"><span>${siteHost}/@</span><input class="fx-input" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="24" required></span>
        <p class="fx-ok" data-username-ok></p>
        <p class="fx-error" data-error="username"></p></label>
      <label class="fx-field"><span class="fx-label">E-mail</span>
        <input class="fx-input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required>
        <p class="fx-error" data-error="email"></p></label>
      ${passwordField('password', 'Password', 'new-password', 'At least 8 characters.')}
      <div class="fx-human" data-human></div>
      <p class="fx-error" data-error="form"></p>
      <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="submit">Create account</button>
      <p class="fx-fine">By creating an account you agree to the <a class="fx-link" href="/terms">terms</a>, and to publish only work made from images you have the right to use. See how we treat your data in the <a class="fx-link" href="/privacy">privacy notice</a>.</p>
    </form>
    <p class="fx-auth__alt">Already have an account? <a class="fx-link" href="${withNext('/signin')}">Sign in</a></p>`,

  'forgot-password': () => h`
    <p class="fx-eyebrow">${site.name} account</p>
    <h1>Reset your password.</h1>
    <p>Enter the e-mail of your account. We will send you a link to choose a new password.</p>
    <form class="fx-form" novalidate>
      <label class="fx-field"><span class="fx-label">E-mail</span>
        <input class="fx-input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" required autofocus>
        <p class="fx-error" data-error="email"></p></label>
      <p class="fx-error" data-error="form"></p>
      <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="submit">Send the link</button>
    </form>
    <p class="fx-auth__alt">Remembered it? <a class="fx-link" href="/signin">Sign in</a></p>`,

  // Where the link in the confirmation e-mail lands. The server has already checked the token.
  'confirm-email': () => {
    const state = page?.confirm?.state || 'invalid';
    const me = getMe();
    if (state === 'invalid') {
      return h`
        <p class="fx-eyebrow">${site.name} account</p>
        <h1>This link did not work.</h1>
        <p>It has expired, or it was already used, or the account now has another e-mail address. ${me
          ? 'Send a fresh link from Settings.'
          : 'Sign in, then send a fresh link from Settings.'}</p>
        <a class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" href="${me ? '/settings#email' : '/signin?next=%2Fsettings%23email'}">${me ? 'Open Settings' : 'Sign in'}</a>`;
    }
    const username = page.confirm.username || me?.username;
    return h`
      <p class="fx-eyebrow">${site.name} account</p>
      <h1>${state === 'already' ? 'Already confirmed.' : 'E-mail confirmed.'}</h1>
      <p>Your works now show in Explore, and you can appreciate and follow other people.</p>
      ${username
        ? h`<a class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" href="/@${username}">Go to your profile</a>`
        : h`<a class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" href="/signin">Sign in</a>`}
      <p class="fx-auth__alt"><a class="fx-link" href="/">Open the Studio</a></p>`;
  },

  // Where "Unsubscribe" in the weekly e-mail lands. Nothing changes until the button is pressed,
  // because mail scanners open links on their own.
  unsubscribe: () => {
    const state = page?.unsubscribe || {};
    const me = getMe();
    if (!state.valid) {
      return h`
        <p class="fx-eyebrow">${site.name} e-mail</p>
        <h1>This link did not work.</h1>
        <p>It may be from an older e-mail. You can turn the weekly summary off in Settings at any time.</p>
        <a class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" href="${me ? '/settings#notifications' : '/signin?next=%2Fsettings%23notifications'}">${me ? 'Open Settings' : 'Sign in'}</a>`;
    }
    if (!state.on) return unsubscribed(true);
    return h`
      <p class="fx-eyebrow">${site.name} e-mail</p>
      <h1>Stop the weekly summary?</h1>
      <p>Once a week, <b>${state.email}</b> gets a short note of who followed you and which works people appreciated. Nothing else is sent, apart from e-mails about your account itself.</p>
      <form class="fx-form" novalidate>
        <p class="fx-error" data-error="form"></p>
        <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="submit">Stop the weekly e-mail</button>
      </form>
      <p class="fx-auth__alt"><a class="fx-link" href="/">Keep it, and open the Studio</a></p>`;
  },

  'reset-password': () => h`
    <p class="fx-eyebrow">${site.name} account</p>
    <h1>Choose a new password.</h1>
    <p>After this, you are signed in here and signed out everywhere else.</p>
    <form class="fx-form" novalidate>
      ${passwordField('password', 'New password', 'new-password', 'At least 8 characters.')}
      <p class="fx-error" data-error="form"></p>
      <button class="fx-btn fx-btn--primary fx-btn--lg fx-btn--block" type="submit">Save and sign in</button>
    </form>`,
};

panel.innerHTML = String((views[mode] || views.signin)());
// The token has done its job; keep it out of the address bar and the history.
if (mode === 'confirm-email') history.replaceState(null, '', '/confirm-email');
const unsubscribeToken = params.get('token') || '';
// A Google error has been shown; a reload should not show it again.
if (params.has('error')) {
  params.delete('error');
  history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : ''));
}
if (mode === 'unsubscribe') history.replaceState(null, '', '/unsubscribe');
const form = $('form', panel);
const human = mode === 'signup' && form ? humanCheck($('[data-human]', form)) : null;

panel.querySelectorAll('[data-reveal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = btn.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Hide' : 'Show';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
});

const go = (user) => {
  location.href = next || `/@${user.username}${mode === 'signup' ? '?welcome=1' : ''}`;
};

// Sign-up: suggest a username from the name, and say at once whether it is free.
if (mode === 'signup' && form) {
  watchUsername({
    input: form.username,
    ok: $('[data-username-ok]', form),
    err: $('[data-error="username"]', form),
    nameInput: form.displayName,
  });
}

form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const submit = $('[type="submit"]', form);
  showErrors(form, null);
  busy(submit, true);
  try {
    if (mode === 'signup') {
      const { user } = await api('POST', '/auth/signup', {
        displayName: form.displayName.value,
        username: form.username.value,
        email: form.email.value,
        password: form.password.value,
        turnstileToken: human ? await human.token() : undefined,
      });
      setMe(user);
      go(user);
    } else if (mode === 'forgot-password') {
      const res = await api('POST', '/auth/forgot', { email: form.email.value });
      panel.innerHTML = String(h`
        <p class="fx-eyebrow">${site.name} account</p>
        <h1>Check your inbox.</h1>
        <p>If an account uses <b>${form.email.value}</b>, a link to choose a new password is on its way. It works for one hour.</p>
        ${res.emailEnabled ? '' : h`<p class="fx-notice"><strong>E-mail is not set up on this server yet.</strong> The site owner can find the link in the server log.</p>`}
        <p class="fx-auth__alt"><a class="fx-link" href="/signin">Back to sign in</a></p>`);
    } else if (mode === 'unsubscribe') {
      await api('POST', '/unsubscribe', { token: unsubscribeToken });
      const me = getMe();
      if (me) setMe({ ...me, notifyEmail: false });
      panel.innerHTML = String(unsubscribed());
    } else if (mode === 'reset-password') {
      const { user } = await api('POST', '/auth/reset', { token: params.get('token') || '', password: form.password.value });
      setMe(user);
      go(user);
    } else {
      const { user } = await api('POST', '/auth/signin', { login: form.login.value, password: form.password.value });
      setMe(user);
      go(user);
    }
  } catch (err) {
    busy(submit, false);
    showErrors(form, err);
    human?.reset();
  }
});

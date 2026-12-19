// HTML routes. Pages are plain files in public/; the server fills in the title, link-preview tags,
// the working name and the data the page needs, so a shared link shows the artwork and the page paints at once.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { isAdmin, isConfirmed } from './auth.js';
import { config } from './config.js';
import { mediaPath } from './images.js';
import { findActiveUser, findVisibleWork, mePayload, profilePayload, workPayload } from './payloads.js';
import { mediaHeaders } from './security.js';
import { analyticsName, analyticsTag, turnstileEnabled } from './thirdparty.js';
import { googleEnabled } from './google.js';
import { escapeHtml, safeNext, scriptJson, sha256 } from './util.js';
import { translateHtml, tr } from './i18n.js';

const templates = new Map();

function template(file) {
  if (config.isProd && templates.has(file)) return templates.get(file);
  const html = fs.readFileSync(path.join(config.publicDir, file), 'utf8');
  if (config.isProd) templates.set(file, html);
  return html;
}

const abs = (p) => (p && /^https?:\/\//.test(p) ? p : `${config.publicUrl}${p || '/'}`);
const cssString = (s) => `"${String(s).replace(/[\\"]/g, '\\$&').replace(/[<>\r\n]/g, '')}"`;

function clip(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

// An Arabic page uses its own file when there is one (terms.ar.html); otherwise the English file, translated.
function pageFile(file, lang) {
  if (lang !== 'ar') return file;
  const ar = file.replace(/\.html$/, '.ar.html');
  return fs.existsSync(path.join(config.publicDir, ar)) ? ar : file;
}

export function renderPage(req, res, file, opts = {}) {
  const lang = req.lang === 'ar' ? 'ar' : 'en';
  const title = tr(lang, opts.title || `${config.siteName} · Photo to geometric poster generator`);
  const description = clip(
    tr(lang, opts.description || 'Turn your photo into a measured geometric poster, then publish it to your own portfolio for anyone to see.'),
    200,
  );
  const url = abs(opts.path || req.path);
  const image = opts.image ? abs(opts.image) : abs('/platform/og-default.jpg');

  const head = [
    `<meta property="og:site_name" content="${escapeHtml(config.siteName)}">`,
    `<meta property="og:type" content="${opts.ogType || 'website'}">`,
    `<meta property="og:title" content="${escapeHtml(opts.ogTitle ? tr(lang, opts.ogTitle) : title)}">`,
    `<meta property="og:locale" content="${lang === 'ar' ? 'ar_AR' : 'en_US'}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(url)}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    opts.imageWidth ? `<meta property="og:image:width" content="${opts.imageWidth}">` : '',
    opts.imageHeight ? `<meta property="og:image:height" content="${opts.imageHeight}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    // Add to Home Screen: the app opens full screen, under its own name and icon.
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(config.siteName)}">`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="black">`,
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    opts.noindex ? '<meta name="robots" content="noindex">' : '',
    `<style id="fx-brand">:root{--fa1n-name:${cssString(config.siteName)};--fa1n-sign:${cssString(config.siteSign)}}</style>`,
    `<script>window.__FA1N__=${scriptJson({
      me: mePayload(req.app.locals.repo, req.user),
      site: {
        name: config.siteName,
        sign: config.siteSign,
        url: config.publicUrl,
        signups: config.allowSignups,
        contact: config.contactEmail,
        confirmEmail: config.verifyEmail,
        turnstile: turnstileEnabled() ? config.turnstile.siteKey : null,
        google: googleEnabled(),
        lang,
      },
      page: opts.page || null,
    })}</script>`,
    // Pages whose address carries a secret token (password reset, e-mail confirmation) never load the counter.
    opts.analytics === false ? '' : analyticsTag(),
  ]
    .filter(Boolean)
    .join('\n  ');

  // <!--if:name-->…<!--/if:name--> keeps a passage only when that feature is on (the privacy page uses it).
  const features = { analytics: Boolean(analyticsName()), turnstile: turnstileEnabled(), confirm: config.verifyEmail };
  let html = template(pageFile(file, lang))
    .replace(/<!--if:(\w+)-->([\s\S]*?)<!--\/if:\1-->/g, (m, key, inner) => (features[key] ? inner : ''))
    .replaceAll('{{analytics}}', () => escapeHtml(analyticsName()))
    .replaceAll('{{title}}', () => escapeHtml(title))
    .replaceAll('{{description}}', () => escapeHtml(description));
  if (lang === 'ar') html = translateHtml(html);
  html = html.includes('<!--fx:head-->')
    ? html.replace('<!--fx:head-->', () => head)
    : html.replace('</head>', () => `  ${head}\n</head>`);

  res
    .status(opts.status || 200)
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(html);
}

// Link previews use the small JPEG copy of a work (WebP and multi-megabyte PNGs are not read everywhere).
function shareImage(work) {
  const k = Math.min(1, 800 / Math.max(work.width, work.height));
  return { image: work.images.thumb, imageWidth: Math.round(work.width * k), imageHeight: Math.round(work.height * k) };
}

export function renderNotFound(req, res) {
  renderPage(req, res, '404.html', { title: `Not found · ${config.siteName}`, status: 404, noindex: true });
}

export function createPages({ repo }) {
  const pages = express.Router();
  const name = config.siteName;

  pages.get('/', (req, res) => {
    renderPage(req, res, 'index.html', {
      ogTitle: `${name} · Turn your photo into a measured poster`,
      description:
        'Turn your photo into a measured geometric poster: circles, coordinates, connections and frames drawn from the image itself. Tune it, then publish it to your portfolio.',
    });
  });
  pages.get(['/studio', '/index.html'], (req, res) => res.redirect(301, '/'));

  pages.get('/explore', (req, res) => {
    renderPage(req, res, 'explore.html', {
      title: `Explore · ${name}`,
      description: `Posters made with ${name} and published by the people who made them.`,
      // Guests see a sign-in card here, nothing for a search engine to list.
      noindex: !req.user,
    });
  });

  pages.get('/@:username', (req, res) => {
    let user;
    try {
      user = findActiveUser(repo, req.params.username);
    } catch {
      return renderNotFound(req, res);
    }
    if (req.params.username !== user.username) return res.redirect(301, `/@${user.username}`);
    const data = profilePayload(repo, user, req.user);
    const cover = data.pinned || repo.listWorks({ userId: user.id, limit: 1 }).works[0];
    const count = data.stats.works;
    renderPage(req, res, 'profile.html', {
      title: `${user.display_name} (@${user.username}) · ${name}`,
      description: user.bio || `${count} ${count === 1 ? 'work' : 'works'} by ${user.display_name} on ${name}.`,
      ogType: 'profile',
      ...(cover ? shareImage(cover) : { image: data.user.avatarUrl }),
      path: `/@${user.username}`,
      // Search engines list people once they have confirmed their e-mail.
      noindex: !isConfirmed(user),
      page: { profile: data },
    });
  });

  pages.get('/p/:id', (req, res) => {
    let row;
    try {
      row = findVisibleWork(repo, req.params.id);
    } catch {
      return renderNotFound(req, res);
    }
    const data = workPayload(repo, row, req.user, req.ip);
    const w = data.work;
    renderPage(req, res, 'work.html', {
      title: `${tr(req.lang, '{title} by {name}', { title: w.title, name: w.author.displayName })} · ${name}`,
      description: w.caption || `A ${w.width} × ${w.height} px poster by ${w.author.displayName} (@${w.author.username}), made with ${name}.`,
      ogType: 'article',
      ...shareImage(w),
      path: `/p/${w.id}`,
      noindex: w.visibility === 'unlisted' || (config.verifyEmail && !row.a_verified),
      page: { work: data },
    });
  });

  pages.get('/p/:id/download', (req, res) => {
    let row;
    try {
      row = findVisibleWork(repo, req.params.id);
    } catch {
      return renderNotFound(req, res);
    }
    const file = mediaPath(row.original_key);
    if (!file || !fs.existsSync(file)) return renderNotFound(req, res);
    const base = `${row.title}`
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase()
      .slice(0, 60) || 'poster';
    mediaHeaders(res);
    res.set('Cache-Control', 'public, max-age=86400');
    res.attachment(`${base}-${name.toLowerCase()}${path.extname(file)}`);
    res.sendFile(file);
  });

  const authPage = (title) => (req, res) => {
    const path_ = req.path;
    if (req.user && (path_ === '/signin' || path_ === '/signup')) {
      const next = safeNext(req.query.next) || `/@${req.user.username}`;
      return res.redirect(302, next);
    }
    renderPage(req, res, 'auth.html', {
      title: `${title} · ${name}`,
      noindex: path_ !== '/signup' && path_ !== '/signin',
      analytics: path_ !== '/reset-password',
    });
  };
  pages.get('/signin', authPage('Sign in'));
  pages.get('/signup', authPage('Create your account'));
  pages.get('/forgot-password', authPage('Reset your password'));
  pages.get('/reset-password', authPage('Choose a new password'));

  // The link from the confirmation e-mail. It works on any device, signed in or not.
  pages.get('/confirm-email', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const user = token.length > 20 && token.length < 100 ? repo.confirmEmail(sha256(token)) : null;
    let state = user ? 'confirmed' : 'invalid';
    if (user && req.user?.id === user.id) req.user = user;
    if (!user && req.user && isConfirmed(req.user)) state = 'already';
    renderPage(req, res, 'auth.html', {
      title: `${state === 'invalid' ? 'Link expired' : 'E-mail confirmed'} · ${name}`,
      noindex: true,
      analytics: false,
      page: { confirm: { state, username: user?.username || null } },
    });
  });
  pages.get(['/login', '/register'], (req, res) => res.redirect(301, req.path === '/login' ? '/signin' : '/signup'));

  pages.get('/notifications', (req, res) => {
    if (!req.user) return res.redirect(302, '/signin?next=/notifications');
    renderPage(req, res, 'notifications.html', { title: `Notifications · ${name}`, noindex: true });
  });

  // The unsubscribe link from the weekly e-mail. Opening it changes nothing: the page asks first, because
  // mail scanners open links on their own.
  pages.get('/unsubscribe', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const user = token.length > 20 && token.length < 100 ? repo.userByEmailToken(token) : null;
    renderPage(req, res, 'auth.html', {
      title: `${tr(req.lang, 'E-mail settings')} · ${name}`,
      noindex: true,
      analytics: false,
      page: { unsubscribe: { valid: Boolean(user), on: Boolean(user?.notify_email), email: user ? user.email.replace(/^(.).*(@.*)$/, '$1…$2') : null } },
    });
  });

  pages.get('/settings', (req, res) => {
    if (!req.user) return res.redirect(302, '/signin?next=/settings');
    renderPage(req, res, 'settings.html', { title: `Settings · ${name}`, noindex: true });
  });

  // The moderation queue. Anyone who is not an admin gets the ordinary "not found" page.
  pages.get('/admin', (req, res) => {
    if (!req.user) return res.redirect(302, '/signin?next=/admin');
    if (!isAdmin(req.user)) return renderNotFound(req, res);
    renderPage(req, res, 'admin.html', { title: `Moderation · ${name}`, noindex: true });
  });

  pages.get('/terms', (req, res) => renderPage(req, res, 'terms.html', { title: `Terms · ${name}`, description: tr(req.lang, 'The rules for publishing on {name}.', { name }) }));
  pages.get('/privacy', (req, res) =>
    renderPage(req, res, 'privacy.html', { title: `Privacy · ${name}`, description: tr(req.lang, 'What {name} stores about you, and why.', { name }) }),
  );

  pages.get('/me', (req, res) => res.redirect(302, req.user ? `/@${req.user.username}` : '/signin?next=/me'));

  pages.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(
      ['User-agent: *', 'Allow: /', 'Disallow: /api/', 'Disallow: /settings', 'Disallow: /admin', 'Disallow: /reset-password', 'Disallow: /confirm-email', 'Disallow: /unsubscribe', 'Disallow: /notifications', 'Disallow: /offline', `Sitemap: ${config.publicUrl}/sitemap.xml`, ''].join('\n'),
    );
  });

  pages.get('/sitemap.xml', (req, res) => {
    const { users, works } = repo.sitemap(config.verifyEmail);
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const urls = [
      `<url><loc>${config.publicUrl}/</loc></url>`,
      ...users.map((u) => `<url><loc>${config.publicUrl}/@${escapeHtml(u.username)}</loc><lastmod>${day(u.updated_at)}</lastmod></url>`),
      ...works.map((w) => `<url><loc>${config.publicUrl}/p/${w.id}</loc><lastmod>${day(w.updated_at)}</lastmod></url>`),
    ];
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
  });

  // Installing the site as an app (Add to Home Screen). The name follows SITE_NAME.
  pages.get('/manifest.webmanifest', (req, res) => {
    const icon = (src, size, purpose) => ({ src, sizes: `${size}x${size}`, type: 'image/png', purpose });
    res
      .type('application/manifest+json')
      .set('Cache-Control', 'public, max-age=3600')
      .send(
        JSON.stringify({
          id: '/',
          name,
          short_name: name,
          description: config.siteTagline,
          lang: 'en',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#0B0B0C',
          theme_color: '#0B0B0C',
          categories: ['photo', 'design'],
          icons: [icon('/icon-192.png', 192, 'any'), icon('/icon-512.png', 512, 'any'), icon('/icon-maskable-512.png', 512, 'maskable')],
          shortcuts: [
            { name: 'Explore', url: '/explore', icons: [icon('/icon-192.png', 192, 'any')] },
            { name: 'Notifications', url: '/notifications', icons: [icon('/icon-192.png', 192, 'any')] },
          ],
        }),
      );
  });

  // What the installed app shows when there is no connection (kept by /sw.js). It carries no account data.
  pages.get('/offline', (req, res) => {
    res
      .type('html')
      .set('Cache-Control', 'no-cache')
      .send(template('offline.html').replaceAll('{{name}}', () => escapeHtml(name)));
  });

  // The editor bundle tries to load Vercel's analytics script; this server does not use it.
  pages.get('/_vercel/insights/script.js', (req, res) => {
    res.type('application/javascript').set('Cache-Control', 'public, max-age=86400').send('/* analytics disabled */\n');
  });

  return pages;
}

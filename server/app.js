import path from 'node:path';
import compression from 'compression';
import express from 'express';
import multer from 'multer';
import { createApi } from './api.js';
import { sessionMiddleware } from './auth.js';
import { config } from './config.js';
import { UPLOADS_DIR } from './images.js';
import { createGoogleRoutes } from './google.js';
import { createPages, renderNotFound, renderPage } from './pages.js';
import { createRepo } from './repo.js';
import { mediaHeaders, securityHeaders } from './security.js';
import { HttpError } from './util.js';
import { pickLang } from './i18n.js';

export function createApp({ db }) {
  const repo = createRepo(db);
  const app = express();
  app.locals.repo = repo;

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('strict routing', false);

  app.use(compression());
  app.use(securityHeaders);

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  // One address: www.<domain> and <domain> lead to whichever of the two PUBLIC_URL names
  // (sign-in cookies belong to one host, so a second address would sign people out).
  const home = new URL(config.publicUrl).hostname;
  const twin = home.startsWith('www.') ? home.slice(4) : `www.${home}`;
  app.use((req, res, next) => {
    if (req.hostname === twin && (req.method === 'GET' || req.method === 'HEAD')) {
      return res.redirect(301, `${config.publicOrigin}${req.originalUrl}`);
    }
    next();
  });

  // The language this visitor reads: their saved choice, or their browser's.
  app.use((req, res, next) => {
    req.lang = pickLang(req);
    next();
  });

  app.use(sessionMiddleware(repo));
  app.use('/api', createApi({ repo }));
  app.use(createGoogleRoutes({ repo }));

  // Uploaded images: file names are random and never reused, so they can be cached for good.
  app.use(
    '/media',
    express.static(UPLOADS_DIR, {
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
      immutable: true,
      maxAge: '365d',
      setHeaders: (res) => mediaHeaders(res),
    }),
  );

  app.use(createPages({ repo }));

  // Pages are served at clean addresses (/explore, /@name...), never as .html files.
  app.use((req, res, next) => {
    if (req.path.endsWith('.html')) return renderNotFound(req, res);
    next();
  });

  app.use(
    express.static(config.publicDir, {
      index: false,
      redirect: false,
      setHeaders(res, file) {
        const rel = path.relative(config.publicDir, file).split(path.sep).join('/');
        if (rel.startsWith('fonts/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        // Platform scripts import each other, so the browser re-checks them every time (a cheap 304 when unchanged).
        // So does Calligraphy, and its design list changes whenever a design is added.
        else if (rel.startsWith('platform/') || rel.startsWith('calligraphy/') || rel === 'presets/designs/designs.json') res.setHeader('Cache-Control', 'no-cache');
        else if (rel.startsWith('presets/')) res.setHeader('Cache-Control', 'public, max-age=86400');
        // The cut-out's runtime and models live in versioned folders, so they never change in place.
        else if (rel.startsWith('vendor/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        // The service worker is checked on every visit, so a new version reaches installed apps at once.
        else if (rel === 'sw.js') res.setHeader('Cache-Control', 'no-cache');
        else if (rel.startsWith('assets/') || rel.startsWith('image-assets-ys/')) res.setHeader('Cache-Control', 'public, max-age=604800');
        else res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      },
    }),
  );

  app.use((req, res) => renderNotFound(req, res));

  // One place turns every error into a clear answer: JSON for the API, a page for everything else.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    let code = err.code || 'server_error';
    let message = err.message || 'Something went wrong.';

    if (err instanceof multer.MulterError) {
      status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      code = 'upload_error';
      message = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large.' : 'The upload was not accepted.';
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      code = 'bad_json';
      message = 'The request was not valid JSON.';
    } else if (err.type === 'entity.too.large') {
      status = 413;
      code = 'too_large';
      message = 'The request is too large.';
    }

    // Errors the code raised on purpose (HttpError) keep their message; anything unexpected is logged and hidden.
    if (status >= 500 && !(err instanceof HttpError)) {
      console.error(`[error] ${req.method} ${req.originalUrl}`, err);
      code = 'server_error';
      message = 'Something went wrong on our side. Try again in a moment.';
    }
    if (res.headersSent) return;

    if (req.path.startsWith('/api/')) {
      return res.status(status).json({ error: { code, message, fields: err.fields } });
    }
    if (req.path.startsWith('/media/')) return res.status(status).type('text/plain').send(status === 404 ? 'Not found' : 'Error');
    if (status === 404) return renderNotFound(req, res);
    renderPage(req, res, '404.html', { title: `Something went wrong · ${config.siteName}`, status, noindex: true, page: { error: message } });
  });

  // Expired sessions are swept once an hour.
  const sweep = setInterval(() => repo.purgeSessions(), 3600 * 1000);
  sweep.unref();

  return app;
}

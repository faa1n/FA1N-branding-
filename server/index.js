import fs from 'node:fs';
import { createApp } from './app.js';
import { config } from './config.js';
import { openDatabase } from './db.js';
import { startDigest } from './digest.js';
import { mailEnabled } from './mail.js';
import { analyticsName, turnstileEnabled } from './thirdparty.js';

// The database and every upload live in the data folder; say so plainly if it cannot be written.
try {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.accessSync(config.dataDir, fs.constants.W_OK);
} catch {
  console.error(`\n  Cannot write to the data folder: ${config.dataDir}`);
  console.error('  Give the app write access to it. On Railway, add the variable RAILWAY_RUN_UID=0.\n');
  process.exit(1);
}

const db = openDatabase();
const app = createApp({ db });
// The weekly e-mail (only when SMTP is set).
startDigest(app.locals.repo);

const server = app.listen(config.port, config.host, () => {
  console.log(`\n  ${config.siteName} is running`);
  console.log(`  ➜ Local:   http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`);
  console.log(`  ➜ Public:  ${config.publicUrl}`);
  console.log(`  ➜ Data:    ${config.dataDir}`);
  console.log(`  ➜ E-mail:  ${mailEnabled() ? 'SMTP' : 'off (links are printed here)'}`);
  console.log(`  ➜ Confirm: ${config.verifyEmail ? 'new accounts confirm their e-mail' : 'off'}`);
  console.log(`  ➜ Bots:    ${turnstileEnabled() ? 'Turnstile on sign-up' : 'Turnstile off'}`);
  console.log(`  ➜ Visits:  ${analyticsName() || 'not counted'}`);
  console.log(`  ➜ Weekly:  ${mailEnabled() ? 'summary e-mails on' : 'summary e-mails off (needs SMTP)'}\n`);
});

function shutdown(signal) {
  console.log(`\n[${signal}] closing…`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

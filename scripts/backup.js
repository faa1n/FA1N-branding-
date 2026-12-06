// Backs up everything the site keeps: a consistent copy of the database (safe while the site runs)
// and every uploaded image.
//
//   npm run backup                  → backups/<date-time>/
//   npm run backup -- /some/folder  → /some/folder
//
// To restore: stop the site, copy fa1n.db and the uploads folder back into the data folder, start it.
// Keep copies somewhere other than the server too (your computer, cloud storage).
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../server/config.js';
import { openDatabase } from '../server/db.js';

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dest = path.resolve(process.argv[2] || path.join(config.root, 'backups', stamp));
fs.mkdirSync(dest, { recursive: true });

const target = path.join(dest, 'fa1n.db');
if (fs.existsSync(target)) {
  console.error(`${target} already exists. Choose an empty folder.`);
  process.exit(1);
}

const db = openDatabase();
db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
db.close();

const uploads = path.join(config.dataDir, 'uploads');
let files = 0;
if (fs.existsSync(uploads)) {
  fs.cpSync(uploads, path.join(dest, 'uploads'), { recursive: true });
  files = fs.readdirSync(path.join(dest, 'uploads'), { recursive: true }).filter((f) => path.extname(String(f))).length;
}

console.log(`Backup written to ${dest}`);
console.log(`  database: fa1n.db (${(fs.statSync(target).size / 1024).toFixed(0)} KB)`);
console.log(`  images:   ${files}`);

// Gives an existing account the admin role (or takes it away).
// Admins see reports, can remove any work and can suspend accounts.
//
//   npm run make-admin -- you@example.com
//   npm run make-admin -- yourusername --remove
//
// The account has to exist first: sign up on the site, then run this.
import { openDatabase } from '../server/db.js';

const args = process.argv.slice(2);
const remove = args.includes('--remove');
const who = args.find((a) => !a.startsWith('--'));

if (!who) {
  console.error('Usage: npm run make-admin -- <e-mail or username> [--remove]');
  process.exit(1);
}

const key = who.trim().replace(/^@/, '');
const db = openDatabase();
const user = db
  .prepare('SELECT id, username, email, role FROM users WHERE email = ?1 COLLATE NOCASE OR username = ?1 COLLATE NOCASE')
  .get(key);

if (!user) {
  console.error(`No account found for "${who}". Sign up on the site first, then run this again.`);
  db.close();
  process.exit(1);
}

db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(remove ? 'user' : 'admin', Date.now(), user.id);
db.close();
console.log(`@${user.username} (${user.email}) is ${remove ? 'no longer an admin' : 'now an admin'}.`);

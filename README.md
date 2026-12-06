# FA1N

Turn a photo into a measured geometric poster in the Studio, then publish it to your own public portfolio.

The Studio is the original poster editor, kept exactly as it was. Around it sits a small platform: accounts, a profile for every person, a page for every published work, Explore, and moderation.

> Arabic step-by-step guide for buying a domain and putting the site online: [DEPLOY.ar.md](DEPLOY.ar.md)

## What is in it

| Address | What it is |
| --- | --- |
| `/` | **Studio**: the editor. Download PNG works as before. **Publish** sends the finished poster to your profile (signing up takes a few seconds, inside the same sheet). |
| `/@username` | **Profile**: portrait, name, bio, location, website, a featured work, counts, every work in a grid, Follow. |
| `/p/<id>` | **Work**: the poster in its frame, title and caption, Appreciate, Share, download of the full-size PNG. Authors edit, feature or delete; others can report. |
| `/explore` | **Explore**: Latest, Most appreciated, and Following. |
| `/signup`, `/signin`, `/forgot-password` | Accounts. Password reset is by e-mail. |
| `/settings` | Profile (portrait with crop, name, username, bio, location, website), e-mail, password, delete account. |
| `/admin` | **Moderation**, for admins only: reported works with the reasons; keep, remove, or suspend the author. |
| `/terms`, `/privacy` | Starting texts for the rules and the privacy notice. Read them before launch. |

Link previews (Open Graph) show the poster for works and profiles. There is also `/sitemap.xml`, `robots.txt` and `/healthz` for uptime checks.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.16 or newer (24 LTS is a good choice).

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>. The database and uploaded images are kept in `data/`, created on first run.

Without e-mail settings, password-reset links are printed in the terminal instead of being sent.

Run the tests with `npm test`.

## Settings

Copy `.env.example` to `.env` and fill in what you need. Locally, nothing is required.

| Variable | What it does |
| --- | --- |
| `PUBLIC_URL` | The public address, e.g. `https://fa1n.studio` (no trailing slash). Used for link previews, the sitemap, reset links and secure cookies. **Required online.** |
| `ADMIN_EMAILS` | Comma-separated e-mails that are admins (works for accounts that already exist, after a restart). |
| `SITE_NAME`, `SITE_SIGN` | The working name and the signature. The editor, every page, e-mails and link previews use them. |
| `CONTACT_EMAIL` | Shown on the privacy page. Empty hides it. |
| `ALLOW_SIGNUPS` | `false` closes new sign-ups; existing accounts keep working. |
| `DATA_DIR` | Where the database and images live (default `data`). Must be on persistent storage online. |
| `TRUST_PROXY` | Number of proxies in front of the app. `1` for Caddy, Railway or Render. |
| `WORKS_PER_DAY` | How many works one account can publish per day (default 60). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Any SMTP provider, for password-reset e-mails. Port 465 uses TLS automatically. |
| `DOMAIN` | Only for `docker-compose.yml`: the bare domain Caddy serves. |

`NODE_ENV=production` listens on all interfaces and trusts one proxy by default. `PORT` defaults to 3000.

## Put it online

Two tested paths. The Arabic guide walks through both, with the domain and DNS steps.

1. **Railway** (nothing to maintain). Deploy the GitHub repo; Railway builds the `Dockerfile`. Add a volume mounted at `/app/data`, then set `PUBLIC_URL`, `ADMIN_EMAILS`, `TRUST_PROXY=1` and `RAILWAY_RUN_UID=0` (the volume is owned by root). Add your domain under Networking.
2. **Your own server** (a small VPS with Docker). Point the domain's A record at the server, then:

   ```bash
   cp .env.example .env
   ```

   ```bash
   docker compose up -d --build
   ```

   Caddy gets and renews the HTTPS certificate by itself and redirects `www` to the bare domain.

Whatever the host, the folder `/app/data` must survive restarts and deploys. Without a volume, every account and work is lost at the next deploy.

If someone opens the `www.` twin of `PUBLIC_URL`, the app redirects them to the main address, so sign-ins never split across two hosts.

## Admins

Put your e-mail in `ADMIN_EMAILS` and sign up (or restart, if the account exists). Or run:

```bash
npm run make-admin -- you@example.com
```

Admins see **Moderation** in the account menu, with a dot on their portrait while reports wait. A suspended account is signed out everywhere, cannot sign in, and its profile and works are hidden until an admin restores it. Nothing is deleted by suspending.

## Backups

```bash
npm run backup
```

This writes a consistent copy of the database (safe while the site runs) and every image to `backups/<date-time>/`. Pass a folder to write elsewhere: `npm run backup -- /path/to/folder`.

With Docker Compose:

```bash
STAMP=$(date +%F-%H%M); docker compose exec app node scripts/backup.js /tmp/$STAMP && mkdir -p backups && docker compose cp app:/tmp/$STAMP ./backups/$STAMP
```

**Restore:** stop the site, delete `fa1n.db-wal` and `fa1n.db-shm` from the data folder if they exist, copy `fa1n.db` and the `uploads` folder from the backup into the data folder, and start the site again. Keep copies somewhere other than the server.

## How publishing works

The editor draws the poster in the browser. **Publish** takes the editor's own canvas, the exact image **Download PNG** gives, and makes three files on the device:

- the **original** PNG, at full size, which visitors can download;
- a **display** copy (WebP, JPEG where WebP is missing), at most 1600 px on the long side;
- a **thumbnail** JPEG, at most 800 px, used in grids and link previews.

The photo you started from never leaves your device; only the finished poster is uploaded. The server checks each file's real type from its first bytes, the sizes, and that the three files have the same shape.

## Project layout

```
public/              what the browser gets
  index.html         the Studio: the editor bundle plus the FA1N styling and the platform hooks
  assets/            the prebuilt editor bundle (there is no source project; it is patched by hand)
  platform/          accounts, profiles, works, Explore, Publish, moderation: plain JS modules and platform.css
  *.html             page shells the server fills in (title, link previews, the data the page needs)
server/              Express app: API, pages, sign-in, uploads, SQLite (node:sqlite)
scripts/             backup, make-admin
test/                API tests (node --test)
data/                database and uploads, created at runtime, never committed
_archive/            files from the first version, kept for reference
```

`PRODUCT.md` describes who the site is for and its principles. `DESIGN.md` is the design system: colours, type, motion, components, and the rules for the platform pages and the Studio integration.

## Security, briefly

Passwords are hashed with scrypt. Sessions are random tokens, stored hashed, in an HTTP-only, SameSite cookie (`__Host-` and Secure over HTTPS). Every write checks the request's origin and a custom header. Sign-in, sign-up, reset, uploads and reports are rate limited. Pages send a strict Content Security Policy; uploaded images are served with their own sandboxed policy.

## Credits

The poster editor is built on the open **Brand Assets Generator** by Yordan Stoyanov (brand-generator.stoyanov.works). Its credits and corner texts still appear as defaults inside the canvas. Check the original's license terms before launching publicly, and keep its credit.

FA1N, its identity and the platform around the editor: Nour.

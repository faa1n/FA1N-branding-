# FA1N

Turn a photo into a measured geometric poster in the Studio, then publish it to your own public portfolio.

The Studio is the original poster editor, kept exactly as it was. Around it sits a small platform: accounts, a profile for every person, a page for every published work, Explore, notifications, and moderation.

> Arabic step-by-step guide for buying a domain and putting the site online: [DEPLOY.ar.md](DEPLOY.ar.md)

## What is in it

| Address | What it is |
| --- | --- |
| `/` | **Studio**: the editor. Download PNG works as before. **Publish** sends the finished poster to your profile (signing up takes a few seconds, inside the same sheet). |
| `/@username` | **Profile**: portrait, name, bio, location, website, links to other networks, a featured work, counts, every work in a grid, Follow. The owner can **Arrange**: put works in any order and group them into collections, which visitors open one at a time (`/@username?c=<collection>`). |
| `/p/<id>` | **Work**: the poster in its frame, title and caption, its collection, Appreciate, Share, download of the full-size PNG. Authors edit, feature or delete; others can report. |
| `/explore` | **Explore**: Latest, Most appreciated, and Following. |
| `/signup`, `/signin`, `/forgot-password` | Accounts. Password reset is by e-mail. New accounts confirm their e-mail by link (`/confirm-email`). |
| `/notifications` | Who followed you and who appreciated which work, grouped ("Layla and 3 others appreciated …"), newest first. The bell in the top bar shows how many are new. |
| `/settings` | Profile (portrait with crop, name, username, bio, location, website, links to Instagram, Behance, Dribbble, X, LinkedIn, TikTok, YouTube), e-mail, the weekly e-mail, password, delete account. |
| `/unsubscribe` | Where "Unsubscribe" in the weekly e-mail lands. It asks before it changes anything, because mail scanners open links on their own. |
| `/admin` | **Moderation**, for admins only: the site's numbers (accounts, works, views, appreciations, most viewed), then reported works with the reasons; keep, remove, or suspend the author. |
| `/terms`, `/privacy` | Starting texts for the rules and the privacy notice. Read them before launch. |

Link previews (Open Graph) show the poster for works and profiles. There is also `/sitemap.xml`, `robots.txt` and `/healthz` for uptime checks. `/manifest.webmanifest`, `/sw.js` and `/offline` make the site installable as an app (below).

## On phones

Most visitors will come from a link opened on a phone, so the platform pages are laid out for the thumb first:

- **A tab bar** along the bottom (Studio, Explore, Notifications with the number of new ones, your profile; Sign in when signed out) replaces the links in the top bar.
- **A work page** keeps Appreciate, Share and Save in a bar at the bottom, with a back arrow in the top bar. **Save** opens the phone's share sheet with the full-size PNG, so it goes straight to Photos (or Files, or any app). Where a browser cannot share files, it downloads instead.
- **A profile** is compact: portrait, name, counts and buttons fit in the top of the screen, and the works start on the first screen.
- **Grids** load a small copy of each poster (560 px on the long side), under half the thumbnail's weight. Each tile tells the browser its real width, so every phone up to 440 px wide takes the small copy, even on a 3x screen; wider screens get the thumbnail.
- **Touch** behaves like an app: no grey flash on tap, no hover effects that stay stuck after a tap, every control answers the moment it is pressed, typing in a field never zooms the page, sheets scroll without moving the page behind them, and the bars stay clear of the notch and the home indicator.
- **It installs as an app.** On iPhone: Share → Add to Home Screen. On Android, Chrome offers it, and the account menu shows **Install the app**. It opens full screen with its own icon; without a connection it shows a short offline page instead of the browser's error, and reloads by itself when the connection is back.

The Studio keeps the original editor's own phone layout. On a phone its top row puts Publish first, then Download PNG as an icon, then the account.

Installing, the offline page and Save to Photos need HTTPS (or `localhost`): browsers switch them off on a plain `http://` address. On the real site they just work.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.16 or newer (24 LTS is a good choice).

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>. The database and uploaded images are kept in `data/`, created on first run.

Without e-mail settings, confirmation and password-reset links are printed in the terminal instead of being sent.

Run the tests with `npm test`.

**On your phone, over the same Wi-Fi.** The dev server only answers this computer. To open it from a phone, start it on every interface and give it the computer's address on the network (on a Mac, `ipconfig getifaddr en0` prints it):

```bash
HOST=0.0.0.0 PUBLIC_URL=http://192.168.1.20:3000 npm run dev
```

Then open `http://192.168.1.20:3000` on the phone (your own address in both places). Anyone on that Wi-Fi can reach it while it runs. Layout, touch, the tab bars and the keyboard can all be tried this way; installing and Save to Photos need the HTTPS site (see above).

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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Any SMTP provider, for confirmation, password-reset and weekly-summary e-mails. Port 465 uses TLS automatically. |
| `VERIFY_EMAIL` | New accounts confirm their e-mail. Defaults to on when SMTP is set (and while developing), off otherwise. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile, a bot check on sign-up that is usually invisible. Off while empty. |
| `CF_ANALYTICS_TOKEN` | Cloudflare Web Analytics token: cookie-free visitor counts. |
| `PLAUSIBLE_DOMAIN`, `PLAUSIBLE_SCRIPT` | Plausible instead of Cloudflare (the script only for self-hosted Plausible). |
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

## Keeping out bots and spam

- **E-mail confirmation.** After signing up, people get a link by e-mail. Until they open it, their works are on their own profile but not in Explore, the sitemap or search engines; they cannot appreciate or follow; and they can publish only 6 works a day. A bar on every page, the Publish sheet and Settings say so, with a button to send the link again. Changing the e-mail asks for confirmation again.
- **Turnstile on sign-up.** With the two keys set, the sign-up forms (the page and the Publish sheet) run Cloudflare's check. Most people never see it; when Cloudflare is unsure it asks for one click.
- Sign-in, sign-up, password resets, confirmation links, uploads and reports are rate limited.

## Notifications and the weekly e-mail

Following someone or appreciating their work puts a notification in their list, once per person and work; taking it back before it was seen removes it. Opening `/notifications` marks everything as read. Nobody is notified about their own actions, and notifications from suspended accounts are hidden.

With SMTP set, the server also sends a **weekly summary**: once an hour it looks for people with unread notifications that are at least a day old (so people who visit anyway are not mailed), and sends each of them at most one short e-mail a week. Every summary has an unsubscribe link (and the `List-Unsubscribe` header); the same switch is in Settings. Without SMTP nothing is sent.

## Visitor counts

Set `CF_ANALYTICS_TOKEN` (or `PLAUSIBLE_DOMAIN`) and every page loads that counter: no cookies, no cross-site tracking, and the privacy page says so by itself. Pages whose address carries a secret link (password reset, e-mail confirmation) never load it. The Content Security Policy opens only for the service that is switched on.

The site also keeps its own numbers, shown to admins at the top of `/admin`.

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

The editor draws the poster in the browser. **Publish** takes the editor's own canvas, the exact image **Download PNG** gives, and makes four files on the device:

- the **original** PNG, at full size, which visitors can download;
- a **display** copy (WebP, JPEG where WebP is missing), at most 1600 px on the long side;
- a **thumbnail** JPEG, at most 800 px, used in grids on wide screens and in link previews;
- a **small** copy (WebP, JPEG where WebP is missing), at most 560 px, used in grids and lists on phones. Works published before it existed have none and use their thumbnail.

The photo you started from never leaves your device; only the finished poster is uploaded. The server checks each file's real type from its first bytes, the sizes, and that all the files have the same shape.

## Project layout

```
public/              what the browser gets
  index.html         the Studio page: the welcome intro, then the editor
  studio/            the editor: engine.js (draws the poster), classic.js, fa1n.js and calligraphy.js (the three styles), subject.js (the subject cut-out), cutout.js and cutout-worker.js (the AI cut-out, run in the browser), shared.js, app.js (panel and stage), studio.css
  presets/           your own preset photos, listed in presets.json (empty until you add some)
  platform/          accounts, profiles, works, Explore, Publish, moderation: plain JS modules and platform.css
  *.html             page shells the server fills in (title, link previews, the data the page needs)
  sw.js, icon-*.png  the installed app: its service worker (only the offline page is cached) and home-screen icons
server/              Express app: API, pages, sign-in, uploads, SQLite (node:sqlite)
scripts/             backup, make-admin
test/                API tests (node --test)
data/                database and uploads, created at runtime, never committed
```

`PRODUCT.md` describes who the site is for and its principles. `DESIGN.md` is the design system: colours, type, motion, components, and the rules for the platform pages and the Studio integration.

## Security, briefly

Passwords are hashed with scrypt. Sessions, password-reset and confirmation links are random tokens, stored hashed, in an HTTP-only, SameSite cookie (`__Host-` and Secure over HTTPS). Every write checks the request's origin and a custom header. Sign-in, sign-up, reset, uploads and reports are rate limited. Pages send a strict Content Security Policy; uploaded images are served with their own sandboxed policy.

## Credits

FA1N, its identity, the Studio (engine and panel in `public/studio/`) and the platform: Nour.

The brand face is Telegraf, self-hosted in `public/fonts/` (also the poster's default text); Arabic uses the device's Arabic face. From Google Fonts under the SIL Open Font License: JetBrains Mono (the numbers in FA1N), plus Inter, Space Grotesk, IBM Plex Mono, Playfair Display and Instrument Serif offered under Corner Notes > Typeface. Interface text uses the device's system font.

The Calligraphy style finds the subject with IS-Net (Qin et al., "Highly Accurate Dichotomous Image Segmentation", Apache License 2.0), stored compressed in `public/vendor/isnet-1/` (47 MB), run by ONNX Runtime Web 1.31.1 (MIT, `public/vendor/onnxruntime-1.31.1/`, 28 MB) on WebGPU or WebAssembly. Both are fetched in the background soon after the first photo is on screen (so Calligraphy finds the person already cut out) and cached by the browser for a year; the photo never leaves the device. The server's Content-Security-Policy allows `'wasm-unsafe-eval'` for this.

No photos are bundled. To offer your own presets, put them in `public/presets/` and list them in `public/presets/presets.json`:

```json
[
  { "file": "night-walk.jpg", "name": "Night Walk", "thumb": "thumbs/night-walk.jpg" }
]
```

`thumb` is optional (about 320 px wide). The first entry is the Studio's starting photo. With an empty list the Studio starts from a placeholder field and hides the preset picker.

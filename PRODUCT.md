# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Makers:** designers and content creators who want a striking poster or social-media visual from one of their own photos. They arrive with an image, play with parameters until the composition looks right, and leave with a PNG, or publish it to their profile.
- **Visitors:** people who open a shared profile or work link, browse Explore, and may start their own poster from there.

## Product Purpose

A browser tool that turns an uploaded image into a generative geometric composition: circle maps, coordinate labels, connection meshes, a dashed crosshair frame with a center star, pixelation zones, corner frame text, and palette/texture overlays. Around it, a small public platform: every maker gets an account and a profile (a portfolio), every published poster gets its own page, and Explore shows what people made.

Success is a visitor going from "here is my photo" to a poster they would actually post, published on a profile they are glad to share.

## Positioning

The composition is computed from the image itself (detected points, distances and coordinates become the artwork), so every result is specific to the photo and fully tweakable live. It is an instrument for making one-off brand visuals, not a template gallery. The platform exists to show the work, not to keep people scrolling.

## Operating Context

- The Studio is used in a desktop browser (laptop first), with a working mobile layout where the canvas sits on top and controls scroll beneath.
- The platform pages are mostly opened from shared links on phones, so they are laid out for the thumb: a tab bar along the bottom, the work page's actions in a bar along the bottom, Save straight to the phone's Photos, and a compact profile whose works start on the first screen. The site installs as an app (home-screen icon, full screen, an offline page).
- Studio flow: choose a photo → pick a Style (Classic, FA1N or Calligraphy) → adjust sections (Photo, Mosaic, Corner Notes, then the style's own sections, Colours, Canvas, Grain) → Shuffle the look for exploration → Download PNG, or **Publish**.
- Publish flow: Publish → sign in or create an account in the same sheet if needed → title, caption, Public or Unlisted, feature on the profile → the work page and the profile.
- Exports are PNG files sized by the chosen canvas format. A published work keeps that PNG at full size, plus a display copy, a thumbnail and a small copy for phone grids, all made in the browser.

## Capabilities and Constraints

- The editor is FA1N's own code in `public/studio/`, plain JavaScript and Canvas 2D with no libraries: `engine.js` draws the poster in either style; `classic.js` reads the photo on a grid of cells (Classic); `fa1n.js` reads it with Sobel gradients and corner strength, spaces the marks and draws the dial, thread and tagged labels (FA1N); `cutout.js` and `cutout-worker.js` find the subject with an AI model (IS-Net, run in the browser by ONNX Runtime Web from `public/vendor/`, fetched in the background once a photo is on screen; Calligraphy shows its design only after the person is found, already in place), and `subject.js` turns its matte into the cut, or cuts by colour while the model loads or where it cannot run (a PNG's own transparency is used as it is); `calligraphy.js` sets one of two finished calligraphy pieces (Column and Flowing, transparent PNGs in `public/presets/designs/`, listed in `designs.json`) behind that subject, centred on the head, with a faint background calligraphy over the whole poster; Shuffle the look switches between the two in the same place (Calligraphy); `shared.js` holds what both use; `app.js` builds the panel and the stage and keeps the state; `studio.css` is the look. An uploaded photo or texture is scaled down to 2400 px on its long side once, so phones never redraw a full 48 MP camera photo. Every uploaded photo starts from fresh settings and then shuffles them like Shuffle the look, so a new poster never inherits the last one's edits and no two photos open alike. ⌘Z / Ctrl+Z steps back through every change. The default grain is made by the engine. Classic is temporary: once FA1N is tuned, delete `classic.js`, the sections marked CLASSIC in `app.js` and its branch in `engine.js`.
- The platform is a small Node server (Express 5, SQLite through `node:sqlite`, no build step) that serves the editor, the pages and a JSON API. Uploads and the database live in one data folder that must be on persistent storage.
- The platform wraps the editor from outside (`public/platform/studio.js`): an Explore link, Publish beside Download PNG, and the account. It never changes what the editor does.
- People hear about follows and appreciations under a bell, and (with e-mail set up) in at most one short summary e-mail a week, which one click stops. Nothing else is mailed apart from account e-mails.
- The service worker only keeps the offline page; it never caches pages or images, so what people see is always current.
- Owners arrange their own profile: any order, and optional collections that visitors open one at a time. New works go to the top.
- New accounts confirm their e-mail by link; until then their works stay on their own profile only (not Explore or search engines), and they cannot appreciate or follow. Sign-up can run Cloudflare Turnstile. Visitor counts come from Cloudflare Web Analytics or Plausible, cookie-free, and only when configured.
- Interface language: English.
- Telegraf, self-hosted in `public/fonts/`, for the brand and the poster's default text; Arabic uses the device's Arabic face. From Google Fonts (SIL Open Font License): JetBrains Mono for the numbers in FA1N; JetBrains Mono, Inter, Space Grotesk, IBM Plex Mono, Playfair Display and Instrument Serif under Corner Notes > Typeface.
- IS-Net (Apache License 2.0) for the subject cut-out and ONNX Runtime Web (MIT) to run it, both in `public/vendor/` with their notices.

## Brand Commitments

- Working name **FA1N** with the signature "Created by · Nour". The name is not final yet; it changes in one place (`SITE_NAME`, `SITE_SIGN`), and the editor, every page, e-mails and link previews follow. The default link-preview image (`public/platform/og-default.jpg`) has the name drawn in and must be redrawn if it changes.

## Evidence on Hand

- No bundled photos. Your own presets go in `public/presets/`, listed in `public/presets/presets.json`; until then the Studio starts from a placeholder field the engine draws.
- No testimonials, user counts, or showcase works exist yet; Explore shows only what people really publish. Do not invent any.

## Product Principles

1. The artwork is the hero: the canvas and the visitor's own image lead every screen, the platform pages included.
2. Every control earns a visible change; exploration should feel immediate and playful.
3. Respect the existing app: restyle and wrap it, never rewrite its behavior.
4. The Studio is laptop-first and phone-capable; the platform pages are phone-first, because that is where shared links are opened.
5. A profile is a calm, balanced gallery: who made it, a featured work, honest counts, then every work on an equal mat, in the order its maker chose.
6. Publishing never costs the work: signing up happens inside the Publish sheet, and the poster is never lost on the way.
7. Only the finished poster leaves the device; the source photo stays with the maker.
8. Notifications inform, they do not pull: no streaks, no red badges, no daily e-mails.

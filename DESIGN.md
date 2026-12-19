---
name: FA1N
description: A photo-to-poster instrument shown as a gallery piece in a dark room, tuned from a floating smoked-glass control surface.
colors:
  black: "#0B0B0C"
  near-black: "#141415"
  charcoal: "#1C1C1E"
  graphite: "#1A1A1C"
  charcoal-lit: "#36363A"
  cream: "#EDEBE6"
  white: "#FFFFFF"
  cream-2: "#BEBCB6"
  cream-3: "#9C9A94"
  pearl: "#F1ECE1"
  silver: "#8E8C87"
  text-2: "rgba(237, 235, 230, 0.68)"
  text-3: "rgba(237, 235, 230, 0.5)"
  hair: "rgba(237, 235, 230, 0.09)"
  hair-2: "rgba(237, 235, 230, 0.16)"
  glass-fill: "rgba(20, 20, 22, 0.58)"
  glass-edge: "rgba(237, 235, 230, 0.22)"
  field-well: "rgba(11, 11, 12, 0.42)"
  grid-minor: "rgba(237, 235, 230, 0.045)"
  grid-major: "rgba(237, 235, 230, 0.11)"
  ambient-light: "rgba(237, 235, 230, 0.085)"
  tape: "rgba(237, 235, 230, 0.32)"
  ticket: "rgba(11, 11, 12, 0.72)"
typography:
  display:
    fontFamily: "Telegraf, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "clamp(40px, 4.6vw, 72px)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  lead:
    fontFamily: "Telegraf, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.5
  wordmark:
    fontFamily: "Telegraf, ui-sans-serif, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.14em"
  cta:
    fontFamily: "Telegraf, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.01em"
  measure:
    fontFamily: "Telegraf, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    letterSpacing: "0.04em"
    fontFeature: "tnum"
  section:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    letterSpacing: "0.2em"
  label:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "10.5px"
    fontWeight: 500
    letterSpacing: "0.14em"
  button:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.16em"
  readout:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.02em"
  hint:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "11.5px"
    fontWeight: 400
    lineHeight: 1.5
  stage-action:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    letterSpacing: "0.04em"
  caption:
    fontFamily: "SF Pro Text, SF Pro Display, -apple-system, BlinkMacSystemFont, Helvetica Neue, Inter, sans-serif"
    fontSize: "10px"
    fontWeight: 500
    letterSpacing: "0.24em"
rounded:
  hairline: "3px"
  thumb: "8px"
  swatch: "10px"
  control: "12px"
  well: "14px"
  sheet-phone: "22px"
  panel: "24px"
  pill: "999px"
spacing:
  grid-minor: "24px"
  grid-major: "120px"
  panel-inset: "24px"
  panel-pad: "26px 22px 30px"
  section-row: "18px 2px 16px"
  frame-offset: "16px"
  stage-pad: "96px"
components:
  button-primary:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.black}"
    rounded: "{rounded.control}"
    typography: "{typography.button}"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.white}"
  button-glass:
    backgroundColor: "{colors.hair}"
    textColor: "{colors.cream}"
    rounded: "{rounded.control}"
    typography: "{typography.button}"
    height: "42px"
  toggle-on:
    backgroundColor: "{colors.charcoal-lit}"
    textColor: "{colors.cream}"
    rounded: "{rounded.control}"
    typography: "{typography.button}"
    height: "42px"
  button-upload:
    backgroundColor: "{colors.pearl}"
    textColor: "{colors.black}"
    rounded: "{rounded.control}"
    typography: "{typography.button}"
    height: "42px"
  button-download:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.black}"
    rounded: "{rounded.pill}"
    typography: "{typography.stage-action}"
    padding: "0 20px 0 17px"
  button-start:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.black}"
    rounded: "{rounded.hairline}"
    typography: "{typography.cta}"
    height: "56px"
    padding: "0 26px 0 28px"
  input-field:
    backgroundColor: "{colors.field-well}"
    textColor: "{colors.cream}"
    rounded: "{rounded.control}"
  control-panel:
    backgroundColor: "{colors.glass-fill}"
    textColor: "{colors.cream}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel-pad}"
    width: "340px"
  size-tag:
    textColor: "{colors.cream}"
    rounded: "{rounded.pill}"
    typography: "{typography.caption}"
    padding: "6px 12px 5px"
---

# Design System: FA1N

## Overview

**Creative North Star: "The Private Viewing Room"**

The visitor's artwork hangs alone in a dark room, and the instruments for tuning it float beside it on smoked glass. The room is warm black and the light in it is cream. Nothing in the interface carries a hue, so the artwork is the only colour on the page. Two soft pools of light drift slowly across the ground behind the work, so the room feels alive without anything asking to be looked at.

The user pinned two briefs, and both are binding:
- **Materials and composition** come from the Liquid Glass brief: dark and cinematic, Apple-inspired, the artwork as hero with a gallery presence, a floating sculptural translucent control surface, precision sliders, SF Pro typography, spring transitions, and all functionality preserved.
- **Colour** comes from the later black-and-white pin: warm black #0B0B0C and cream #EDEBE6. It replaced the brief's obsidian, emerald and champagne palette.

The welcome screen and the editor share one ground:
- **The welcome screen** keeps its drafting-table composition from the first world: rulers on the top and left edges, a dimensioned print, translucent tape and a size ticket. It is redrawn in black and cream, so the measured-poster story still reads.
- **The editor** is a viewing room. A 340px glass panel floats 24px off the window edges, and the canvas sits inside a fine cream frame line held 16px off the work.

Motion is physical:
- Controls settle on a spring with a slight overshoot.
- Sections reveal with a short blur-and-drop.
- The Let's start hand-off carries the same print into the editor while the panel slides in, and the ground never changes.
- The ambient light is the only motion that never stops.

The accounts, profiles and published works around the Studio hang in the same room: same ground, same light, same frame (see Platform Pages).

**Key Characteristics:**
- One warm-black ground with near-black radial falloff, a faint cream grid and drifting cream light, shared by the welcome screen and the editor.
- The artwork is the only colour and the brightest object on screen.
- A floating smoked-glass control surface: blur 28px, saturate 150%, a cream hairline edge and a 24px radius.
- Cream is light, not paint. It appears as hairlines, detents, the "on" dot, focus rings and the primary actions.
- SF Pro system type in the editor; Telegraf on the welcome screen and in the wordmark.
- A spring settle (`cubic-bezier(0.34, 1.25, 0.64, 1)`, 360ms) on thumbs, pressed buttons and chevrons.

## Colors

A warm-black room with no hue in it, lit by cream.

### Primary
- **Cream** (cream, #EDEBE6) is the one lit colour. It is used for:
  - the primary actions (Download PNG on the stage and in the panel, and Let's start)
  - slider detents and the "on" dot of a toggle
  - focus outlines, the gallery frame line and the size caption
  - primary text
  - the ground grid, at low alpha (0.11 and 0.045)

  Primary buttons are a vertical gradient from #F4F2ED to #E0DDD6.
- **White** (white) is the hover state of primaries and section rows, and the colour of the pearl thumb while a slider is held.

### Neutral
- **Black** (black, #0B0B0C): the ground, and the text colour on every cream or pearl surface.
- **Near-black** (near-black, #141415): the middle stop of the ground's radial falloff, the `select` option background, and the gap ring around the active swatch.
- **Charcoal** (charcoal, #1C1C1E): a deeper tone of the ground. The radial light inside the ground (a 60% by 70% ellipse behind the artwork) and the halo around the canvas are rgba(38, 38, 40) at 0.9–0.95.
- **Charcoal lit** (charcoal-lit, #36363A): the "on" state of a toggle, a gradient from rgba(54, 54, 58, 0.9) to rgba(38, 38, 40, 0.9) with a cream edge at 0.38. Hover lifts it to rgba(66, 66, 70).
- **Cream 2 and Cream 3** (cream-2, cream-3): the welcome lead and fact use cream-2; ruler numerals and the signature use cream-3.
- **Cream alphas** (text-2 at 0.68, text-3 at 0.5): control labels use text-2; hints, closed sections that recede, and the stage signature use text-3.
- **Hairlines** (hair, hair-2): the borders of glass buttons, fields, swatches and image wells.
- **Glass**: glass-fill under a 160° cream-to-black sheen, with a glass-edge border. Used only for the floating panel.
- **Pearl** (pearl, #F1ECE1 to #E2DACA): the Upload button. It is the one warm-tinted surface, kept so that "replace image" reads differently from "download".
- **Graphite and Silver** (#1A1A1C, #8E8C87): declared in `:root` but not used by any surface yet. Reach for them before adding a new neutral.

Token names in the code still carry the old palette (`--gold`, `--forest`, `--emerald`, `--signal`). Their values are now the cream and black values above. Treat the names as legacy and the values as truth.

### Named Rules
**The No-Hue Rule.** The interface has no hue. Every colour is warm black, a near-black or cream. Colour belongs to the artwork alone. Adding a tint anywhere in the chrome breaks the room.

**The Lit-Not-Painted Rule.** Cream appears as light: a 1px line, a detent, a dot, a ring, text, or one primary action. The only large cream fills are the primary buttons and the pearl Upload button, one action each.

**The One Ground Rule.** The welcome screen and the editor sit on the same ground: the same radial falloff, the same grid (24px minor, 120px major) and the same ambient light. A new surface goes on this ground; it never gets a ground of its own.

**The Artwork Is Brightest Rule.** Nothing in the chrome may outshine the canvas. Cream large fills are limited to single actions.

## Typography

**Display Font:** Telegraf (self-hosted in /fonts: UltraLight 200, Regular 400, Bold 700), with ui-sans-serif and system-ui as fallbacks
**UI Font:** SF Pro Text / SF Pro Display through the system stack, with -apple-system, BlinkMacSystemFont, Helvetica Neue and Inter as fallbacks

**Character:** Telegraf carries the brand voice: the welcome headline, the measured facts and the FA1N wordmark. SF Pro carries the instrument: small, evenly tracked, Apple-native labels that stay out of the artwork's way.

### Hierarchy
- **Display** (Telegraf 400 with bold emphasis words, clamp(40px, 4.6vw, 72px), line-height 1.02, -0.035em): the two-line welcome headline only, each line rising out of its own mask.
- **Lead** (Telegraf 400, 18px, line-height 1.5, max 44ch): the one welcome sentence.
- **Wordmark** (Telegraf 700; 19px at 0.14em in the panel, 22px at 0.06em on the welcome screen): the working name, always drawn from `--fa1n-name`.
- **CTA** (Telegraf 700, 17px, 0.01em): Let's start.
- **Measure** (Telegraf 700, 10–13px, tabular figures): ruler numerals, dimension lines, the tape ticket and the sizes fact.
- **Section** (SF Pro 600, 10.5px, 0.2em, uppercase): panel section rows.
- **Label** (SF Pro 500, 10.5px, 0.14em, uppercase): control names.
- **Readout** (SF Pro 500, 12px, cream): slider values, right-aligned beside the label.
- **Hint** (SF Pro 400, 11.5px, line-height 1.5, text-3): helper lines under controls.
- **Button** (SF Pro 600, 10.5px, 0.16em, uppercase): panel buttons.
- **Caption** (SF Pro 500, 10px, 0.24em, cream): the size label under the framed artwork.

### Named Rules
**The Two Voices Rule.** Telegraf speaks for the brand (the welcome screen and the wordmark). SF Pro operates the tool (everything inside the editor). Never set panel controls in Telegraf, or the welcome headline in SF Pro.

**The Tracked Small Rule.** Editor type stays between 10px and 12.5px. It takes its hierarchy from tracking and from the cream alphas (cream, text-2, text-3), not from jumps in size.

## Layout

**Desktop (min-width 901px).** The editor is a row.
- **Left:** the glass panel is 340px wide and `calc(100dvh - 48px)` tall, floating with 24px margins. It scrolls internally, with a thin cream scrollbar thumb.
- **Right:** the stage centres the artwork, with 96px padding on the sides and top and 92px at the bottom. The gallery frame line sits 16px outside the canvas, and the size caption sits 46px below it.

**Welcome.** The stage is a grid of 4 columns (144px, 7fr, 5fr, 96px) and 3 rows (96px, 1fr, 96px).
- **Copy column:** the wordmark, the headline, the lead, the fact and Let's start.
- **Print column:** the artwork at about 68dvh (capped at 640px), with dimension lines 36px off two edges.
- **Edges:** the signature sits in the bottom row, and rulers run 28px wide along the top and left edges.

**Phone (max-width 900px).**
- The canvas is pinned in a viewing window at the top, on a charcoal-to-black radial ground with a cream hairline under it.
- The panel becomes a glass sheet below the window, with a 22px top radius.
- The frame offset tightens to 10px and the caption to 9px.
- The welcome screen stacks into one column, with 22px rulers.

**Rhythm.** The ground grid is 24px minor and 120px major. Section rows are padded 18px 2px 16px and separated by cream rules that fade out. Buttons are at least 42px tall.

## Elevation & Depth

Depth comes from glass and light, not from stacked cards. There are three planes:
- the lit ground, with its drifting light
- the artwork, lifted on a deep shadow with a charcoal halo
- the floating panel, lifted on a long ambient shadow with an inner highlight

Shadows are soft and black. There are no offset shadows and no hard coloured shadows.

### Shadow Vocabulary
- **Floating glass** (`inset 0 1px 0 rgba(237,235,230,0.14), inset 0 0 0 1px rgba(11,11,12,0.35), 0 2px 6px rgba(0,0,0,0.35), 0 40px 80px -30px rgba(0,0,0,0.85)`), with `backdrop-filter: blur(28px) saturate(150%)`: the control panel.
- **Gallery lift** (`0 0 0 1px rgba(237,235,230,0.06), 0 4px 10px rgba(0,0,0,0.45), 0 50px 90px -30px rgba(0,0,0,0.9), 0 0 140px -20px rgba(38,38,40,0.9)`): the artwork on the stage.
- **Cream lift** (`inset 0 1px 0 rgba(255,255,255,0.55), 0 12px 28px -12px rgba(237,235,230,0.55), 0 2px 6px rgba(0,0,0,0.35)`): the primary buttons.
- **Point of light** (`0 0 0 3px rgba(237,235,230,0.16), 0 0 10px rgba(237,235,230,0.55)`): the dot on a toggle that is on.
- **Focus halo** (`0 0 0 3px rgba(237,235,230,0.16)`): focused fields and held slider thumbs.

### Ambient Light (signature)
The welcome mat and the editor ground (`#root>div`) each carry two fixed pseudo-elements, inset -25%:
- **Pool A:** a radial gradient at 64% 40%, cream from 0.085 to 0.03 to transparent. It drifts on `fa1nDriftA` over 34s ease-in-out, with translate up to 6% and scale up to 1.12.
- **Pool B:** a radial gradient at 30% 70%, cream at 0.05 to transparent. It drifts on `fa1nDriftB` over 47s, with translate up to 7%, scale up to 1.1, and opacity between 0.7 and 1.

The animations move transform and opacity only, with no blur filter, so they stay on the compositor. They stop under reduced motion. In the editor they render only after the hand-off (`html.fa1n-landed`). The panel sits at z-index 5 and the stage at 1, above the light. Because the loops never end, the hand-off script finishes only the finite entrance animations.

### Named Rules
**The Glass-Not-Card Rule.** The editor has one floating surface. Groupings inside it use hairlines and wells (rgba(11,11,12) at 0.25 to 0.42), never nested lifted cards.

**The Room-Breathes Rule.** Ambient motion stays below notice. Keep the loops longer than 30s and the light alphas under 0.1, use transform and opacity only, and never move anything that carries content.

## Shapes

Shapes are soft on the panel and square on the work:
- **Panel:** sculptural corners, 24px on desktop and a 22px top radius on phone.
- **Inside the panel:** controls use 12px, image wells 14px, swatches 10px and thumbnails 8px.
- **Pills (999px):** the Download action, the size tag and the version tag.
- **Circles:** slider thumbs.
- **Square (0 radius):** the artwork and the gallery frame line around it. The frame is architecture, not a control.
- **Welcome screen:** keeps its crisp 3px Let's start button and its square print.

## Components

### Buttons
Glass instruments: quiet at rest, settling on a spring when pressed.
- **Shape:** 12px radius, at least 42px tall, uppercase SF Pro at 0.16em.
- **Primary (Download PNG in the panel):** a cream gradient from #F4F2ED to #E0DDD6, black text, a 1px cream edge at 0.45 and the cream lift shadow. Hover brightens it from #FFFFFF to #ECE9E3.
- **Glass (Shuffle the look, secondary buttons and toggles that are off):**
  - At rest: a cream gradient from 0.07 to 0.02 over the panel, a hair-2 border and cream text (text-2 for off toggles).
  - On hover: the fill rises to 0.12, the border goes to cream at 0.45, and the button lifts 1px.
- **On toggle:** charcoal-lit glass with a cream edge at 0.38, and a cream dot carrying the point-of-light shadow.
- **Upload:** a pearl gradient from #F1ECE1 to #E2DACA, with black text.
- **Download (on the stage):** a cream pill in SF Pro 600, 12.5px, at 0.04em.
- **Press:** scale(0.97) over 120ms; on release the button settles over 360ms on the spring.
- **Focus:** a 2px cream outline, offset 3px.

### Inputs / Fields
- **Style:** a black well at 0.42 with a hair-2 border, a 12px radius, an inset `0 1px 3px rgba(0,0,0,0.35)` shadow and cream text. Select options sit on near-black.
- **Focus:** the border goes to cream at 0.7, with a 3px cream halo at 0.16.

### Precision Slider (signature)
- **Rail:** a hairline of cream at 0.26, 1.5px tall, with ten cream detent ticks (0.4 alpha, 4px tall) along its base.
- **Thumb:** a 15px pearl, a radial gradient from #FFFDF7 through cream to #ADAAA3.
- **Interaction:** on hover, press or focus, the thumb brightens to white (white through white to #9C9A94), gains a 5px cream halo and scales to 1.18 on the 360ms spring.
- **Readout:** the value beside the slider is 12px cream.

### Section Rows
- **Label:** an uppercase micro-label (10.5px, 600, 0.2em, cream) under a 1px rule that fades from cream at 0.32 to transparent across 70% of the row.
- **States:** a closed section followed by another closed section recedes to text-3; hover lifts it to white.
- **Chevron:** cream, and it rotates on the spring.
- **Opening:** content reveals with `fa1nReveal` over 320ms: opacity from 0, translateY from -6px and blur from 3px.

### Control Panel
- **Corner Style:** 24px on desktop; 22px top corners only on phone.
- **Background:** the glass sheen gradient over glass-fill, blurred 28px and saturated 150%.
- **Border:** 1px glass-edge (cream at 0.22).
- **Internal Padding:** 26px 22px 30px.
- **Name row:** the wordmark from `--fa1n-name` in Telegraf and the version as a cream pill tag, above a fading cream rule.

### Gallery Frame (signature)
- **Lift:** the canvas floats on the gallery lift shadow.
- **Frame:** a 1px cream line at 0.3, held 16px outside the canvas, with an inner black hairline.
- **Caption:** the export size (from `data-size`) is printed 46px below in 10px cream SF Pro at 0.24em.
- **Signature:** taken from `--fa1n-sign`, set in the stage margin in text-3 at 0.3em.

### Swatches and Image Wells
- **Image grids:** sit in a 14px well with a hair border, on black at 0.25.
- **Selected thumbnail:** a 1.5px cream outline.
- **Active palette swatch** (10px radius): a near-black gap ring and a 3.5px cream ring.

### Welcome Print
- **Print:** the live render sits on the welcome ground with cream dimension lines, tabular px labels, translucent cream tape at 0.32, and a black ticket at 0.72 with white text.
- **Call to action:** Let's start is the cream CTA, with its arrow drawn through a mask.
- **Hand-off:** on start, the print travels to the editor canvas (560ms, `cubic-bezier(0.65, 0, 0.35, 1)`) while the panel slides in from -28px.

## Platform Pages

Accounts, profiles, works, Explore, settings and moderation hang in the same room as the Studio. They are plain pages (`public/*.html` shells, `public/platform/*.js`, one stylesheet `platform.css`), drawn with the editor's materials rather than a new kit.

### The room on every page
- **Ground:** `.fx-ground` repeats the Studio ground: the same radial falloff, the 24px/120px cream grid, the grain and the two drifting pools of light.
- **Top bar, the ruler edge of the room:** 68px tall, sticky, smoked glass (black 0.82 to 0.58, blur 18px). Its bottom edge is a ruler: a tick every 24px and a taller cream tick every 120px. It holds the wordmark (from `--fa1n-name`), Studio and Explore, and the account.
- **Footer:** the signature from `--fa1n-sign` on the left, then Studio, Explore, Terms and Privacy.

### Type on platform pages
The Two Voices Rule holds, with one extension: on platform pages Telegraf also carries the content people made (display and page titles, names, work titles, the lead, and every figure set as a measure). SF Pro still operates everything: labels, buttons, fields, menus, hints.
- **Display** (clamp(40px, 4.6vw, 72px)) is for the one headline of a page (Explore).
- **Title** (Telegraf 400, clamp(28px, 2.6vw, 38px), -0.025em) is for names, work titles and page titles.
- **Measure** (Telegraf 700, tabular figures) sets numbers: counts, sizes, the index on a tile, the report count.
- **Eyebrow** (SF Pro 600, 10.5px, 0.2em, uppercase, text-2) names the page or the block above a title.

### Components
- **Buttons** keep the editor's vocabulary: glass at rest, the cream gradient for the one primary action on a screen (Publish, Follow, Save), the 0.97 press and the spring release. Quiet buttons are text in text-2 that lights to cream.
- **Account chip:** a glass pill with the portrait (28px) and the display name; it opens a glass menu (profile, Studio, Explore, Notifications with its count, Moderation for admins, Settings, Sign out). On phones the name hides and only the portrait shows. A cream dot on the portrait means something waits where no bell shows it (the Studio), or reports wait for an admin.
- **Bell:** a 44px glass circle beside New work in the top bar. New notifications put a cream count on its shoulder (Telegraf 700, black figures, a black ring), springing in; the bell itself lights from text-2 to cream.
- **Notifications list:** rows on hairlines under section labels (Today, This week, Earlier), never cards. Each row: overlapping portraits (up to three), one sentence with names in cream 600 and the rest in text-2, the time in text-3, and the work's thumbnail on the right. People doing the same thing to the same work in the same period share one row ("Layla and 3 others appreciated …"). Unread rows get a cream tick on their left edge and a faint cream wash fading to the right.
- **Social links:** small outlined pills under the profile's meta row, the network's name and a north-east arrow that nudges on hover. Only the handle is stored; the address is always rebuilt for the network, so a link can never point elsewhere.
- **Collection chips:** a row of outlined pills above the Index grid, "All works" first, each with its count as a measure. The open one turns cream, like a primary button. They only appear once the owner makes a collection, and visitors never see an empty one.
- **Arrange sheet:** a sheet 700px wide whose middle scrolls while the title and the Save row stay put. Collections are a short list of wells (rename in place, move, remove, with the count of works in each). Works are rows in wells: a grip, a 40px thumbnail, the title, a collection menu and small up/down circles. Dragging lifts the row (the lift shadow) and the others slide out of its way with the ease-out curve; letting go settles it with the spring. The grip also moves with the arrow keys, and every move is announced.
- **Gallery tile:** every work hangs on an equal 4:5 mat (radius 8px, a hairline border, a charcoal falloff). The poster sits inside at its own ratio, filled with its average tone while it loads, with the gallery frame line held 8px off it. Under the mat: a two-digit index, the title, and the size in px. The appreciation count sits on the mat's corner in a small dark pill.
- **Gallery frame (`.fx-art`):** the featured work and the work page use the Studio frame: the gallery lift shadow and a cream line at 0.3 held 16px off the work.
- **Portrait:** a circle with a cream hairline; on the profile it sits inside the Studio's orbit ring, held still and turning slowly. Without a photo, initials in Telegraf 700.
- **Stats strip:** works, appreciations, followers, following, as measures in a strip with ruler ticks every 24px along its top edge.
- **Sheet (dialog):** the floating glass panel's material (blur 28px, saturate 150%, glass edge), 24px radius, over a black scrim. The Publish sheet is wide: the poster in its frame on the left, the label form on the right.
- **Segmented control:** a black well with glass segments, for Latest / Most appreciated / Following and Public / Unlisted.
- **Fields:** the editor's wells (black 0.42, hair-2 border, 12px radius) with the cream focus halo; errors are cream text with a small marker under the field, never a red.
- **Badge:** an uppercase SF Pro pill with a glass edge (Team, Unlisted, Suspended).
- **Empty state:** a dashed hairline box with the still orbit mark, one sentence and at most one action.
- **Toast:** a glass pill at the bottom centre.
- **Moderation card:** a glass panel per reported work: the tile mat at 168px, the title in Telegraf, the reasons in wells under a section rule, and three glass actions.
- **Site numbers (admins):** the stats strip again (accounts, works, work views, appreciations) with a quiet line under each measure for this week, then the five most viewed works as numbered rows (index, a 40px thumbnail, the title in Telegraf, the view count as a measure).
- **Confirm bar:** until the e-mail is confirmed, a slim glass bar sits under the top bar: a cream disc with the mail mark, one sentence that says what waits on confirmation, and a quiet "Send it again". It is the only standing notice on a page, and it leaves once the link is opened.
- **Bot check:** Cloudflare Turnstile sits above the form error in sign-up forms, invisible unless Cloudflare needs a click (dark theme, full width).
- **Menus (`select`):** the field well with a small drawn chevron (two gradients, no image), used for the collection menus.

### On phones (max-width 640px)
What you do sits along the bottom edge, in reach of the thumb; what you read sits above it.
- **Tab bar, the ruler edge at the bottom:** Studio, Explore, Notifications and the profile (Sign in when signed out), 58px tall plus the home-indicator inset, in the top bar's smoked glass (black 0.62 to 0.88, blur 18px) with the same ruler along its top edge. Each tab is a 22px icon over a 10px SF Pro 600 label in text-3. The current place turns cream, its icon gets a soft cream glow, and a lit mark (24 × 2px, cream, glowing) sits on the ruler above it. New notifications put the bell's cream count on the tab's shoulder. The top bar keeps only the wordmark and the account.
- **Work bar:** a work page has no tab bar. Appreciate, Share and Save (Share and Save for the author) sit in the same glass along the bottom, Appreciate a little wider; the panel's own action row hides. A cream back arrow (a 40px target) leads the top bar. Save hands the full-size PNG to the phone's share sheet, so it can go to Photos. Under 360px Appreciate keeps only its star and count.
- **Compact profile:** the portrait (64px, in its orbit) sits beside the handle and the name; the bio, the meta row and the buttons run full width under them. The four figures share one line of the ruler (two by two under 350px). The featured work becomes a card: the poster at most 210px tall on the left, the title and View work on the right, the caption and facts left to the work page. The works begin on the first screen.
- **Publish sheet:** the poster stays in view at most 170px (22svh) tall, so the form is in reach.
- **Touch:** no tap highlight anywhere. Every hover effect lives inside `(hover: hover) and (pointer: fine)`, so nothing sticks after a tap, and every control answers on press instead: tiles sink to 0.97 and their mat edge brightens, tabs and the back arrow press in, and menu rows light with a faint cream wash. Fields are 16px on touch screens, so the page never zooms into them. Controls never select their label or open a callout on a long press. Sheets keep their scroll to themselves (`overscroll-behavior: contain`). Bars and the page gutter clear the notch and the home indicator with `env(safe-area-inset-*)`.
- **Installed app:** the manifest takes its name from `SITE_NAME` and opens full screen on warm black. The icon is the orbit mark (a cream ring, its centre dot and a satellite) on a warm-black rounded square; the maskable icon fills the whole square with warm black and holds the mark in the safe zone. Offline, the app shows a page from the same room: the grid ground, the orbit mark, "You are offline." in Telegraf and a cream Try again.

### Studio integration
The editor (`public/studio/`) and the platform stay apart. `public/platform/studio.js` adds three things around it, and `platform.css` styles only `fx-` classes:
- **Welcome screen:** Explore and the account (or Sign in and Create account) in the top row, across from the wordmark.
- **Editor action row:** Explore at the start of the row, **Publish** beside Download PNG with the same pill and icon treatment, and the account at the end in its own box, so the row's Download styling never reaches it. On phones (max-width 900px) Publish becomes the cream primary with its label, Download PNG a 36px glass circle with only its icon, and the account stays last. On the narrowest welcome screens (420px) Create account steps back and Sign in stays.
- **Publish** reads the editor's own canvas, so what is published is exactly what Download PNG gives. Signing in or creating an account happens inside the sheet, without leaving the editor or losing the poster.

Page-wide rules use the zero-specificity `:where(.fx-page)`, so `platform.css` can load in the Studio without restyling anything there.

### Named Rules
**The Same Room Rule.** A platform page is not a new site. It stands on the Studio ground, under the ruler edge, in black and cream, with the same glass, frame line and spring.

**The Equal Mat Rule.** In any grid, every work hangs on the same 4:5 mat, whatever its own shape, so a profile reads as an ordered, balanced wall and no work shouts over another.

**The Measured Facts Rule.** Numbers are measures (Telegraf 700, tabular figures), set on ruler ticks where they form a strip. Nothing is decorated with charts, colours or icons where a figure is enough.

**The Frame Travels Rule.** A finished poster always appears inside the cream frame line, held off the work: 16px on the stage, the work page and the featured work; 8px on tiles.

**The Reach Rule.** On a phone the places and the actions sit on the bottom edge (the tab bar, the work bar), under the same ruler as the top bar, and every one of them answers the moment it is pressed. A hover is a bonus for a mouse, never the only feedback.

## Do's and Don'ts

### Do:
- **Do** keep every new surface on the shared warm-black ground, with its radial falloff, its 24px/120px cream grid and its drifting light.
- **Do** keep the interface free of hue; let the artwork be the only colour.
- **Do** use cream as a line, a dot, a ring, text or a single primary action.
- **Do** settle physical controls (thumbs, pressed buttons, chevrons) on `cubic-bezier(0.34, 1.25, 0.64, 1)` over 360ms, and crossfade instead under reduced motion.
- **Do** keep ambient motion slow (30s or longer), faint (under 0.1 alpha), limited to transform and opacity, and off under reduced motion.
- **Do** set editor type in the SF Pro system stack, and the welcome screen and wordmark in Telegraf.
- **Do** read the name and signature only from `--fa1n-name` and `--fa1n-sign`; never hard-code either in markup or copy.
- **Do** keep the artwork square-cornered, framed by a fine cream line held off the work, and brighter than everything around it.
- **Do** restyle the existing app through overrides, and keep every control and behaviour working.
- **Do** build platform pages from the same materials: the shared ground, the ruler-edged top bar, glass, the frame line and the 4:5 mat.
- **Do** prefix every platform class with `fx-`, and write page-wide rules with `:where(.fx-page)`, so the Studio is never restyled by accident.
- **Do** put every `:hover` rule inside `@media (hover: hover) and (pointer: fine)`, and give every tappable thing an `:active` state.
- **Do** keep fields at 16px or more on touch screens, and pad anything fixed to an edge with `env(safe-area-inset-*)`.

### Don't:
- **Don't** add any hue to the chrome: no green, gold, champagne or accent colour.
- **Don't** use pure #000 or #FFF for surfaces; the room is warm black #0B0B0C and cream #EDEBE6. Pure white appears only as a hover or held state.
- **Don't** stack lifted cards inside the glass panel; group with hairlines and wells.
- **Don't** use hard offset shadows; depth comes from soft black shadow, blur and light.
- **Don't** call `.finish()` on every welcome animation; the ambient loops are infinite and it throws.
- **Don't** bring back the paper control sheet, the #1F5A46 mat green and #F5C518 yellow of the Cutting Mat theme, or the champagne and emerald of the first glass palette.
- **Don't** set panel controls in Telegraf, or use jumps in type size for hierarchy inside the editor.
- **Don't** give a platform page its own ground, a colour accent, or a card style the Studio does not have.
- **Don't** crop or stretch a published poster to fill a grid cell; it keeps its own ratio inside the mat.
- **Don't** disable zoom (`user-scalable=no`, `maximum-scale=1`); fix the field size that made the page zoom.
- **Don't** use `100vh` for anything pinned to the bottom of a phone screen; use `svh` or `dvh`.

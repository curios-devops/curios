---
name: CuriosAI
colors:
  primary: "#0A0A0A"
  surface: "#FFFFFF"
  background: "#F9F6F4"
  border: "#DDD8D3"
  muted: "#6B7280"
  accent: "#7F5200"
  night: "#111111"
  night-card: "#1A1A1A"
typography:
  display: { fontFamily: "Bricolage Grotesque", fontSize: "clamp(28px, 6vw, 36px)", fontWeight: 700, letterSpacing: "-0.025em" }
  headline: { fontFamily: "Bricolage Grotesque", fontSize: 1.5rem, fontSizeSm: 2.25rem, fontWeight: 700 }
  h1: { fontSize: 1.5rem, fontWeight: 600 }
  h2: { fontSize: 1.25rem, fontWeight: 600 }
  h3: { fontSize: 1.125rem, fontWeight: 600 }
  body: { fontFamily: "system-ui", fontSize: 1rem, lineHeight: 1.5 }
  label: { fontFamily: "Geist Mono", fontSize: 11.2px, letterSpacing: 2.24px }
  mono: { fontFamily: "ui-monospace" }
rounded: { sm: 2px, md: 6px, lg: 8px, xl: 12px, 2xl: 16px, full: 9999px }
spacing: { xs: 4px, sm: 8px, md: 16px, lg: 24px, xl: 32px }
---

# DESIGN.md

The single source for how CuriosAI looks: colors, type, spacing, shapes, components and
themes. Read it before writing any UI. Every line here should change what you build.
(`docs/General/UX/design-kit.md` is the history that led here; this file wins.)

## Overview
- "Apple designed Perplexity, with National Geographic's curiosity": calm, readable,
  built for exploring the world through visual explanation, not just text.
- Content first, decoration last. One screen, one primary action.
- Motion, not loud color, is where the product feels premium (fade, expand, grow into place).

## Colors
- **Tokens only.** Components use Tailwind's `gray-*` / `night-*` utilities or the
  `--ui-*` / `--accent-*` CSS variables — never a new hex. All of them are variables
  (`src/styles/tokens.css`), so a theme can retint the whole app.
- **Ground (general design):** light = warm off-white `#F9F6F4`, white surfaces, border
  `#DDD8D3`, ink `#0A0A0A`; dark = the night ladder `night-900 #111111` (page),
  `night-850 #1A1A1A` (cards), `night-800 #222222`, `night-750 #2A2A2A`, `night-700 #333333`.
- **Neutrals:** `gray-50 … gray-950` for text and lines (`text-gray-900` ink, `text-gray-500`
  muted, `border-gray-200` lines; in dark: `text-white`, `text-gray-400`, `border-gray-800`).
- **Accent** (`--accent-primary`) is the theme's one color: primary action, active tab,
  links, focus, progress, one badge. Nothing else. Hover = accent mixed 18 % with black.
- **Data colors (charts only)** — `--chart-1 … --chart-5` + `--chart-other` (`tokens.css`, light and
  dark steps): blue, orange, aqua, yellow, magenta, a categorical order validated for color blindness in
  both modes. Series take them in that fixed order (never by rank); more than five fold into "Others".
  One series uses `--chart-1`. Labels and values stay in text tokens, never the series color. Not for UI.
- **Text on an accent fill** uses `var(--ui-text-on-accent)` (white for most themes, dark on
  Terra's yellow NIGHT) — never `text-white`.
- Text passes 4.5:1 on its background.
- **Brand light** (`tokens.css`): `--brand-blue #1C8BFD` (the logo mark's Ocean blue) and `--brand-cyan
  #5CC8F2`, read through `--home-glow-a/-b`. Themes with a colored accent glow in their accent; Space
  and Gray (no color of their own) glow in the CuriosAI blue → cyan. Only the Home hero uses them.

## Typography
- **Display** (`.font-bricolage`, `--font-display`): headlines, the Home title, the wordmark.
  Bricolage Grotesque 700, −0.025em.
- **Body** (`--font-ui`): the device's system font (app-settings `UI_FONT`), Inter optional.
  Body is 1rem; UI copy mostly `text-sm`; nothing below `text-xs` except micro-badges.
- **Label** (`.label-mono`, `--font-label`): small uppercase labels (status, metadata):
  Geist Mono 11.2px, +2.24px tracking. Home's section header is not a label (see Home hero).
- **Mono** (`font-mono`, `--font-mono`): code and data.
- Two weights do the work: 400 and 500/600; 700 only for display.
- **Title scale.** Every title takes one of these rows; titles are `font-semibold`, only Display and
  Headline are bold. Small caps eyebrows ("OVERVIEW") are labels, not titles.

  | Role | Classes | Where |
  |---|---|---|
  | Display | Bricolage 700 at 92 % width, `--home-title-size` (34–60px) | the Home title only |
  | Headline | `font-bricolage text-2xl sm:text-4xl font-bold leading-tight tracking-tight` | what a results page is about: the answer's question, a shared answer, an animation |
  | Page / dialog title | `text-2xl font-semibold` | Settings, Library, fact pages, Character; sign-in, Pro, quota dialogs |
  | Bar title | `text-base sm:text-lg font-semibold` | the query in a results top bar, song pages |
  | Section | `text-xl font-semibold` | answer sections, settings groups, Policies |
  | Panel title | `text-lg font-semibold` | sheets and pickers, Pro plan cards, Markdown `###` |
  | Group | `font-semibold` (body size) | a setting's name, a card list's heading |
  | Card title | `text-sm font-semibold` | cards, chart titles, popovers |

## Layout
- Tailwind's 4px spacing scale only (`gap-2/3/4`, `p-4`–`p-6`, `px-6` page gutter). No one-off values.
- Build for 375px first, then check 1440px. 16px side gutter on phones, no horizontal scroll.
- Content column: ~720px (Home), ~900px (results, Magazine).
- Sidebar: logo, modes (scroll on short screens), then plans / settings / help / account
  pinned to the bottom so sign-in always shows.

## Elevation & Depth
- Borders before shadows: `1px` `var(--ui-border-default)` / `border-gray-200` separates.
- One shadow level (`shadow-lg`) for overlays only: dropdowns, popovers, modals, toasts.
- Dark surfaces step up the night ladder instead of adding shadow.

## Shapes
- Radii are tokens (`--radius-*` behind Tailwind's `rounded-*`): `rounded-md` chips,
  `rounded-lg` cards / inputs / buttons (default container), `rounded-xl` feature containers
  and the search box, `rounded-full` pills, avatars and switches.
- Inline styles use the token too: `borderRadius: 'var(--radius-xl)'`, never `'12px'`.

## Components
- Reuse before creating: `FollowUps`, `SourcesLoader`, `toCitations` + `CustomMarkdown`
  (citation chips), `ToggleSwitch` (beside a heading always as `LabeledSwitch`: name, switch, On/Off,
  all text-sm and secondary ink — text-xs in the compact guest window), Settings' `Segmented`, `DayNightToggle`, `CuriosLogo`.
- Interactive elements have hover, focus, disabled and loading states.
- Every list has an empty state and an error state.
- Dropdowns: elevated surface, 1px border, `shadow-lg`; the active item in the accent with a dot.
- Primary button: accent fill, `var(--ui-text-on-accent)` text, `rounded-full` pill or `rounded-lg`.
- Icons: `lucide-react` strokes, 14–20px.
- **Tabs** (`PillTabs`): the default, after motionsites.ai's segmented tabs. A hairline pill (ink at
  10 %) holds the tabs; a tinted pill slides to the active one: the page lifted by 6 % ink, a 1px
  ring of 17 % ink (Modern night: #202020 ringed #3B3B3B, motionsites' own). Idle tabs in 72 % ink,
  14px/500, 6×20px; the active icon takes the accent. Scrolls sideways on phones. Results pages use
  it in `TopBar` (Overview, Images, Videos, Sources: no Avatar tab), Discover (`/feed`) too.
- **Home hero** (`src/styles/home.css`, after DeepThink / Draftwise / Fastshot, 2026-12): a two-line
  editorial headline (greeting over the question), a short subtitle, then the composer. The composer
  floats: glass surface, a hairline ring lit from the top-left into the glow colors, a thin glow line
  hugging its bottom edge that widens on focus, chip controls (attach, mode) and a send button whose
  ring carries a slow light only while it waits to be pressed. Entrance once per visit: lines rise out
  of a mask, the composer lifts in, the subtitle's words rise in one by one after the headline, then the glow opens. These are the second and third places
  the design uses gradients and glow for effect; nothing else on Home may.
  - **Landing vs. return.** Home is the landing page: the big logo mark and the subtitle ("A visual
    curiosity engine…") show only on the welcome screen (`useWelcomeScreen`: first Home of the visit).
    The subtitle is an introduction for newcomers: never for a signed-in user, and only on the first
    visit on a device (`curios_intro_seen` in localStorage).
    Back on Home after another page, only the headline and the composer.
  - **Seasonal landing (Christmas, `SEASON` in app-settings.md, 1 Dec–6 Jan):** only on the welcome
    screen of a first visit (someone coming back or signed in gets the usual landing). The mark's C turns the map palette's green ink (#4E8C3F) with the logo red (#E5484D)
    centre and a small Santa hat that settles once; ~20 small muted flakes fall slowly behind it
    (35 % opacity, none with reduced motion). Space (black and white, a sky) gets 28 tiny stars (1–2.6px) in
    ink instead, over the whole hero but never below the top of the question box: each fades in
    (to 20–55 %), shines and fades out over 6–11 s, then comes back somewhere else. One four-point
    Christmas star (24px, right of the headline), much bigger than the rest, glows slowly (8 s);
    still with reduced motion.
    The greeting "Merry Christmas from Curios" is a quiet note over "What are you curious about
    today?": the UI face, max(14px, .36em), regular, plain case, muted ink, never the display style.
    Sober: no other colour, glow or decoration.
  - **One quiet type for the rest:** the subtitle's face, size (`text-base sm:text-lg`, 16 / 18px) and
    muted ink (`.home-subtitle`) are also the composer's text and placeholder (the placeholder at 60 %
    opacity: a hint reads fainter than typed text), the Discover header
    ("Discover" / "See all →", sentence case, See all turns ink on hover) and the cookie icon.
  - **Cookie preferences:** the cookie icon alone, bottom right, muted (ink on hover), on a 70 % page
    color disc so it reads over cards. Its name is the button's label and tooltip.
  - **Tile wall** (`HomeTiles.tsx` + `tileField.ts`, after motionsites.ai's own code): rounded beveled
    tiles (one unit = min(width, 408) / 6.43, ≈ 63px tiles on a 1.05 pitch, radius 0.14 unit, camera
    12 units away, light at the headline's centre). The pointer — or a finger sliding over a phone,
    also while it scrolls — pulls nearby tiles out of the screen in a gaussian bump that tilts them
    like a dome; a ripple runs out from the headline once on load. Same geometry and motion in every
    theme, on desktop and phone; still with reduced motion.
    - **Modern (dark):** motionsites' scene itself in WebGL (`tileWallGL.ts`, three.js loaded only
      then): their pink backlight, glow, light rays, rim light on the tile edges and bloom, fading out
      ~300px under the headline.
    - **Every other theme:** the same tiles in CSS 3D in the theme's colours, no light behind: a bright
      top bevel and a dark lower one; pulled out, the edge takes the accent and the tile casts a
      shadow. Strongest in the top corners, fading gradually toward the centre and down.
- **Home mode menu.** Space: the Tesla Roadster lift-off — four chrome nozzles just outside its left
  and right edges, all firing down a short dotted core into billowing smoke (white at night, graphite by
  day), one 3D spin with a small settle wobble, then a slow hover (`.rocket-menu` in `themes.css`; after
  x.com/almonk/status/2111151330467406148). Monochrome, off with reduced motion. Every other theme: a
  plain dropdown (`.theme-menu`, a short fade; Modern springs in with a little overshoot and blur), and
  the Auto chip shows the rocket icon instead of the word "Auto".
- **Listening screen (dual screen, `SongListener`).** Full screen on `--ui-bg-primary`. In the middle,
  our face: the Curios mark with `eyes` (they follow the pointer and blink), in ink
  (`--ui-text-primary`, so white at night and black by day, in every theme), inside the accent
  `song-ring` pulses while it listens. Under the title, two pill choices, Talk and Music (selected =
  accent fill; Music mode offers Talk outlined in the accent when it hears speech). Auto selects Talk by
  itself when it hears someone talking. The Avatar's own listener uses the same face.
- **Avatar limit card.** When today's talk time ends, the stage dims (`bg-black/70`) and shows the
  plan's message, one accent pill (Sign up free / Upgrade; none for Pro) and a plain "Keep exploring"
  link. Settings → Avatar is a dropdown like Narrator, each row with the avatar's round face.

## Themes
A **theme** sits on top of this design and wins over it; whatever it doesn't set is inherited from
the general tokens above. A theme sets the whole look — grounds, accent, fonts, corners, the Home
title and mode menu — and whether the page is light or dark. Everything else (controls, settings,
behavior) is identical in every theme.

**Picking one.** Theme cards (`ThemePicker`, after poffle.app): a tiny page per theme (its ground, two
lines of text, its accent dot), in Settings → Theme and behind the palette button in the header.
The four cards sit side by side in one row (2026-12-08: the roulette was dropped, too much for four).
Tapping a card picks it: the theme and its light / dark. The list lives in `src/config/themePresets.ts`;
fonts a theme needs beyond index.html are fetched only when it is picked (`THEME_FONTS`).

**Which theme a person sees**
1. The one they picked (signed in: saved in their profile as `theme:<name>`; also on the device).
2. Otherwise the default from `app-settings.md` (`THEME_COLOR`, today Space, dark).
3. A saved theme that was retired maps to its replacement (`RETIRED_THEMES`): Nebula, Borealis →
   Modern; the cofounder.co Sky (2026-12-08, retired the same day) → Modern; Fire (retired 2026-12-07) → Modern; Aqua (`ocean`), Classic Blue, Classic → System.

**The four themes**, in picker order (System is the default since 2026-12-08) (2026-12-05: Classic was dropped, it overlapped System; 2026-12-07: Fire too; 2026-12-08: Sky added and retired)

| Theme | Inspiration | Mode | Ground / ink / muted | Accent | Type | Corners lg / xl / 2xl |
|---|---|---|---|---|---|---|
| **Space** | spacex.com, grok.com | dark (Auto: follows the sun) | `#000000` / `#FFFFFF` / `#858585`; light `#FFFFFF` / `#050505` / `#636363` | white / black (no color) | **D-DIN** 700 −0.035em, labels 11px +0.08em | 12 / 16 / 24 |
| **Terra** | poffle.app | light | paper `#F7F1E8`, card `#FCF8F2`, line `#E6DCCF` / `#1F1C19` / `#6E655B`; dark `#14110E` / `#F3ECE2` / `#9C9184` | copper `#B4643C` (`TERRA`), night `#DE8E62` | **Manrope** 600 −0.055em; the question in **Instrument Serif** italic in the accent | 12 / 16 / 22 |
| **Modern** | motionsites.ai | dark | `#121212`, card `#292929`, line `#303030` / `#F5F5F5` / `#ABABAB`; light `#F5F5F5` / `#121212` / `#5C5C5C` | blue `#1A40FF`; Home light pink `#FF2A77` → `#9C0B47` | title **Roboto Flex** wdth 151, 800, −0.04em, uppercase, white with a pink glow, question `#FFDBE8`; text the system sans | 12 / 16 / 20 |
| **System** (default) | gluestack.io; returning visitors rapidnative.com | the device's | white / `#0A0A0A` / `#737373`; dark `#0A0A0A`, card `#171717`, line `#2E2E2E` / `#FAFAFA` / `#A1A1A1` | blue `#1064FF` (gluestack's highlight) | **Geist** 600 −0.05em | 10 / 12 / 18 |

- Space only: the `DAY · NIGHT` switch on Home (desktop), the Auto switch in Settings → Theme (DAY from
  sunrise to sunset at the reader's place via `/api/geo`, 07:00–20:00 when unknown, checked every 5
  min; picking Day or Night turns it off), the Roadster mode menu, the logo mark hidden
  (`[data-logo-mark]`), and the Nebula sky (a few tiny stars drifting, `.nebula-sky`) on dark Home.
  No tile wall on Space's Home (2026-12-08): its black sky has only the stars; the Christmas star
  is tilted 15° and its light stretches along its four points (a +), never a round halo.
  Space Home (2026-12-11): the question is set in **Instrument Serif** 400 (alphasignal.ai's
  headline face, Google Fonts), clamp(40px, 8vw, 66px), −0.01em; the greeting above stays D-DIN.
  Every 9–20 s a shooting star (a 110px ink line with a 3px head, ~1 s, at most 75 %) crosses the
  top of the sky. A returning visitor gets the dot field instead of the drifting stars (after
  alphasignal.ai/newsletter): 1px ink dots every 4px, about half lit at uneven levels (max 34 %
  at night, 22 % by day), born at the question box and opening outward in a wide ellipse in
  2 s with a brighter front, then breathing slowly; fades out over the bottom 30 % of the screen.
  None of it moves with reduced motion.
- Header account button, every theme: guests see Sign up, free accounts Upgrade, Pro their photo
  (or initials) with a small crown in a circle at the bottom right (`UserBadge`). Incognito
  (Settings → General) swaps the photo for a ghost.
- System only (2026-12-08, the default theme): no tile wall. A first visit gets gluestack's hero —
  blue silk in WebGL (`SilkBackground`, half resolution, 30 fps, paused off screen) and the question
  box framed like their announcement pill (a blue-and-white comet sweeping round a 1px frame every
  4.5 s, blue shadow). A returning visitor (signed in, a device that signed in before, or a later
  visit) gets rapidnative.com's calm page: no logo mark, no greeting, only the question, and the
  box with a still blue hairline and a 3px blue ring.
- Themes on / off and the default live in app-settings.md → THEMES (`THEME_<NAME> = ON / OFF`,
  `THEME_COLOR`); a theme switched off leaves the picker and its users move to the default.
- Home glow (composer ring): Space in the CuriosAI blue → cyan; Terra in its accent; Modern in motionsites' pink; System in ink.
- Overrides live in `src/styles/themes.css` (`html[data-accent="<name>"]`, tokens only) and
  `themeColors.ts` (`spaceTheme`, `terraTheme`, `modernTheme`, `systemTheme`).

**Adding a theme:** a preset in `themePresets.ts` (id, name, mode, card swatch) → its colors in
`curiosThemes` (`themeColors.ts`) → an `html[data-accent="<name>"]` block in `themes.css` overriding
tokens (never component classes) and its fonts in `THEME_FONTS` → document it in the table above.

## Map (AI map, `/maps-results`)

The AI map is drawn for each question (Mapbox GL + Mapbox Standard, `src/services/maps/`; a
Mapbox map because its search results may only be shown on one). Its colours live in
`mapStyle.ts`; UI around it (chips, chat, sheet, controls) uses theme tokens.

**Base map: bright and legible, the same on every theme** (a map is read, not themed). Mapbox
Standard with 3D buildings, its light following the theme: day on light themes, night on dark
ones. Base colours (Standard config): land `#F2F2EE`, water `#8BD5F5`, parks `#B8EA95`,
buildings `#EAE3D4`, commercial `#F3EBDD`, roads / trunks / motorways `#FFFFFF`. Mapbox's POIs
and landmark icons are off (our icons replace them); street names and stations show only in the
detailed views. Mapbox's logo and attribution stay visible, just above the chat (required; the
logo may move corners but can't be restyled or replaced).

**Controls** (top right, 40px chips): my location (arrow, filled once located), satellite / map
(a toggle, shown only when the Esri key is set), 2D / 3D (60° pitch), compass only while the map
is turned (north needle in coral ink `#B8493B`). Satellite is Esri World Imagery under the map's
labels, at full brightness in night themes, 3D buildings off, Esri's credit in the attribution.
Only what the services serve: no traffic (needs a licence) and no street view (none of them has it).

**Routes** (place card): car, on foot, by bike from Mapbox Directions, and public transport only in
cities with their own operator's data (Barcelona: TMB); a mode without a route is not offered.
The chosen route draws in blue ink `#3C78B8` on a white `#FFFFFF` casing; a transit ride draws in
its line's own colour (the operator's, e.g. L4 yellow), the walks between stops dotted blue.

**Area palette** (fill at 55% over the map; ink for icons and the answer's underlines), assigned in
this order, never cycled into new hues: pink `#F2A7C3`/`#C2477A`, orange `#F5B98B`/`#C0682C`,
violet `#B7A6EE`/`#6A55C9`, yellow `#F3D77E`/`#A88414`, green `#A8D69B`/`#4E8C3F`,
blue `#9CC3EE`/`#3C78B8`, coral `#F19C8F`/`#B8493B`, teal `#8CCFC2`/`#2F8C7C`.

- Labels: name in the label font, 9.5px bold capitals; note 10px italic muted; a 1px bowed pointer
  in muted ink when a label sits away from its icon. Icons: 26px discs in the area fill, ink glyph.
- Motion: camera flies (1.8 s), search ring wanders, dots pop (420 ms), shapes swell (750 ms,
  ease-out-back), labels fade in; all off under `prefers-reduced-motion`.

## Social (`/social-results`, and the Social tab in Search) — 2026-12-17
One grid for both (`SocialResultsGrid`): **Short videos** (TikTok, Instagram, Shorts) in 9:16 cards,
2 / 3 / 4 columns; **YouTube** in 16:9, 1 / 2 columns; **Conversations** (Reddit) as full-width text
cards. Cards are `rounded-lg`, `1px var(--ui-border-default)` on `--ui-bg-elevated`; title
`text-sm font-semibold`; byline platform · community · author · date in `--ui-text-secondary`; only the
numbers the provider returned (views, likes, ▲ score, comments) in `--ui-text-tertiary`. Platform name
and duration sit on the thumbnail in `bg-black/60` pills. Tapping a video opens the platform's own
embed player in a dark overlay (`bg-black/80`, the one `shadow-lg`) with "Open on <platform>"; nothing
is downloaded. Sources appear as they answer; an empty or failed search goes to Search, never an empty page.
The Social tab sits right after Images and exists only while it has results.

## Do's and Don'ts
- Do open the page in light and dark, on Space and one other theme,
  and compare it to this file.
- Do take colors, radii and fonts from tokens so themes keep working.
- Don't add a hex, font, radius or shadow that isn't here — extend the tokens and this file first.
- Don't use `text-white` on an accent fill, a fixed `bg-[#…]`, or a pixel radius in inline styles.
- Don't add gradients, emoji icons or a new color to make something "pop" (the logo's "AI"
  gradient, the rocket menu and the Home hero above are the exceptions).
- Don't put "premium" crowns on free features.

### Sign in / Sign up / code (2026-12-08)
After chat.usepunk.ai's login (`AuthShell`, `EarthGlobe`). One screen for both: "Welcome to
Curios — Log in or create your account." (the email code creates the account when it's new; Sign up
opens the same screen). Always dark space, whatever the theme: #171717, a pixel-art Earth turning
once every 40 s (our own WebGL shader over Natural Earth's public-domain land mask, half resolution,
30 fps; greens, dry belts, ice, coast shelf, blocky clouds with shadows), the Curios mark top left,
close top right, Terms · Privacy at the foot. A frosted-glass card (36px corners, 22px blur, bright
upper-left bevel) holds the mark, a 24px bold headline, a muted line, "Continue with Google" (glass
pill), "or", the email pill with a mail icon, "Continue" (brighter glass pill) and the Terms line.
Pills are 46px. Deliberate exception to the token rule: this screen keeps its own fixed palette so it
looks the same in every theme. No passwords, so no "forgot password". The code step: a phone-and-
bubble picture, six boxes that check themselves at the sixth digit (paste works), "Resend code in
0:30" with a ring that runs down.

### Celebrations (2026-12-08)
Signing in or up (code, Google, email link), turning Pro and buying credits end in confetti
(`utils/confetti.ts`, after transitions.dev's "confetti burst"): paper pieces in eight bright
colours rain from the top with gravity, drag, flutter and tumble, land on the given button or the
floor, rest and fade; 3.6 s, one canvas, removed after; none under reduced motion.

### Smart cards in Search answers (2026-12-08)
When a card says it better than prose, the answer carries one (`smartCards/`): comparison (a
matrix for 2–4 options that holds in a phone's width: a label column and one narrow column each,
values of a word or a number, the row's winner in an accent chip, the recommended column framed
with its label in a pill on top, a verdict under it; words never break mid-word), steps (how-to or recipe, ingredients), timeline, key facts
(a grid of numbers) and weather (fetched live from Open-Meteo, drawn after gluestack's weather
pattern: the sky's own colours, hours, days with range bars). Cards use the theme tokens; at most
one per answer; the saved / shared article keeps only the prose. When the question plainly asks
for one ("X vs Y", "weather in…", "recipe…", "history of…", "population of…"), code spots it and the
prompt asks for that card by name.


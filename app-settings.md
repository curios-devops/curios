# CuriosAI — App Settings

Plain, non-technical settings for the app's chrome (top bar, header, sidebar).
**How to use:** change the value on the right of each `=`, save, commit, redeploy.
Anything invalid or misspelled falls back to its **Default** automatically — you
can't break the app from here. No secrets live in this file (those stay in `.env`).

Only lines written as `KEY = value` are read. Everything else — these notes, the
`###` titles, the `======` section rules — is ignored, so comment freely.

Sizes use **L / M / S** (M is the everyday size; L is bigger, S smaller).


===============================================================
================= GENERAL =====================================
====================================================================

### THEME — light or dark background for first-time visitors
Brand-new visitors get the default theme's own mode instead (THEME_COLOR below; System follows
the device). This applies to visitors who kept an older theme but never picked a mode. LIGHT uses Vivix's warm off-white
background (#F9F6F4), near-black ink and Inter. AUTO follows the device.
Default = DARK · Valid: LIGHT / DARK / AUTO
```
THEME = DARK
```

### SEASON — seasonal look on the landing (welcome screen only)
CHRISTMAS = green logo mark with a red centre and a Santa hat, light snowfall (in Space: tiny
stars that shine and fade in ever-new spots above the question box, and one bigger Christmas star
with a swelling halo) and a quiet "Merry Christmas from Curios" greeting. Only on a first visit: someone
coming back (a later visit, or signed in) gets the usual landing. It only shows from 1 December to 6 January,
so it can stay on; the rest of the app never changes. OFF = never. Default = OFF
```
SEASON = CHRISTMAS
```

### BANNER — show or hide the top promo banner
Default = OFF · Valid: ON / OFF
```
BANNER = OFF
```

### BANNER_TEXT — the message inside the banner (only when BANNER = ON)
Recommended length: **up to ~90 characters** (it scrolls, so longer works, but
reads best under ~90 on a phone). Current example ≈ 60.
```
BANNER_TEXT = 🎄 Christmas Special — Pro 50% OFF · $5/month · $50/year
```


===============================================================
================= THEMES ======================================
===============================================================
A theme sets the whole look (grounds, accent, fonts, corners) and whether the page is light or
dark. Visitors pick theirs in Settings → Theme; a choice is remembered on the device (and in the
profile when signed in).

### THEMES — which themes visitors can pick
ON = offered in the theme picker · OFF = hidden (anyone who had it moves to the default theme).
Keep at least one ON. Each line says the site it is inspired by.
- SPACE — spacex.com, grok.com: black & white, D-DIN; follows the sun with Auto
- TERRA — poffle.app: warm paper, copper, Manrope + Instrument Serif
- MODERN — motionsites.ai: dark, blue buttons, pink-lit tile wall, Roboto Flex
- SYSTEM — gluestack.io (first visit: blue silk background, sweeping border on the question box);
  rapidnative.com (returning visitors: only the question). Follows the device.
```
THEME_SPACE = ON
THEME_TERRA = ON
THEME_MODERN = ON
THEME_SYSTEM = ON
```

### THEME_COLOR — default theme (the one new visitors start with)
Default = SYSTEM · Valid: SPACE / TERRA / MODERN / SYSTEM (must be ON above; otherwise the first
theme that is ON is used)
```
THEME_COLOR = SYSTEM
```

### Theme colors — edit any hex to retune a theme (hover / soft tints are derived)
TERRA = poffle.app copper (DAY) · TERRA_NIGHT = lighter copper (NIGHT) · OCEAN = Pamba blue
NEBULA = Singularity Hub violet (light) · NEBULA_NIGHT = Upcomers violet (dark)
SPACE = black buttons (light) · SPACE_NIGHT = white buttons (dark) — black & white only, no color
BOREALIS = teal · CLASSIC_BLUE = our original blue (pinned)
Terra, Nebula and Space also bring their own grounds, fonts and corners — see DESIGN.md → Themes.
```
TERRA = #B4643C
TERRA_NIGHT = #DE8E62
NEBULA = #6633FF
NEBULA_NIGHT = #9945FF
SPACE = #050505
SPACE_NIGHT = #FFFFFF
OCEAN = #1C8BFD
BOREALIS = #12A88C
CLASSIC_BLUE = #4F6FE0
```


===============================================================
================= LOGO ========================================
===============================================================
Everything about the "CuriosAI" logo — font, color, and per-place text sizes — in
one place. The word "Curios" itself is fixed (it can't be renamed). The logo icon
size is fixed too (not configurable).

### LOGO_ICON_COLOR — the logo mark (frame) color
OCEAN_BLUE = Pamba blue (#1C8BFD) · GRAY = the original gray (#9A9A9A) ·
CLASSIC_BLUE = our original blue (#4F6FE0) · or any hex like #1C8BFD
Default = OCEAN_BLUE. Since 2026-10-20 the app mark is gray + blue and the browser-tab icon
(public/curios_logo.svg) is the blue + red one.
```
LOGO_ICON_COLOR = GRAY
```

### LOGO_DOT_COLOR — the small center square of the logo
RED = #E5484D · TAB_BLUE = #007BFF (the old tab icon's blue) · ACCENT = follows the theme ·
or any hex. Default = RED
```
LOGO_DOT_COLOR = TAB_BLUE
```

### LOGO_DOT_PULSE — the center slowly breathes (brighter / softer)
Subtle on purpose: it only shows the site is alive. Default = ON · Valid: ON / OFF
```
LOGO_DOT_PULSE = ON
```

### LOGO_FONT — the wordmark typeface (whole app)
BRICOLAGE = Pamba's wordmark/headline face (Bricolage Grotesque).
MICHROMA = the wide/technical face. GROTESK = Space Grotesk.
Default = BRICOLAGE · Valid: BRICOLAGE / MICHROMA / GROTESK
```
LOGO_FONT = BRICOLAGE
```

### UI_FONT — the text typeface (whole app: menus, inputs, settings, results)
SYSTEM = the device's own font (SF on Apple, Roboto on Android, Segoe on Windows).
INTER = Inter, the body font named in docs/General/UX/design-kit.md (already loaded).
Headlines and the wordmark keep their own fonts (LOGO_FONT, Home title).
Default = SYSTEM · Valid: SYSTEM / INTER
```
UI_FONT = SYSTEM
```

### LOGO_COLOR — the wordmark color (whole app)
PAMBA = "Curios" in Pamba's near-black ink (#15130D) + "AI" thinner and gray.
DEFAULT = "Curios" ink + "AI" blue→purple→pink gradient.
GRAY = "Curios" in the logo's own gray (#9A9A9A) + "AI" in the accent color.
DARK = "Curios" in the header ink (gray-600; light gray in dark mode), matching
the menu and account icons, with "AI" in the accent color. The icon keeps its gray.
Default = PAMBA · Valid: PAMBA / DEFAULT / GRAY / DARK
```
LOGO_COLOR = PAMBA
```

--- Header logo (the top header — most visible on mobile) --------------------
"Curios" size, whether "AI" shows, and its size. Default = M each.
Sizes: L / M / S · AI: ON / OFF
```
HEADER_LOGO_NAME = M
HEADER_LOGO_AI = ON
HEADER_LOGO_AI_SIZE = M
```

--- Sidebar logo (left sidebar + mobile slide-out drawer) -------------------
Same knobs, applied to the sidebar. Default = M each.
```
SIDEBAR_LOGO_NAME = M
SIDEBAR_LOGO_AI = ON
SIDEBAR_LOGO_AI_SIZE = M
```


===============================================================
================= HOME PAGE HEADER ============================
===============================================================
The top header controls (logo sizes for the header live in the LOGO section above).

### HEADER_THEME_TOGGLE — show or hide the light/dark toggle in the header
Default = ON · Valid: ON / OFF
```
HEADER_THEME_TOGGLE = OFF
```

### CREDITS — the Pro-credits indicator
BATTERY = little battery · DIAL = round gauge · OFF = hidden. Default = BATTERY
BATTERY / DIAL are only the starting look: each visitor can change it in Settings → Credits
(on/off, battery · gauge · ring, digital · analog), saved in their browser.
OFF hides the counter for everyone (header and home) and removes Settings → Credits too.
Off since 2026-12-06; set DIAL to bring it back.
```
CREDITS = OFF
```

### GET_STARTED — how the sign-up call-to-action looks
BUTTON = labelled button (uses GET_STARTED_TEXT) · ICON = person icon. Default = BUTTON
```
GET_STARTED = ICON
```

### GET_STARTED_TEXT — label used when GET_STARTED = BUTTON
```
GET_STARTED_TEXT = Get Started
```


===============================================================
================= PRICING MODAL ===============================
===============================================================
The Pro pricing window. Use these during a promo so the price reads as a deal,
not "the price of CuriosAI". Set the promo lines to OFF when the promo ends.

### PRICE_MONTHLY / PRICE_YEARLY — the prices shown
They must match the Stripe prices the checkout charges (Supabase secrets
STRIPE_MONTHLY_PRICE_ID / STRIPE_YEARLY_PRICE_ID). Christmas 2026 (from 2026-12):
monthly price_1ULfTWBIQFhjr01IJElMYMZ5 ($5), yearly price_1ULfTeBIQFhjr01IMwGQ4QPR ($50)
(the Halloween prices, reused). Before it, Black Friday (ended): price_1URhI4BIQFhjr01IGXzDjTiX
($1) / price_1URhI5BIQFhjr01IrK7AJEiV ($10).
```
PRICE_MONTHLY = $5
PRICE_YEARLY = $50
```

### PROMO_YEARLY_NOTE — line under the yearly price
Default = OFF · any text, a text key from src/locales (shown translated), or OFF
twoMonthsFree = "2 months free" — true: $50/year vs 12 × $5 = $60.
```
PROMO_YEARLY_NOTE = twoMonthsFree
```

### PROMO_LABEL — tag shown above the Premium price
Default = OFF · any text, a text key from src/locales (shown translated), or OFF
While it's on, the pricing window also shows the animated diagonal promo band
(label · monthly · yearly · yearly note), whatever BANNER says.
```
PROMO_LABEL = promoChristmas
```

### PROMO_STYLE — what decorates the pricing window during a promo
BAND = the animated diagonal band · GARLAND = a garland of coloured Christmas lights. Default = BAND
```
PROMO_STYLE = GARLAND
```

### Promo animation over the price (no setting: a folder)
While PROMO_LABEL and PROMO_REGULAR_MONTHLY are on, the pricing window opens on the regular
price and a small animation plays over the Premium price, then the price drops to the promo one.
Each animation is a folder in `src/promos/` (none today: the Christmas Santa sleigh was removed on
2026-12-11). With no folder the window just shows the promo price; drop in a folder to add one.

### PROMO_REGULAR_MONTHLY — regular monthly price, shown struck through next to the price
Default = OFF · any price text (e.g. $10), or OFF
Only claim a regular price that really exists in Stripe ($10/month "Monthly
Subscription" does), otherwise the "50% off" isn't true.

When the promo ends: set PROMO_LABEL = OFF, PROMO_REGULAR_MONTHLY = OFF,
PROMO_REGULAR_YEARLY = OFF and BANNER = OFF, point the Supabase secrets back to the regular
prices and set PRICE_MONTHLY / PRICE_YEARLY to match — the checkout doesn't change from here.
```
PROMO_REGULAR_MONTHLY = $10
```

### PROMO_REGULAR_YEARLY — regular yearly price, shown struck through on the yearly view
Default = OFF · any price text (e.g. $100), or OFF
Same rule as the monthly one: Stripe has no $100 yearly price yet (only the $50 promo one), so
create that regular yearly price in Stripe for the "50% off" to be literally true.
```
PROMO_REGULAR_YEARLY = $100
```

### PACK_PRICE / PACK_REGULAR / PACK_CREDITS — the credit pack under the plans
Credits without a subscription; they never expire and are spent after the plan's
daily / weekly / monthly allowance. Optional auto-recharge buys the next pack with
the saved card when they run out.
The checkout charges the Stripe price STRIPE_CREDITS_PRICE_ID (Supabase secret; if
unset, the code's default price_1UjSnBBIQFhjr01IAj9Av3fS = $10 one-time, product
"Curios Credits — 10,000"). The credit count a pack adds is that price's
metadata.credits in Stripe, so change both together.
PACK_REGULAR is shown struck through; it must really exist in Stripe:
price_1UjSsiBIQFhjr01Id3x4nQLQ = $20 (regular, same product). OFF hides it.
Plan allowances (credits per day / week / month) live in the database table
credit_plans; costs per action in src/config/proCredits.ts.
```
PACK_PRICE = $10
PACK_REGULAR = $20
PACK_CREDITS = 10000
```


===============================================================
================= MODELS ======================================
===============================================================
Which AI models answer questions. Every question is first rated by the
OpenAI Decisions API as easy / normal / complex, and the matching tier
answers it, in every mode (Search, Stories, Video, Character):

  easy    → LUNA   (fast, cheapest)
  normal  → SOL    (default)
  complex → ASTRA  (best; costs the user 1 Pro credit)

Without credits, a complex question is answered by SOL and the user sees a
notice offering Upgrade (to continue with ASTRA) or Dismiss.
Any invalid model name falls back to the default shown.
Approximate cost per Search answer: LUNA ~$0.0007 · SOL ~$0.013 · ASTRA ~$0.065.

### MODEL_ROUTER — rate each question and pick the tier
ON = Luna / Sol / Astra by difficulty · OFF = always SOL. Default = ON
```
MODEL_ROUTER = ON
```

### MODEL_LUNA / MODEL_SOL / MODEL_ASTRA — the three answer tiers
Defaults: gpt-6-luna · gpt-6.1-sol · gpt-6-astra
```
MODEL_LUNA = gpt-6-luna
MODEL_SOL = gpt-6.1-sol
MODEL_ASTRA = gpt-6-astra
```

### MODEL_DEEP — fallback for Search's "Ask Deeper" (free, no credit)
Ask Deeper (Search) and Long Read (Magazine) answer one model up from the question's own
(LUNA → SOL, SOL → ASTRA); this model is only used if that can't be decided.
Default = gpt-6.1-sol
```
MODEL_DEEP = gpt-6.1-sol
```

### MODEL_UTILITY — behind-the-scenes helpers (query rewriting, topics, articles)
Default = gpt-6-luna
```
MODEL_UTILITY = gpt-6-luna
```

### MODEL_IMAGE — generated images (Search, Stories)
Default = gpt-image-2
```
MODEL_IMAGE = gpt-image-2
```

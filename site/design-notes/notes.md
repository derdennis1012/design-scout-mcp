# Design notes for the website (not deployed)

Measured on 2 December 2026 with `scripts/screenshots/measure-reference.mjs` (headless Chromium, 1440 x 900 and
390 x 844). Raw values: `measurements.json`. Reference screenshots go to `shots/` and review screenshots of this site
to `review/` (both ignored by git, they show third-party sites or are regenerated with `site-check.mjs`).

## welobadge.com (main reference)

- Typeface: Inter everywhere. Body 16 px, line height 22.7 px, letter spacing -0.011 em, text #0A0A0A on #FFFFFF.
- H1 80.6 px, weight 400, line height 0.98, letter spacing -0.042 em (-3.39 px), centered, about 960 px wide.
- H2 46 px, weight 500, letter spacing -0.034 em. A second, larger H2 size (80.6 px) for the photo section.
- Lede 16 px, centered, about 400 px wide, three lines. One sentence per section.
- Buttons 34 to 40 px high, padding 0 14 px, 14 to 16 px text, weight 400. Primary #0A0A0A, secondary #F4F4F5.
  Welo uses full pills (999 px); we deliberately use 8 px corners.
- Surfaces: #FFFFFF and #F4F4F5. Radii mostly 10 to 24 px on cards, the stages 24 px.
- Structure: centered headline, then a full-width light gradient stage (cyan to lavender, 1362 px wide at 1440,
  20 px from the viewport edge) holding real product UI. Auto-advancing tabs above a stage with a pause button.
  Stats row: six columns separated by 1 px hairlines, small label, large number, one line of text.
  Logo strip directly below the hero stage. Sections 600 to 1100 px tall, lots of white between them.

## resend.com and linear.app (developer tools)

- Resend: dark, H1 96 px serif, H2 56 px weight 400 with -0.05 em, body 18 px #A1A4A5. Buttons 8 px radius, 1 px
  outlines. Real code and product UI as visuals.
- Linear: Inter Variable 510, H1 64 px with -0.022 em, H2 48 px, body 15 px. Hero = the real app window under the
  headline, cropped by the fold. Radii 4 to 12 px, pills only for small buttons.

## What we took, what we did not

- Taken: one centered headline with a short lede, a light stage with the real product in it, the window cropped at
  the bottom of the stage (Linear), auto-advancing tabs with pause (Welo), hairline columns for the safety facts
  (Welo stats row), logo wall under the hero, one sentence per section.
- Own: palette (white, wash #F6F7F9, ink #0E1116, cobalt #2F54EB for links and the active state, green #0F8A4C for
  passing licenses and contrast, amber #A6520B for missing licenses), stages in sky blue, mint and peach,
  corners 6 to 12 px, no pills, no glow, monospace only where the text is code.
- H1 here 76 px, weight 500, -0.045 em; H2 44 px, weight 500, -0.035 em; body 16 to 18 px.

## Alignment checks (1440 px, last round)

Header, agent window, kind tabs panel, logo dock, result cards, install steps, safety block and footer all start at
x = 144 and end at x = 1296 (0 px deviation). Install steps and result cards have equal heights.

## Round of 7 December 2026

- Security: third-party SVG is rebuilt from an element and attribute allowlist (`site/src/sanitize.js`, used at build
  time and by the live search), links must be http(s), font family names must match `[A-Za-z0-9 .'-]`, ids and hex
  colors are checked. `site/scripts/sanitize.test.mjs` runs before every site build.
- Type scene: the 3,700 px scroll scene became a specimen board (about 560 px at 1440): the selected family large with
  an editable sample line, all ten families set in themselves in an index grouped by search. It advances by itself
  while in view (the hairline under the selected family is the timer) and stops for good on any click, key or typing.
- Logo dock: every tile is drawn the same way, the mark in ink on a white tile and the brand color on hover. Sources
  without a Simple Icons logo use a mark cut out of their recorded favicon (`scripts/screenshots/favicon-marks.mjs`).
- Hero on phones: the split rests fully on the result; a two-button switch shows either page in full.
- Live search: photos open with the recorded answer and search only on Enter, which the button color and a hint
  say; empty and error states name the source and offer words to try or "Try again".
- Install: a third step shows the recorded answers to the two searches in the example prompt.
- Layout shift: Inter is preloaded and has a metric-matched local fallback; the `js` class is set before the styles,
  so the found fonts load only near their section. Lighthouse mobile went from 90 to 98 with that.
- Checks: `site-check.mjs` (Chromium, Firefox, WebKit at 1440, 768, 390, 320, with and without scripts, reduced
  motion, dark system setting) and `site-interact.mjs` (axe, keyboard, live search with simulated 429/500, links,
  frame times and CLS).

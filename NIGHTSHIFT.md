# Night Shift — mobile animation and lag

Start: 2026-12-25 23:25:05 -0800
Branch: perf/mobile-night-shift (fast-forwarded to main `2d96eec` before work)
Stop by: 2026-12-26 05:25:05 -0800
Stopped early: 2026-12-25 23:40 -0800 (no more low-risk wins left)

## Log

- 23:25 Branch fast-forwarded to main. Surveyed CSS/JS for motion, touch hover, and phone lag.
- 23:28 `speed up address lookup`: cache street keys in the index and direct-address search.
- 23:31 `stop hover styles sticking on touch`: wrap all 72 `:hover` rules in `@media (hover: hover)`.
- 23:33 `calm motion and pause off-screen charts`: shorter/softer entrances, smaller drift, slower chart motion reduced, off-screen chart animations paused, duplicate motion rules removed from home.css.
- 23:35 `make mobile menu motion cheaper`: menu panel now animates only opacity/transform.
- 23:36 `extend tap feedback to more boxes`: info accordion toggle and resource panel get the 150 ms press; text inputs no longer scale their panel.
- 23:37 `cut work in scroll and progress scripts`: back-to-top sync on rAF and only on state change; reduced-motion media query cached.
- 23:38 `lighten popup blur on phones`: account popup scrims blur 6px → 2px (congrats overlay unchanged).
- 23:39 `load the resource image only when chosen`: remove empty `src=""`, add `loading="lazy"`.
- 23:40 `fade pie slices without scaling`; `build the chart only when it is near the screen`; `play star border only for keyboard focus`; map.py version sync.
- 23:40 Final phone-size checks passed on all pages.

## What changed (before → after)

| Item | Before | After |
| --- | --- | --- |
| Address index build / street search | normalize street per address (~122k rows) and per row on direct search | normalize each street name once; direct search reads cached keys |
| Touch hover | `:hover` styles matched after tap on phones | all `:hover` rules inside `@media (hover: hover)` |
| Home hero background drift | 6 s, ±1.5% translate | 5 s, ±0.8% translate |
| Hero entrance / image / actions | 320/340/300 ms, up to 8px travel, image scale 0.99 | 280/300/260 ms, 6px travel, no scale, mobile 260 ms |
| Scroll reveals | 10px travel, 300 ms, opacity 0.88–0.92 | 8px travel, 260 ms, opacity 0.9–0.94 |
| Panel / dialog entrances | 220–280 ms, dialog -8px + scale 0.985 | 200–240 ms, dialog -4px + scale 0.992 |
| Map top list / bars | 240 ms / 320 ms, delays 30–120 ms | 200 ms / 240 ms, delays 20–80 ms |
| Chart bars / pie slices | 360 ms bounce / 340 ms 0.97–1 scale, 25 ms stagger (max 150) | 260 ms ease / 220 ms opacity fade only, 15 ms stagger (max 75) |
| Off-screen chart work | animations ran and SVG built at page load | animations paused and chart DOM built only when panel is near the screen (200px margin) |
| Mobile menu open | animated max-height, padding, border-width (layout) + transform -6px | opacity 140 ms + transform 160 ms ease, -4px |
| Tap feedback | buttons/links/checkbox plus some boxes; accordion summary and resource panel skipped; text input tap scaled the whole address panel | same 0.98 / 150 ms press, now also info accordion toggle and resource panel; text inputs excluded |
| Star border sweep | played on any focus, including phone taps | plays on mouse hover and keyboard `:focus-visible` only |
| Popup scrim blur | blur(6px) (home/checklist/info/map), blur(4px) confirm dialog | blur(2px); checklist congrats overlay stays blur(6px) |
| Back-to-top scroll handler | DOM writes on every scroll event | one rAF per frame, writes only when visibility changes |
| Progress script | `matchMedia()` called each animation frame | media query created once |
| Resource image | `<img src="">` (extra request), no lazy load | no src until picked, `loading="lazy"` |
| Checklist jump highlight | 600 ms box-shadow flash | 420 ms |

Checklist completion celebration (confetti, sound, congrats popup animation and overlay) is unchanged.

## Tested

Headless Chrome, 390×844, touch emulation, mobile device metrics, served from `docs/`:

- `home.html`, `checklist.html`, `information.html`, `privacy.html`, `terms.html`, `signup.html`, `login.html`, `index.html`, `map.html`: no console errors (ignored external Turnstile domain error on localhost), no horizontal overflow.
- Map page builds Leaflet with canvas renderer (`prefer_canvas`), 0 SVG overlay paths, 2 tabs.
- Touch (`(hover: none)` matched): checklist item tap fires only `motion-tap-press` at 150 ms; info accordion toggle fires tap; text input tap does not scale panel; label tap still scales checklist item.
- Hover gating confirmed: on touch emulation `(hover: hover)` is false.
- Off-screen chart: checklist chart hidden/not built at load, built after scrolling the panel into view; paused while pending.
- Reduced motion: tap adds no class/animation, transform is `none`.
- `python check_map_sync.py` passes (map.html/map.py sync, asset versions, CSP hashes). No inline script was edited, so CSP hashes did not change.
- Address lookup on checklist page: 122,795 points / 4,243 streets, 3 results for "1 Almaden" (checksum only; no timing before change was taken).

## Still needs a real phone

- Real touch feel of the 0.98 / 150 ms press and the button hover removal (iOS Safari especially).
- Real scroll smoothness on the home and checklist pages with a mid-range phone (chart pause/build and tap press).
- Map pan/zoom feel on a real phone (3.4 MB inline geometry is unchanged because map geometry must not change).
- Popup blur 2px look on a real screen (home/checklist/info/map account popups).
- Keyboard Tab focus on the "Start your Checklist" CTA still plays the star border sweep.

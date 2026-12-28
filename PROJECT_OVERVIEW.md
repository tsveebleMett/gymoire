# Project Overview

Gymoire is a portrait-first training, nutrition and body-weight journal with a German-language React interface that works offline except for barcode lookups, styled as an aged quest book. It supports workouts, calendar backfilling, progress statistics and body-weight tracking. Jimmy, a horned kettlebell, is the mascot, launcher icon and splash screen face.

## Architecture

- `src-tauri/core`: Rust domain models, stable exercise catalog, training-day and statistics calculations, repository and `SaveStore`.
- `src-tauri/src`: Tauri 2 commands and native file storage.
- `src-tauri/wasm`: wasm-bindgen exports and browser localStorage implementation.
- `src/engine`: typed API and runtime selection between Tauri invoke and WASM.
- `src-tauri/core/src/nutrition.rs`: foods, entries, goals, barcode check digits, Open Food Facts parsing and day totals.
- `src-tauri/core/src/fitnotes.rs`, `src/fitnotes.tsx`: import of FitNotes CSV exports.
- `src/exercise.tsx`: exercise screen with the areas Tracking, Historie and Graph, plus the set form.
- `src/nutrition.tsx`: Nutrition screen and its dialogs. `src/engine/barcode.ts`: camera scan (Tauri plugin, Android only) and product request.
- `src/App.tsx`: Today, Calendar and Statistics screens (Statistics holds the Training and Weight areas); shared daily log, exercise search/creation, set and weight forms, undo notifications.
- `src/components/ui`: original fantasy-styled buttons, inputs, cards, badges, segments, dialogs, loading states, checkbox, toast, touch scrollbar, screen-icon medallion and SVG charts.
- `src/sound/pageTurn.ts` synthesizes a short paper turn and action effects with Web Audio. `src/sound/context.ts` shares a lazy AudioContext across both groups and fades the previous sound in a group when another starts. The effects work offline.
- `src/jimmy.tsx`, `src/jimmyMood.ts`: mascot component and the rules for his mood and line. Faces are flat-colour SVGs in `src/assets/jimmy`.
- `src/splash.ts`: removes the splash screen, whose markup and styles are inline in `index.html`.
- `src/format.ts`: German numbers, local calendar dates and display formatting.
- `src/assets`: locally bundled OFL Crimson Pro and replaceable procedural SVG parchment texture on a plain black background. Styling and texture variables are in `src/style.css`.
- `src-tauri/icons/android`: versioned launcher icon (adaptive, themed and legacy) and splash theme. `scripts/android-icons.mjs` copies them into the git-ignored Android project before each dev/build.
- `scripts`: WASM build and generated Android orientation patch. iOS orientation is specified in `src-tauri/Info.ios.plist`.

## Data

Version 1 uses `customExercises`, `sets`, and `bodyWeights` in `gymoire.json`. Exercise catalog IDs are permanent. Dates are local calendar dates and local date-times. The optional `customFoods`, `foodEntries` and `nutritionGoals` extend version 1; files without them open unchanged. The native store uses atomic replacement; browser mode uses one localStorage entry. One weight per day is maintained.

The Android storage path attempts to preserve Flutter's `app_flutter` documents directory; migration and mobile orientation still require verification on real devices.

## Domain

Sets of a day form a workout. Past-day sets are placed at 18:00 or three minutes after the last set, but never beyond that day. Training weeks start Monday. Streaks end today or yesterday. Epley 1RM is capped at 12 repetitions; bodyweight sessions use maximum repetitions. Records only compare sessions of the same kind; the first weighted session after bodyweight training also counts as a record. Exercises with any weighted session are measured in kilograms. Weekly goal is three training days.

Food values are per 100 g or ml: calories, protein, carbohydrates and fat. Each entry stores a copy of its food, so later corrections do not change history. A barcode resolves to the user's own food first, then to a logged product, then to Open Food Facts. Missing or implausible database values are never treated as zero; the user has to supply them. Product data is ODbL-licensed: `source` records its origin even after corrections, and the interface shows the attribution.

A FitNotes import replaces stored data by kind: the workout export replaces sets and custom exercises, the body tracker export replaces weights. Nutrition is only cleared on request. Each catalog exercise has at most one FitNotes counterpart; all others become custom exercises. FitNotes exports no times, so sets keep their order from 18:00 on. Rows without repetitions, unknown categories and future days are skipped. A file that is unreadable or has no usable rows changes nothing.

## Interface

- Today shows weekly goal progress, today's set count and volume, record/rest information and the daily log.
- Jimmy opens the Today card with one short line. His mood follows this order: record today, sets today (proud), streak of four or more days (asleep, rest day), weekly goal reached (proud), otherwise ready.
- The splash screen is the front of an old leather book: Jimmy in a stamped medallion, then the gold-stamped name, then the cover swings open onto the app after 1.7 seconds; a tap opens it early and reduced motion fades it. Android first draws the same medallion at the same place on plain leather brown, because its system splash allows only a colour and an icon.
- `assets/cover/render.py` (Python with Pillow, numpy and scipy) renders the cover layers in `src/assets/cover`, the launcher icon and the native splash medallion from vector shapes and `leather.webp`. Run it after changing Jimmy's shape; the output is versioned, so builds do not need Python.
- Headers show only the screen name with a gold lucide icon matching the active tab or dialog. Interface copy is functional; the parchment retains stains, foxing, fibres, grain and creases, without tea rings.
- Switching tabs plays the procedural page-turn sound; tapping the active tab is silent. Playback starts from a user gesture and audio failures do not block navigation. Android WebView uses the standard Web Audio output API, without microphone or native permission requests; device playback remains a native verification step.
- Successful writes, deletions and undo have distinct effects. A newly logged set that sets a record plays a separate effect. Barcode lookups and action errors also have audio feedback.
- Calendar marks trained muscle groups, disables future days and shares the same editable daily log with Today.
- Pressing an exercise in a daily log, or choosing one, opens its own screen for that day: Tracking adds and edits sets, Historie lists every session (30 at a time), Graph shows the progress. Statistics opens the same screen on Historie. Closing it returns to the selected calendar day.
- Exercise selection supports text and muscle-group filters, the five most recent exercises and custom exercises.
- Set entry uses 2.5 kg and one-repetition steppers, prefills the last set for repetition, and supports editing and deletion with undo.
- Nutrition shows calories and macronutrients against optional daily goals and logs four meals per day, including past days.
- While scanning, the page turns transparent and the camera preview shows behind it. The back button ends the scan.
- Statistics covers the selected range day by day and compares it with the equally long period before. Training bars show weeks up to half a year, then weekly averages per month (up to three years) or year, always against the goal of three. It also shows all muscle groups including untrained groups, and all-time records linking to full session histories.
- Weight is an area of Statistics. Its history renders 30 entries at a time (`src/useLazyCount.ts`). It supports dated entries, 0.1 kg steps, a timeline, same-day replacement, editing and deletion with undo.
- The gear in the header opens Settings with nutrition goals, independent page and action sound switches, and FitNotes import. Sound settings are stored per device in localStorage. An existing muted installation starts with both sound groups off.
- Training, weight and exercise graphs share one range bar (`src/range.tsx`): 1 month, 3 months, 1 year, 5 years, everything or custom dates. The weight chart adds a least-squares trend line over the entries shown.
- Text is at least 15 px, including chart labels; the UI smoke test measures it. The history lists one set per row with prominent weight and repetitions.
- The FitNotes import opens from Settings and shows what is added and deleted before it writes.
- Line-chart points are selectable; above 40 points the nearest one to the tap is selected. Navigation and input do not require hover. Dialogs trap keyboard focus and support Escape.
- Layout targets 360–430 px portrait viewports, applies safe-area insets, disables viewport zoom and shows a rotate-to-portrait guard in mobile landscape. Native platform orientation still needs a device check; manifest transformation and iOS configuration have automated coverage.

## Checks

Run `cargo test --manifest-path src-tauri/Cargo.toml --workspace`, `cargo check --manifest-path src-tauri/Cargo.toml --workspace`, `npm run typecheck`, `npm run build`, and `npm test` at repository root.

`scripts/ui-smoke.mjs` exercises the real browser WASM runtime and localStorage with a temporary browser profile, creates screenshots and writes `checks.json`. It also checks medallion icons, functional copy and real Web Audio calls through a browser-side spy, including distinct action effects, sound settings, silent active-tab clicks and audio failure recovery. It requires an available `playwright-core` module and Chromium-compatible browser. See README for invocation. No test data or test-only hooks are included in the production interface.

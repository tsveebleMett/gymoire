# Project Overview

Gymoire is a portrait-first training and body-weight journal. Its frontend is currently a placeholder, not a finished application.

## Architecture

- `src-tauri/core`: Rust domain models, stable exercise catalog, training-day and statistics calculations, repository and `SaveStore`.
- `src-tauri/src`: Tauri 2 commands and native file storage.
- `src-tauri/wasm`: wasm-bindgen exports and browser localStorage implementation.
- `src/engine`: typed API and runtime selection between Tauri invoke and WASM.
- `src`: React 18, TypeScript, Vite and Tailwind 3. The four journal screens are not yet implemented.
- `scripts`: WASM build and generated Android orientation patch. iOS orientation is specified in `src-tauri/Info.ios.plist`.

## Data

Version 1 uses `customExercises`, `sets`, and `bodyWeights` in `gymoire.json`. Exercise catalog IDs are permanent. Dates are local calendar dates and local date-times. The native store uses atomic replacement; browser mode uses one localStorage entry. One weight per day is maintained.

The Android storage path attempts to preserve Flutter's `app_flutter` documents directory; migration and mobile orientation still require verification on real devices.

## Domain

Sets of a day form a workout. Past-day sets are placed at 18:00 or three minutes after the last set. Training weeks start Monday. Streaks end today or yesterday. Epley 1RM is capped at 12 repetitions; bodyweight sessions use maximum repetitions. Weekly goal is three training days.

## Checks

Run `cargo test` and `cargo check` from `src-tauri`, and `npm run typecheck` and `npm run build` at repository root.

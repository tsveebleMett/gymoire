# Gymoire

Gymoire is a local, portrait-first training, nutrition and body-weight journal built with Tauri 2, React, TypeScript and Rust. Its German interface resembles an old quest book, using original procedural artwork and a locally bundled OFL font.

## Features

- **Today:** weekly goal (three training days), sets, volume, personal records and a shared daily training log.
- **Calendar:** muscle-group markers and editable past workouts.
- **Exercises:** own screen with tracking, history and graph, search, muscle filters, recent exercises and custom exercises.
- **Sets:** weight/repetition steppers, repeat from last values, edit, delete and undo; 0 kg denotes bodyweight.
- **Statistics:** selectable range with comparison to the period before, training bars, muscle-group totals, records and exercise details with timeline and every session.
- **Nutrition:** food log per meal with calories, protein, carbohydrates and fat; barcode scanner on Android, barcode number entry elsewhere, custom foods, corrections and daily goals.
- **FitNotes import:** replaces training and body weights with the CSV exports of FitNotes, with a preview and undo.
- **Weight** (in Statistics): dated input, history, chart with selectable range and trend line, edit and delete with undo.

The mobile layout targets 360–430 px portrait widths with safe-area support.
Landscape shows a rotation instruction. The mascot Jimmy, a horned kettlebell,
comments the training day and appears on the splash screen and Android launcher.
No remote fonts, image generation or proprietary game assets are used. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Development

Install Node.js, Rust, the `wasm32-unknown-unknown` target and `wasm-pack`, then run:

```sh
npm install --offline --no-audit --no-fund
npm run dev
```

The browser uses the Rust WASM core and localStorage. Run `npm run tauri:dev` for the native shell. The Tauri Android and iOS commands are exposed as `npm run tauri:android:*` and `npm run tauri:ios:*`.

## Checks

```sh
cargo test --manifest-path src-tauri/Cargo.toml --workspace
cargo check --manifest-path src-tauri/Cargo.toml --workspace
npm run typecheck
npm run build
npm test
```

Native storage is `gymoire.json`, compatible with version 1 of the Flutter format. Data is local and is not synchronized.

Looking up a barcode that is not stored locally sends only that barcode and the
app name and version to [Open Food Facts](https://world.openfoodfacts.org).
Everything else works offline.

### Browser smoke test and screenshots

With `npm run dev` running, use an existing Playwright Core installation and
Chromium/Edge. The test starts an isolated browser context and populates only
that context's localStorage through the production WASM API.

```powershell
$env:PLAYWRIGHT_MODULE = '<path-to-playwright-core>'
$env:BROWSER_PATH = '<path-to-chromium-or-msedge.exe>'
$env:SCREENSHOT_DIR = '<output-directory>'
node scripts/ui-smoke.mjs
```

`APP_URL` defaults to `http://localhost:1420`. The test covers CRUD and undo,
repeat defaults, custom exercises, records, past-day entry, statistics, weight,
nutrition with a mocked product database, reload persistence, 360/390/430 px overflow, the custom scrollbar and the
landscape guard. Screenshots default to `ui-screens/`.

Android launcher icon and splash theme are versioned in `src-tauri/icons/android`
and copied into the generated project before dev/build (`npm run android:icons`
runs it by hand).

Android orientation is patched in the generated Tauri manifest before dev/build;
iOS orientation is declared in `src-tauri/Info.ios.plist`. Real-device native
orientation and the inherited Flutter data-directory migration remain device
validation tasks.

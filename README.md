# Gymoire

Gymoire is a mobile-first training and body-weight journal built with Tauri 2, React, TypeScript and Rust. The current frontend is a placeholder; workout screens are not yet implemented.

## Development

Install Node.js, Rust, the `wasm32-unknown-unknown` target and `wasm-pack`, then run:

```sh
npm install
npm run dev
```

The browser uses the Rust WASM core and localStorage. Run `npm run tauri:dev` for the native shell. The Tauri Android and iOS commands are exposed as `npm run tauri:android:*` and `npm run tauri:ios:*`.

## Checks

```sh
cd src-tauri
cargo test
cargo check
cd ..
npm run typecheck
npm run build
```

Native storage is `gymoire.json`, compatible with version 1 of the Flutter format. Data is local and is not synchronized.

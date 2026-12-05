# AGENTS.md

Gymoire is a Tauri 2 training journal with a React/TypeScript frontend and a Rust core. The frontend is currently a placeholder.

- Read [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) and [README.md](README.md).
- Keep domain rules in `src-tauri/core`, independent of Tauri and browser APIs.
- Never change catalog IDs; stored sets refer to them.
- Preserve compatibility with version-1 Flutter JSON, or add an explicit migration.
- Run `cargo test` and `cargo check` in `src-tauri`, then `npm run typecheck` and `npm run build` at the root.
- Use original, procedural artwork and local fonts only. Do not copy game assets.

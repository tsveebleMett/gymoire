// Copies the versioned launcher icons into the generated Android project.
// src-tauri/gen/android is git-ignored, so `tauri android init` would otherwise
// fall back to the default icons. No-op without a generated project.
import { cpSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "src-tauri/icons/android");
const res = resolve(root, "src-tauri/gen/android/app/src/main/res");
if (existsSync(res)) cpSync(source, res, { recursive: true });

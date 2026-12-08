import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['gymoire_wasm.js', 'gymoire_wasm_bg.wasm'].map(f => join(root, 'src/wasm-pkg', f));
function newest(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  return stat.isDirectory() ? Math.max(0, ...readdirSync(path).map(f => newest(join(path, f)))) : stat.mtimeMs;
}
const sources = ['src-tauri/core', 'src-tauri/wasm', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock'].map(f => join(root, f));
if (!process.argv.includes('--force') && files.every(existsSync) && Math.min(...files.map(newest)) >= Math.max(...sources.map(newest))) process.exit(0);
const result = spawnSync('wasm-pack', ['build', 'src-tauri/wasm', '--target', 'web', '--release', '--out-dir', '../../src/wasm-pkg', '--out-name', 'gymoire_wasm', '--no-pack'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (result.error || result.status !== 0) process.exit(result.status || 1);

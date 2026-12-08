import { invoke, isTauri } from '@tauri-apps/api/core';

type Wasm = typeof import('../wasm-pkg/gymoire_wasm');
let wasmPromise: Promise<Wasm> | undefined;

async function browserModule(): Promise<Wasm> {
  wasmPromise ??= import('../wasm-pkg/gymoire_wasm').then(async module => {
    await module.default();
    return module;
  });
  return wasmPromise;
}

export async function call<T>(operation: string, args: Record<string, unknown> = {}): Promise<T> {
  if (isTauri()) return invoke<T>(operation, { args });
  const module = await browserModule();
  const method = (module as unknown as Record<string, unknown>)[operation];
  if (typeof method !== 'function') throw new Error(`Unknown operation: ${operation}`);
  return JSON.parse((method as (args: string) => string)(JSON.stringify(args))) as T;
}

import { isTauri } from "@tauri-apps/api/core";
import {
  cancel,
  Format,
  openAppSettings,
  requestPermissions,
  scan,
} from "@tauri-apps/plugin-barcode-scanner";
import { version } from "../../package.json";
import { api, type ParsedProduct } from "./api";

export const canScan = isTauri() && /Android/i.test(navigator.userAgent);
export { openAppSettings };

let scanning = false;
/** Ends a running scan. Returns whether there was one. */
export function cancelScan(): boolean {
  if (!scanning) return false;
  void cancel().catch(() => {});
  return true;
}

export async function requestCamera(): Promise<boolean> {
  return (await requestPermissions()) === "granted";
}

/** Shows the camera behind the transparent page; null when cancelled. */
export async function scanBarcode(): Promise<string | null> {
  scanning = true;
  document.documentElement.classList.add("scanning");
  try {
    const result = await scan({
      windowed: true,
      formats: [Format.EAN13, Format.EAN8, Format.UPC_A],
    });
    return result.content;
  } catch (error) {
    if (/cancel/i.test(String(error))) return null;
    throw error;
  } finally {
    scanning = false;
    document.documentElement.classList.remove("scanning");
  }
}

/** Looks up a normalized barcode; null when the database does not know it. */
export async function fetchProduct(
  barcode: string,
  signal: AbortSignal,
): Promise<ParsedProduct | null> {
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort);
  const timer = setTimeout(abort, 12000);
  try {
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_de,brands,product_quantity_unit,serving_quantity,serving_quantity_unit,nutriments`,
      {
        // Browsers do not let pages set User-Agent itself.
        headers: { "X-User-Agent": `Gymoire/${version}` },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: request.signal,
      },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await api.parseProduct(barcode, await response.text());
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

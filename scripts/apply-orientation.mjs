import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = resolve(
  root,
  "src-tauri/gen/android/app/src/main/AndroidManifest.xml",
);
export function portraitManifest(xml) {
  const match = xml.match(
    /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/s,
  );
  if (!match) throw new Error("MainActivity not found in Android manifest");
  const tag = match[0];
  const next = tag.includes("android:screenOrientation=")
    ? tag.replace(
        /android:screenOrientation="[^"]*"/,
        'android:screenOrientation="portrait"',
      )
    : tag.replace(
        "<activity",
        '<activity android:screenOrientation="portrait"',
      );
  return xml.replace(tag, next);
}
// ML Kit creates its registrars through reflection. Its own rules keep the classes,
// but current R8 versions still strip their constructors, which crashes the barcode
// scanner in release builds. The generated project picks up every *.pro file.
export const scannerRules = `-keepclassmembers class * implements com.google.firebase.components.ComponentRegistrar {
    public <init>();
}
`;
if (existsSync(manifest)) {
  writeFileSync(
    resolve(root, "src-tauri/gen/android/app/proguard-gymoire.pro"),
    scannerRules,
  );
  const xml = readFileSync(manifest, "utf8");
  const next = portraitManifest(xml);
  if (next !== xml) writeFileSync(manifest, next);
}

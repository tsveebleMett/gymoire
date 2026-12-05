import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { portraitManifest } from "./apply-orientation.mjs";

test("Android MainActivity receives a portrait lock without modifying other activities", () => {
  const source =
    '<manifest><activity android:name=".OtherActivity"/><activity android:name=".MainActivity" android:exported="true"></activity></manifest>';
  const result = portraitManifest(source);
  assert.match(
    result,
    /android:screenOrientation="portrait" android:name="\.MainActivity"/,
  );
  assert.match(result, /<activity android:name="\.OtherActivity"\/>/);
  assert.equal(portraitManifest(result), result);
});
test("Android replaces an existing orientation and rejects a missing MainActivity", () => {
  assert.match(
    portraitManifest(
      '<activity android:name=".MainActivity" android:screenOrientation="sensor">',
    ),
    /screenOrientation="portrait"/,
  );
  assert.throws(
    () => portraitManifest("<manifest/>"),
    /MainActivity not found/,
  );
});
test("iPhone and iPad permit only portrait", () => {
  const plist = readFileSync(
    new URL("../src-tauri/Info.ios.plist", import.meta.url),
    "utf8",
  );
  assert.equal(
    (plist.match(/<string>UIInterfaceOrientationPortrait<\/string>/g) ?? [])
      .length,
    2,
  );
  assert.doesNotMatch(plist, /Landscape|PortraitUpsideDown/);
});

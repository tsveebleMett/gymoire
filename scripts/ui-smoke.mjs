// Run with PLAYWRIGHT_MODULE pointing to an offline playwright-core installation.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const output = resolve(process.env.SCREENSHOT_DIR || "ui-screens");
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.BROWSER_PATH ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
await page.clock.setFixedTime(new Date(2026, 11, 5, 12));
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
const report = [];
const check = (name, condition) => {
  assert.ok(condition, name);
  report.push(name);
};
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const screenshot = async (name) => {
  await page.locator(".skeleton").waitFor({ state: "hidden" });
  if (
    !name.includes("toast") &&
    (await page
      .getByRole("button", { name: "Meldung schließen", exact: true })
      .count())
  )
    await click("Meldung schließen");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(output, `${name}.png`) });
};
const snapshot = () =>
  page.evaluate(async () =>
    (await import("/src/engine/api.ts")).api.snapshot(),
  );
try {
  await page.goto(process.env.APP_URL || "http://localhost:1420");
  await page.getByText("Eine unbeschriebene Seite").waitFor();
  await screenshot("01-heute-leer");
  await click("Übung eintragen");
  await page
    .getByRole("button", { name: /Bankdrücken/ })
    .first()
    .waitFor();
  await screenshot("02-uebungssuche");
  await page.getByRole("textbox", { name: "Übung suchen" }).fill("Bankdrücken");
  await page
    .getByRole("button", { name: /Bankdrücken/ })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByText("Erster Satz dieser Übung")
    .waitFor();
  await screenshot("03-satzeingabe");
  await page
    .getByRole("textbox", { name: "Gewicht · kg", exact: true })
    .fill("60");
  await page
    .getByRole("textbox", { name: "Wiederholungen", exact: true })
    .fill("8");
  await page
    .getByRole("button", { name: "Gewicht · kg erhöhen", exact: true })
    .click();
  check(
    "Weight stepper increments by 2.5 kg",
    (await page
      .getByRole("textbox", { name: "Gewicht · kg", exact: true })
      .inputValue()) === "62,5",
  );
  await page
    .getByRole("button", { name: "Gewicht · kg verringern", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Wiederholungen", exact: true })
    .fill("0");
  check(
    "Zero repetitions cannot be saved",
    await page
      .getByRole("button", { name: "✓ Satz eintragen", exact: true })
      .isDisabled(),
  );
  await page
    .getByRole("textbox", { name: "Wiederholungen", exact: true })
    .fill("8");
  await click("✓ Satz eintragen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check("Set saved through browser WASM", (await snapshot()).sets.length === 1);
  await click("Satz wiederholen");
  check(
    "Repeat starts with last weight",
    (await page
      .getByRole("textbox", { name: "Gewicht · kg", exact: true })
      .inputValue()) === "60",
  );
  await click("✓ Satz eintragen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check("Repeated set persisted", (await snapshot()).sets.length === 2);
  await page.locator(".set-chip").first().click();
  await page
    .getByRole("textbox", { name: "Gewicht · kg", exact: true })
    .fill("62,5");
  await click("✓ Speichern");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Decimal comma edit persisted",
    (await snapshot()).sets.some((set) => set.weightKg === 62.5),
  );
  await page.locator(".set-chip").first().click();
  await click("Satz löschen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await screenshot("04-toast-undo");
  check("Delete persisted", (await snapshot()).sets.length === 1);
  await click("Rückgängig");
  await page.getByText("Eintrag wiederhergestellt", { exact: true }).waitFor();
  check("Undo restores original set", (await snapshot()).sets.length === 2);
  await click("Weitere Übung");
  await page.getByText("Zuletzt verwendet", { exact: true }).waitFor();
  await click("Eigene Übung anlegen");
  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Prüfübung");
  await click("Rumpf");
  await click("Übung anlegen");
  await page
    .getByRole("textbox", { name: "Gewicht · kg", exact: true })
    .fill("0");
  await click("✓ Satz eintragen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Custom exercise and bodyweight set saved",
    (await snapshot()).customExercises.some(
      (exercise) => exercise.name === "Prüfübung",
    ),
  );
  // Add a representative 12-week history via the actual public WASM API.
  await page.evaluate(async () => {
    const { api } = await import("/src/engine/api.ts");
    const localDay = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const exercises = await api.exercises();
    const bench = exercises.find((exercise) => exercise.id === "bench_press");
    const row = exercises.find((exercise) => exercise.name.includes("Rudern"));
    for (let week = 11; week >= 0; week--)
      for (const offset of [2, 4, 6]) {
        const date = new Date();
        date.setDate(date.getDate() - week * 7 - offset);
        const day = localDay(date);
        await api.addSet(bench.id, 35 + (11 - week) * 2, 8, day);
        await api.addSet(bench.id, 35 + (11 - week) * 2, 8, day);
        if (row) await api.addSet(row.id, 25 + (11 - week), 10, day);
      }
    for (let i = 9; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i * 4);
      await api.setWeight(localDay(date), 78 + i * 0.2);
    }
  });
  await page.reload();
  await page.getByText("Dein heutiges Kapitel").waitFor();
  await screenshot("05-heute-beispieldaten");
  check(
    "PR is marked in daily log",
    (await page.getByText("✦ PR", { exact: true }).count()) > 0,
  );
  await click("Kalender");
  await screenshot("06-kalender");
  check(
    "Future calendar dates are disabled",
    (await page.locator(".calendar-day:disabled").count()) > 0,
  );
  const past = page.locator(".calendar-day:not(:disabled):not(.today)").last();
  await past.click();
  const beforePast = (await snapshot()).sets.length;
  await page
    .getByRole("button", { name: /Weitere Übung|Übung eintragen/, exact: true })
    .click();
  await page.getByRole("textbox", { name: "Übung suchen" }).fill("Bankdrücken");
  await page
    .getByRole("button", { name: /Bankdrücken/ })
    .first()
    .click();
  await click("✓ Satz eintragen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Calendar past-day logging persisted",
    (await snapshot()).sets.length === beforePast + 1,
  );
  check(
    "Calendar selection survives save",
    (await page.locator(".calendar-day[aria-pressed=true]").innerText()) !==
      "5",
  );
  await click("Statistik");
  await page.getByRole("heading", { name: "Überblick", exact: true }).waitFor();
  await screenshot("07-statistik");
  await page.locator(".scroll-content").evaluate((el) => {
    el.scrollTop = 570;
  });
  await screenshot("07b-muskelgruppen-rekorde");
  await page.locator(".scroll-content").evaluate((el) => {
    el.scrollTop = 0;
  });
  await click("12 Wochen");
  await page.getByText("Im Vergleich zu den 12 Wochen davor").waitFor();
  check(
    "12-week period switches",
    (await page
      .getByRole("button", { name: "12 Wochen", exact: true })
      .getAttribute("aria-pressed")) === "true",
  );
  await page.locator(".record-tile").filter({ hasText: "Bankdrücken" }).click();
  await page
    .getByRole("heading", { name: "Alle Sessions", exact: true })
    .waitFor();
  await screenshot("08-uebungsdetail");
  check(
    "Exercise detail lists full history",
    (await page.locator(".page-content .card").count()) >= 30,
  );
  await click("Schließen");
  await click("Gewicht");
  await screenshot("09-gewicht");
  await click("Heutiges Gewicht ändern");
  await page
    .getByRole("textbox", { name: "Körpergewicht · kg", exact: true })
    .fill("77,9");
  await click("✓ Speichern");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Weight input replaces same-day entry",
    (await snapshot()).bodyWeights.length === 10 &&
      (await snapshot()).bodyWeights.some((weight) => weight.kg === 77.9),
  );
  await page
    .getByRole("button", { name: /Gewicht vom .* löschen/ })
    .first()
    .click();
  check("Weight delete persisted", (await snapshot()).bodyWeights.length === 9);
  await click("Rückgängig");
  await page.getByText("Eintrag wiederhergestellt", { exact: true }).waitFor();
  check("Weight undo persisted", (await snapshot()).bodyWeights.length === 10);
  await page.reload();
  await page.getByText("Dein heutiges Kapitel").waitFor();
  check("Storage survives reload", (await snapshot()).sets.length > 100);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await click("Kalender");
    check(
      `No overflow and calendar targets >=44px at ${width}px`,
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".calendar-day")].every((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width >= 44 && rect.height >= 44;
          }),
      ),
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Statistik");
  await page.getByRole("heading", { name: "Überblick", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Nach unten scrollen", exact: true })
    .click();
  await page.waitForFunction(
    () => document.querySelector(".scroll-content").scrollTop > 0,
  );
  check(
    "Custom scrollbar arrow works",
    await page.locator(".scroll-content").evaluate((el) => el.scrollTop > 0),
  );
  const track = await page.locator(".scroll-track").boundingBox();
  await page.touchscreen.tap(
    track.x + track.width / 2,
    track.y + track.height * 0.8,
  );
  check(
    "Custom scrollbar accepts touch",
    await page
      .locator(".scroll-content")
      .evaluate(
        (el) => el.scrollTop > (el.scrollHeight - el.clientHeight) * 0.6,
      ),
  );
  await page.setViewportSize({ width: 844, height: 390 });
  check(
    "Landscape blocked with portrait instruction",
    (await page.locator(".portrait-warning").isVisible()) &&
      !(await page.locator(".app").isVisible()),
  );
  await screenshot("10-portrait-guard");
  check("No uncaught browser errors", errors.length === 0);
  writeFileSync(
    resolve(output, "checks.json"),
    JSON.stringify({ checks: report, errors }, null, 2),
  );
  console.log(
    JSON.stringify({ passed: report.length, checks: report, errors }, null, 2),
  );
} finally {
  await browser.close();
}

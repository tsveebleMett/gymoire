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
await page.addInitScript(() => {
  const NativeAudioContext = window.AudioContext;
  window.audioSpy = { contexts: 0, rustles: 0, resumes: 0, durations: [] };
  window.AudioContext = class extends NativeAudioContext {
    constructor(...args) {
      super(...args);
      window.audioSpy.contexts++;
    }
    resume() {
      window.audioSpy.resumes++;
      return super.resume();
    }
    createBufferSource() {
      const source = super.createBufferSource();
      const start = source.start.bind(source);
      source.start = (...args) => {
        window.audioSpy.rustles++;
        window.audioSpy.durations.push(source.buffer.duration);
        return start(...args);
      };
      return source;
    }
  };
});
await page.clock.setFixedTime(new Date(2026, 11, 5, 12));
// Deterministic product database; the test never reaches the real service.
const productRequests = [];
let productsOnline = true;
await context.route("https://world.openfoodfacts.org/**", (route) => {
  const code = new URL(route.request().url()).pathname.match(/(\d+)\.json$/)?.[1];
  productRequests.push({ code, headers: route.request().headers() });
  if (!productsOnline) return route.abort();
  const reply = (status, json) =>
    route.fulfill({ status, json, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
  if (code === "4008400402222")
    return reply(200, { status: 1, product: {
      product_name_de: "Nuss-Nougat-Creme", brands: "Testmarke",
      product_quantity_unit: "g", serving_quantity: 15,
      nutriments: { "energy-kcal_100g": 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 },
    } });
  if (code === "96385074")
    return reply(200, { status: 1, product: {
      product_name: "Limonade", product_quantity_unit: "ml",
      nutriments: { "energy-kcal_100g": 42 },
    } });
  return reply(404, { status: 0 });
});
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
const report = [];
const check = (name, condition) => {
  assert.ok(condition, name);
  report.push(name);
};
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const soundCount = () => page.evaluate(() => window.audioSpy.durations.length);
const expectSound = async (label, before, seconds) => {
  const durations = await page.evaluate((offset) => window.audioSpy.durations.slice(offset), before);
  check(label, durations.length === 1 && Math.abs(durations[0] - seconds) < 0.001);
};
const screenshot = async (name) => {
  await page.locator("#splash").waitFor({ state: "detached" });
  await page.locator(".skeleton").waitFor({ state: "hidden" });
  if (
    !name.includes("toast") &&
    (await page
      .getByRole("button", { name: "Meldung schließen", exact: true })
      .count())
  )
    await click("Meldung schließen");
  await page.evaluate(() => document.fonts.ready);
  check(
    `Functional copy and no brand (${name})`,
    await page.evaluate(() =>
      !document.querySelector(".brand") &&
      !/GYMOIRE · TRAININGSBUCH|Jeder Satz schreibt Geschichte|Dein heutiges Kapitel|DEINE TRAININGSCHRONIK|FORTSCHRITT WIRD SICHTBAR|IM GLEICHGEWICHT BLEIBEN|Deine Bestleistungen|Eine unbeschriebene Seite|In deinem Buch|Deine Geschichte beginnt hier/.test(document.body.innerText),
    ),
  );
  if (!name.includes("portrait-guard")) {
    check(
      `Recognizable gold screen medallion (${name})`,
      await page.evaluate(() => {
        const header = document.querySelector(".dialog .book-header") ??
          document.querySelector(".app > .book-header");
        const icon = header.querySelector(".medallion svg");
        const style = getComputedStyle(icon);
        return icon.classList.contains("lucide") &&
          icon.getBoundingClientRect().width === 36 &&
          style.color === "rgb(232, 192, 112)";
      }),
    );
  }
  const tooSmall = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) {
      const text = walker.currentNode.data.trim(), el = walker.currentNode.parentElement;
      if (!text || !el.getClientRects().length || el.closest(".scroll-rail, script, style")) continue;
      const svg = el.ownerSVGElement;
      const scale = svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 1;
      const size = parseFloat(getComputedStyle(el).fontSize) * scale;
      if (size < 15) found.push(`${text} (${size.toFixed(1)}px)`);
    }
    return found;
  });
  check(`No text below 15px (${name}) ${tooSmall.join(", ")}`, tooSmall.length === 0);
  await page.screenshot({ path: resolve(output, `${name}.png`) });
};
const setRows = (count) =>
  page.waitForFunction((n) => document.querySelectorAll(".set-row").length === n, count);
const jimmy = (mood) =>
  page.locator(`.jimmy[data-mood="${mood}"]`).waitFor();
const snapshot = () =>
  page.evaluate(async () =>
    (await import("/src/engine/api.ts")).api.snapshot(),
  );
try {
  await page.goto(process.env.APP_URL || "http://localhost:1420");
  await page.locator("#splash .emblem").waitFor();
  await page.locator("#splash").waitFor({ state: "detached" });
  check("Splash screen leaves on its own", true);
  await page.getByText("Heute noch keine Sätze.", { exact: true }).waitFor();
  await jimmy("ready");
  check("AudioContext is lazy", (await page.evaluate(() => window.audioSpy.contexts)) === 0);
  await click("Heute");
  check("Active tab is silent", (await page.evaluate(() => window.audioSpy.contexts)) === 0);
  for (const [tab, icon] of [
    ["Kalender", "calendar-days"],
    ["Ernährung", "utensils"],
    ["Statistik", "trending-up"],
    ["Heute", "dumbbell"],
  ]) {
    const before = await soundCount();
    await click(tab);
    await page.waitForFunction((count) => window.audioSpy.durations.length >= count + 3, before);
    const layers = await page.evaluate((offset) => window.audioSpy.durations.slice(offset), before);
    check(`Tab ${tab} plays crackle, rustle and landing thump`,
      layers.length === 3 && [0.42, 0.3, 0.08].every((duration, i) =>
        Math.abs(layers[i] - duration) < 0.001));
    check(`Tab ${tab} uses its navigation icon`,
      await page.locator(`.app > .book-header .medallion .lucide-${icon}`).count() === 1);
    await click(tab);
    check(`Active tab ${tab} does not replay sound`,
      (await soundCount()) === before + 3);
  }
  check("Tab sound reuses one AudioContext",
    (await page.evaluate(() => window.audioSpy.contexts)) === 1);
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
  await page.getByText("Erster Satz dieser Übung").waitFor();
  check("Choosing an exercise opens its own screen",
    await page.getByRole("dialog").count() === 0 &&
      await page.getByRole("heading", { name: /Bankdrücken/, level: 1 }).count() === 1);
  await click("Historie");
  await page.getByText("Noch keine Sätze für diese Übung.").waitFor();
  await click("Tracking");
  await screenshot("03-satzeingabe");
  await page
    .getByRole("textbox", { name: "Gewicht · kg", exact: true })
    .fill("60");
  await page
    .getByRole("textbox", { name: "Wiederholungen", exact: true })
    .fill("8");
  await page.getByText("Gewicht · kg", { exact: true }).tap();
  check(
    "Tapping the stepper label focuses the input without changing it",
    await page
      .getByRole("textbox", { name: "Gewicht · kg", exact: true })
      .evaluate((el) => el === document.activeElement && el.value === "60"),
  );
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
  const beforeSaveSound = await soundCount();
  await click("✓ Satz eintragen");
  await setRows(1);
  check("Set saved through browser WASM", (await snapshot()).sets.length === 1);
  await expectSound("Set save plays one confirmation", beforeSaveSound, 0.12);
  await click("Schließen");
  await jimmy("proud");
  await page.locator(".exercise-card").click();
  await setRows(1);
  check(
    "Tracking starts with last weight",
    (await page
      .getByRole("textbox", { name: "Gewicht · kg", exact: true })
      .inputValue()) === "60",
  );
  await click("✓ Satz eintragen");
  await setRows(2);
  check("Repeated set persisted", (await snapshot()).sets.length === 2);
  await screenshot("03b-uebung-tracking");
  await page.locator(".set-row").first().click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Gewicht · kg", exact: true })
    .fill("62,5");
  await click("✓ Speichern");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Decimal comma edit persisted",
    (await snapshot()).sets.some((set) => set.weightKg === 62.5),
  );
  await page.locator(".set-row").first().click();
  const beforeDeleteSound = await soundCount();
  await click("Satz löschen");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await screenshot("04-toast-undo");
  check("Delete persisted", (await snapshot()).sets.length === 1);
  await expectSound("Set deletion plays its own effect", beforeDeleteSound, 0.16);
  const beforeUndoSound = await soundCount();
  await click("Rückgängig");
  await page.getByText("Eintrag wiederhergestellt", { exact: true }).waitFor();
  check("Undo restores original set", (await snapshot()).sets.length === 2);
  await expectSound("Undo plays its own effect", beforeUndoSound, 0.19);
  await click("Meldung schließen");
  await click("Schließen");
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
  await setRows(1);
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
  await page.getByRole("heading", { name: "Training", exact: true }).waitFor();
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
  const pastDay = await page.locator(".calendar-day[aria-pressed=true]").getAttribute("aria-label");
  const beforePast = (await snapshot()).sets.length;
  await page
    .getByRole("button", { name: /Weitere Übung|Übung eintragen/, exact: true })
    .click();
  await page.getByRole("textbox", { name: "Übung suchen" }).fill("Bankdrücken");
  await page
    .getByRole("button", { name: /Bankdrücken/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Gewicht · kg", exact: true }).fill("65");
  const beforeRecordSound = await soundCount();
  await page.evaluate(() => { window.savedSounds = window.audioSpy.durations.length; });
  await click("✓ Satz eintragen");
  await page.waitForFunction(() => window.audioSpy.durations.length > window.savedSounds);
  await expectSound("A new record replaces the normal save sound", beforeRecordSound, 0.34);
  check(
    "Calendar past-day logging persisted",
    (await snapshot()).sets.length === beforePast + 1,
  );
  check(
    "Calendar selection survives the exercise screen",
    await (async () => {
      await click("Schließen");
      return (await page.locator(".calendar-day[aria-pressed=true]").getAttribute("aria-label")) === `${pastDay}, Training`;
    })(),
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
  await click("3 Monate");
  await page.getByText(/^05\.09\. – 05\.12\., verglichen/).waitFor();
  check(
    "Training range switches",
    (await page
      .getByRole("button", { name: "3 Monate", exact: true })
      .getAttribute("aria-pressed")) === "true",
  );
  check("Three months are shown as weeks",
    await page.locator(".chart-bar").count() === 14);
  await screenshot("07c-statistik-3-monate");
  await click("1 Jahr");
  await page.getByText(/Durchschnitt pro Monat/).waitFor();
  check("A year is shown as monthly averages",
    await page.locator(".chart-bar").count() === 13);
  await page.locator(".chart rect:last-of-type").last().click();
  await page.getByText(/Dezember 2026 · Ø .* pro Woche/).waitFor();
  await screenshot("07d-statistik-1-jahr");
  await click("Alles");
  await page.waitForFunction(() => !document.querySelector(".totals small"));
  check("Everything has no previous period to compare with", true);
  await page.locator(".record-tile").filter({ hasText: "Bankdrücken" }).click();
  await page.locator(".page-content .card").first().waitFor();
  check("History gives every set its own row",
    await page.locator(".page-content .card").first().locator(".set-row").count() === 2);
  check("Statistics opens the exercise history",
    await page.getByRole("button", { name: "Historie", exact: true }).getAttribute("aria-pressed") === "true");
  await screenshot("08-uebung-historie");
  for (let i = 0; i < 10 && await page.locator(".lazy-sentinel").count(); i++) {
    await page.locator(".scroll-content").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(60);
  }
  check(
    "Exercise history lists every session",
    (await page.locator(".page-content .card").count()) >= 36,
  );
  await click("Graph");
  await page.locator(".chart-line").waitFor();
  await screenshot("08b-uebung-graph");
  const allPoints = await page.locator(".chart-dot").count();
  await click("1 Monat");
  await page.waitForFunction((n) => document.querySelectorAll(".chart-dot").length < n, allPoints);
  await screenshot("08c-uebung-graph-monat");
  const fullSize = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  for (const area of ["Graph", "Historie", "Tracking"]) {
    await click(area);
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll(".scroll-content, .scroll-content button, .set-value, .totals > div")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => `${el.className || el.textContent} ${el.scrollWidth}/${el.clientWidth}`));
    check(`Exercise ${area} fits at 320px ${overflowing.join(", ")}`, overflowing.length === 0);
    await screenshot(`08d-schmal-${area.toLowerCase()}`);
  }
  await page.setViewportSize(fullSize);
  await click("Graph");
  check("Exercise graph keeps its range between areas",
    await page.getByRole("button", { name: "1 Monat", exact: true }).getAttribute("aria-pressed") === "true");
  await click("Eigener Zeitraum");
  await page.getByLabel("Von").fill("2001-01-01");
  await page.getByLabel("Bis").fill("2001-02-01");
  await page.getByText("Keine Trainings in diesem Zeitraum.").waitFor();
  check("Empty exercise range is explained", await page.locator(".chart-line").count() === 0);
  await click("Schließen");
  const beforeDetail = await soundCount();
  await page.locator(".record-tile").filter({ hasText: "Bankdrücken" }).click();
  await page.locator(".page-content .card").first().waitFor();
  await click("Statistik");
  check("Returning from detail to the active tab is silent",
    (await soundCount()) === beforeDetail);
  await click("Statistik");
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
  // Nutrition: barcode lookup, portions, goals, corrections and offline use.
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const dialogClosed = () => page.getByRole("dialog").waitFor({ state: "hidden" });
  const lookup = async (code) => {
    await field("Barcode-Nummer").fill(code);
    await click("Suchen");
  };
  const nutrition = () => page.evaluate(async () =>
    (await import("/src/engine/api.ts")).api.nutritionDay("2026-12-05"));
  await click("Ernährung");
  await page.getByRole("heading", { name: "Frühstück", exact: true }).waitFor();
  await screenshot("11-ernaehrung-leer");
  await click("Frühstück: Lebensmittel hinzufügen");
  check("Browser offers manual barcode entry instead of the camera",
    (await page.getByRole("button", { name: "Barcode scannen" }).count()) === 0);
  const beforeInvalidBarcode = await soundCount();
  await lookup("4008400402223");
  await page.getByText(/kein gültiger Produkt-Barcode/).waitFor();
  check("Wrong check digit is rejected without a request", productRequests.length === 0);
  await expectSound("Invalid barcode plays an error effect", beforeInvalidBarcode, 0.22);
  const beforeValidBarcode = await soundCount();
  await lookup("4008400402222");
  await page.getByRole("heading", { name: "Nuss-Nougat-Creme" }).waitFor();
  await expectSound("Valid barcode plays a detection effect", beforeValidBarcode, 0.09);
  check("Product request identifies the app",
    /^Gymoire\//.test(productRequests.at(-1).headers["x-user-agent"]));
  check("Amount starts with one serving", (await field("Menge · g").inputValue()) === "15");
  check("Portion shows calories", /81\s*kcal/.test(await page.locator(".portion").innerText()));
  await screenshot("12-menge");
  await field("Menge · g").fill("0");
  check("Zero amount cannot be saved", await page.getByRole("button", { name: "✓ Eintragen" }).isDisabled());
  await field("Menge · g").fill("50");
  await click("✓ Eintragen");
  await dialogClosed();
  check("Food entry persisted with its amount",
    Math.abs((await nutrition()).meals[0].totals.kcal - 269.5) < 1e-6);
  await click("Tagesziele festlegen");
  await field("Kalorien · kcal").fill("2200");
  await field("Eiweiß · g").fill("150");
  await screenshot("13-tagesziele");
  await click("✓ Speichern");
  await dialogClosed();
  await page.getByText("/ 2.200 kcal").waitFor();
  // Incomplete database record: missing values must be supplied by the user.
  await click("Snacks: Lebensmittel hinzufügen");
  await lookup("96385074");
  await page.getByText(/fehlen Angaben/).waitFor();
  check("Missing nutrients stay empty instead of zero",
    (await field("Kalorien · kcal").inputValue()) === "42" &&
      (await field("Fett · g").inputValue()) === "" &&
      (await page.getByRole("button", { name: "✓ Speichern und weiter" }).isDisabled()));
  await field("Eiweiß · g").fill("0");
  await field("Kohlenhydrate · g").fill("10,6");
  await field("Fett · g").fill("0");
  await screenshot("14-naehrwerte");
  await click("✓ Speichern und weiter");
  await field("Menge · ml").fill("330");
  await click("✓ Eintragen");
  await dialogClosed();
  // Unknown product, then the same barcode without a network connection.
  await click("Mittagessen: Lebensmittel hinzufügen");
  await lookup("4000000000006");
  await page.getByText(/noch nicht in der Datenbank/).waitFor();
  await field("Name").fill("Eintopf");
  await field("Kalorien · kcal").fill("80");
  await field("Eiweiß · g").fill("5");
  await field("Kohlenhydrate · g").fill("9");
  await field("Fett · g").fill("2,5");
  await click("✓ Speichern und weiter");
  await click("✓ Eintragen");
  await dialogClosed();
  productsOnline = false;
  await click("Abendessen: Lebensmittel hinzufügen");
  await lookup("4000000000006");
  await page.getByRole("heading", { name: "Eintopf" }).waitFor();
  check("Known barcode works offline", true);
  await click("Schließen");
  await click("Abendessen: Lebensmittel hinzufügen");
  await lookup("5000112546415");
  await page.getByText(/konnte nicht abgerufen werden/).waitFor();
  check("Offline lookup offers manual entry",
    await page.getByRole("button", { name: "Werte selbst eintragen" }).isVisible());
  await click("Schließen");
  await screenshot("15-ernaehrung");
  const entry = page.locator(".food-tile").filter({ hasText: "Nuss-Nougat-Creme" });
  await entry.click();
  await click("Abendessen");
  await click("✓ Speichern");
  await dialogClosed();
  check("Entry moves to another meal",
    (await nutrition()).meals[2].entries.length === 1);
  await entry.click();
  await click("Eintrag löschen");
  await dialogClosed();
  check("Food entry delete persisted", (await nutrition()).meals[2].entries.length === 0);
  await click("Rückgängig");
  await page.getByText("Eintrag wiederhergestellt", { exact: true }).waitFor();
  check("Food entry undo persisted", (await nutrition()).meals[2].entries.length === 1);
  await click("Vorheriger Tag");
  await page.getByRole("heading", { name: /4\. Dezember/ }).waitFor();
  check("Other days have their own food log",
    (await page.locator(".food-tile").count()) === 0);
  await click("Abendessen: Lebensmittel hinzufügen");
  await page.locator(".food-tile").first().waitFor();
  await screenshot("16-lebensmittelsuche");
  await click("Schließen");
  await page.reload();
  await page.getByRole("heading", { name: "Training", exact: true }).waitFor();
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
    check(
      `Navigation labels fit at ${width}px`,
      await page.evaluate(() =>
        [...document.querySelectorAll(".bottom-bar .quest-button")].every(
          (el) => el.scrollWidth <= el.clientWidth,
        ),
      ),
    );
    await click("Ernährung");
    await page.getByRole("heading", { name: "Frühstück", exact: true }).waitFor();
    check(
      `Nutrition does not overflow at ${width}px`,
      await page.evaluate(() => {
        const el = document.querySelector(".scroll-content");
        return document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth;
      }),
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
  await page.evaluate(async () => {
    const { api } = await import("/src/engine/api.ts");
    for (let offset = 1; offset <= 3; offset++) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      await api.addSet("bench_press", 40, 8, day);
    }
  });
  await page.reload();
  await page.getByText(/Trainingstage in Folge – Ruhetag empfohlen/).waitFor();
  check("Consecutive training days show a factual rest recommendation",
    await page.getByText(/Trainingstage in Folge – Ruhetag empfohlen/).count() === 1);
  await screenshot("09b-ruhehinweis");
  const csv = (name, text) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
  const stored = () => page.evaluate(async () =>
    (await import("/src/engine/api.ts")).api.snapshot());
  const beforeImport = await stored();
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await page.getByRole("heading", { name: "Einstellungen", exact: true }).waitFor();
  await page.waitForTimeout(150);
  await screenshot("09c-einstellungen");
  await page.getByText("Seitenrascheln beim Blättern").click();
  const rustles = await page.evaluate(() => window.audioSpy.rustles);
  await page.getByRole("button", { name: "Kalender", exact: true }).click();
  check("Page sound can be switched off and tabs leave the settings",
    await page.evaluate(() => window.audioSpy.rustles) === rustles &&
      await page.getByRole("heading", { name: "Kalender", exact: true }).count() === 1);
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  await page.getByText("Seitenrascheln beim Blättern").click();
  await page.getByText("Töne für Aktionen und Meldungen").click();
  check("Action feedback can be muted independently of page turns",
    await page.getByRole("checkbox", { name: "Seitenrascheln beim Blättern" }).isChecked() &&
    !(await page.getByRole("checkbox", { name: "Töne für Aktionen und Meldungen" }).isChecked()));
  await page.getByRole("button", { name: "Aus FitNotes importieren" }).click();
  const importInput = page.getByLabel("FitNotes-Dateien");
  await importInput.setInputFiles([csv("other.csv", "Name,Wert\na,b")]);
  await page.getByText(/kein lesbarer FitNotes-Export/).waitFor();
  await importInput.setInputFiles([
    csv("FitNotes_Export.csv",
      "Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time\n" +
      "2015-01-01,Barbell Squat,Legs,60.0,kgs,8,,,\n2026-12-01,Hacksquat,Legs,80.0,kgs,5,,,\n" +
      "2026-12-01,Stationary Bike,Cardio,,,,10,km,0:20:00"),
    csv("FitNotes_BodyTracker_Export.csv",
      "Date,Time,Measurement,Value,Unit\n2015-01-02,08:00:00,Bodyweight,75.0,kgs"),
  ]);
  await page.getByText("2 Sätze, 1 Gewichtseintrag", { exact: true }).waitFor();
  check("Import preview changes nothing",
    JSON.stringify(await stored()) === JSON.stringify(beforeImport));
  await screenshot("09d-fitnotes-vorschau");
  const beforeMutedImport = await soundCount();
  await page.getByRole("button", { name: "Daten ersetzen" }).click();
  await page.getByText("FitNotes-Daten importiert").waitFor();
  check("Turning off feedback keeps successful writes silent", await soundCount() === beforeMutedImport);
  const imported = await stored();
  check("Import replaces training and weights but keeps nutrition",
    imported.sets.length === 2 && imported.bodyWeights.length === 1 &&
      imported.customExercises.length === 1 &&
      JSON.stringify(imported.foodEntries) === JSON.stringify(beforeImport.foodEntries));
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await page.getByText("Eintrag wiederhergestellt").waitFor();
  check("Import can be undone",
    JSON.stringify(await stored()) === JSON.stringify(beforeImport));
  await page.getByRole("button", { name: "Statistik", exact: true }).click();
  await page.getByRole("button", { name: "Gewicht", exact: true }).click();
  await page.locator(".chart-trend").waitFor();
  const allRows = await page.locator(".weight-row").count();
  await page.getByRole("button", { name: "Eigener Zeitraum", exact: true }).click();
  await page.getByLabel("Von").fill(beforeImport.bodyWeights.map((w) => w.day.slice(0, 10)).sort().at(-2));
  check("Weight range filters chart and history",
    allRows > 2 && await page.locator(".weight-row").count() === 2 &&
      await page.locator(".chart-trend").count() === 1);
  await screenshot("09e-gewicht-zeitraum");
  await page.getByLabel("Bis").fill("2001-01-01");
  await page.getByText("Keine Einträge in diesem Zeitraum.").waitFor();
  check("Empty weight range is explained", await page.locator(".chart-line").count() === 0);
  await page.evaluate(async () => {
    const { api } = await import("/src/engine/api.ts");
    const snapshot = await api.snapshot();
    snapshot.bodyWeights = Array.from({ length: 200 }, (_, i) => ({
      day: `${new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)}T00:00:00`,
      kg: 80 + (i % 5),
    }));
    await api.restoreSnapshot(snapshot);
  });
  await page.reload();
  await page.getByRole("button", { name: "Statistik", exact: true }).click();
  await page.getByRole("button", { name: "Gewicht", exact: true }).click();
  const rows = page.locator(".weight-row");
  await rows.first().waitFor();
  await page.waitForTimeout(300);
  const initialRows = await rows.count();
  for (let i = 0; i < 40 && (await rows.count()) < 200; i++) {
    await page.locator(".scroll-content").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(60);
  }
  check("Weight history loads further entries while scrolling",
    initialRows < 100 && await rows.count() === 200 &&
      await page.locator(".lazy-sentinel").count() === 0);
  await page.evaluate(async (snapshot) => {
    await (await import("/src/engine/api.ts")).api.restoreSnapshot(snapshot);
  }, beforeImport);
  const silentPage = await context.newPage();
  const silentErrors = [];
  silentPage.on("pageerror", (error) => silentErrors.push(String(error)));
  await silentPage.addInitScript(() => {
    window.AudioContext = class {
      constructor() { throw new Error("Audio unavailable in test"); }
    };
  });
  await silentPage.goto(process.env.APP_URL || "http://localhost:1420");
  await silentPage.getByRole("heading", { name: "Training", exact: true }).waitFor();
  await silentPage.getByRole("button", { name: "Kalender", exact: true }).click();
  await silentPage.getByRole("heading", { name: "Kalender", exact: true }).waitFor();
  check("Audio initialization failure does not block navigation or raise errors",
    silentErrors.length === 0);
  await silentPage.close();
  await page.evaluate(() => {
    localStorage.setItem("gymoire.pageSound", "off");
    localStorage.removeItem("gymoire.feedbackSound");
  });
  await page.reload();
  await page.locator("#splash").waitFor({ state: "detached" });
  await click("Einstellungen");
  check("Existing muted installations start with both groups off",
    !(await page.getByRole("checkbox", { name: "Seitenrascheln beim Blättern" }).isChecked()) &&
    !(await page.getByRole("checkbox", { name: "Töne für Aktionen und Meldungen" }).isChecked()));
  await click("Schließen");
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

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Target,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  api,
  type Food,
  type FoodEntry,
  type KnownFood,
  type Meal,
  type Nutrients,
  type NutritionGoals,
} from "./engine/api";
import {
  canScan,
  cancelScan,
  fetchProduct,
  openAppSettings,
  requestCamera,
  scanBarcode,
} from "./engine/barcode";
import { Button, Card, Input, Spinner, Stepper } from "./components/ui";
import { dateOf, localDay, longDay, number, numeric } from "./format";
import { playFeedback, warmFeedback, type FeedbackCue } from "./sound/pageTurn";
import { ResourceError, useResource } from "./useResource";

const meals: Record<Meal, string> = {
  breakfast: "Frühstück",
  lunch: "Mittagessen",
  dinner: "Abendessen",
  snack: "Snacks",
};
const mealKeys = Object.keys(meals) as Meal[];
const macros = [
  ["protein", "Eiweiß"],
  ["carbs", "Kohlenhydrate"],
  ["fat", "Fett"],
] as const;
const nutrientFields: (readonly [keyof Nutrients, string])[] = [
  ["kcal", "Kalorien · kcal"],
  ...macros.map(([key, label]) => [key, `${label} · g`] as const),
];
const allFields: string[] = nutrientFields.map(([key]) => key);
const kcalText = (value: number) =>
  `${Math.round(value).toLocaleString("de-DE")} kcal`;
const input = (value?: number | null) =>
  value == null ? "" : String(Math.round(value * 100) / 100).replace(".", ",");
const isOwn = (food: Food) => food.id.startsWith("food-");

type Slot = { day: string; meal: Meal };
export type NutritionModal =
  | ({ type: "food" } & Slot)
  | ({
      type: "amount";
      food: Food;
      lastAmount?: number | null;
      entry?: FoodEntry;
    } & Slot)
  | ({
      type: "foodForm";
      food: Food;
      missing: string[];
      notice?: string;
      entry?: FoodEntry;
    } & Slot)
  | { type: "goals" };

export const isNutritionModal = (modal: {
  type: string;
}): modal is NutritionModal =>
  ["food", "amount", "foodForm", "goals"].includes(modal.type);

export function nutritionHeader(modal: NutritionModal) {
  switch (modal.type) {
    case "food":
      return { icon: Search, title: meals[modal.meal] };
    case "amount":
      return modal.entry
        ? { icon: Pencil, title: "Eintrag bearbeiten" }
        : { icon: Utensils, title: "Menge angeben" };
    case "foodForm":
      return {
        icon: Pencil,
        title: modal.food.id ? "Nährwerte anpassen" : "Eigenes Lebensmittel",
      };
    case "goals":
      return { icon: Target, title: "Tagesziele" };
  }
}

/** Where the back button leads from a dialog; null closes it. */
export const nutritionBack = (modal: NutritionModal): NutritionModal | null =>
  modal.type === "goals" || modal.type === "food" || modal.entry
    ? null
    : { type: "food", day: modal.day, meal: modal.meal };

function Bar({ value, goal }: { value: number; goal: number }) {
  return (
    <div className="goal-bar" aria-hidden="true">
      <i style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} />
    </div>
  );
}

export function Nutrition({
  today,
  revision,
  onOpen,
}: {
  today: string;
  revision: number;
  onOpen: (modal: NutritionModal) => void;
}) {
  const [day, setDay] = useState(today);
  const state = useResource(() => api.nutritionDay(day), [day, revision]);
  const shift = (delta: number) => {
    const date = dateOf(day);
    date.setDate(date.getDate() + delta);
    setDay(localDay(date));
  };
  const content = () => {
    if (!state.data) return <ResourceError error={state.error} />;
    const { totals, goals, meals: groups } = state.data;
    const left = goals.kcal ? Math.round(goals.kcal - totals.kcal) : 0;
    return (
      <>
        <Card>
          <div className="section-label">KALORIEN</div>
          <div className="weight-hero">
            {Math.round(totals.kcal).toLocaleString("de-DE")}{" "}
            <span>{goals.kcal ? `/ ${kcalText(goals.kcal)}` : "kcal"}</span>
          </div>
          {goals.kcal && (
            <>
              <Bar value={totals.kcal} goal={goals.kcal} />
              <p className="small muted">
                {left >= 0
                  ? `Noch ${kcalText(left)}`
                  : `${kcalText(-left)} über dem Tagesziel`}
              </p>
            </>
          )}
          <div className="ink-rule" />
          {macros.map(([key, label]) => {
            const goal = goals[key];
            return (
              <div className="macro-row" key={key}>
                <span>{label}</span>
                <strong>
                  {number(totals[key])}
                  {goal ? ` / ${number(goal)}` : ""} g
                </strong>
                {goal && <Bar value={totals[key]} goal={goal} />}
              </div>
            );
          })}
          <Button
            className="wide secondary"
            onClick={() => onOpen({ type: "goals" })}
          >
            <Target size={16} />{" "}
            {Object.values(goals).some(Boolean)
              ? "Tagesziele ändern"
              : "Tagesziele festlegen"}
          </Button>
        </Card>
        {groups.map(({ meal, entries, totals: sum }) => (
          <Card key={meal}>
            <div className="section-heading meal-heading">
              <h2>{meals[meal]}</h2>
              <span className="muted small">{kcalText(sum.kcal)}</span>
            </div>
            {entries.map(({ entry, nutrients }) => (
              <button
                key={entry.id}
                className="food-tile"
                onClick={() =>
                  onOpen({ type: "amount", day, meal, food: entry.food, entry })
                }
              >
                <span>
                  <strong>{entry.food.name}</strong>
                  <small>
                    {number(entry.amount)} {entry.food.unit}
                    {entry.food.brand ? ` · ${entry.food.brand}` : ""}
                  </small>
                </span>
                <b>{kcalText(nutrients.kcal)}</b>
              </button>
            ))}
            <Button
              className="wide secondary"
              aria-label={`${meals[meal]}: Lebensmittel hinzufügen`}
              onClick={() => onOpen({ type: "food", day, meal })}
            >
              <Plus size={16} /> Hinzufügen
            </Button>
          </Card>
        ))}
        <p className="muted small center">
          Produktdaten: Open Food Facts (openfoodfacts.org), Lizenz ODbL
        </p>
      </>
    );
  };
  return (
    <>
      <div className="month-heading">
        <Button
          className="secondary"
          aria-label="Vorheriger Tag"
          onClick={() => shift(-1)}
        >
          <ChevronLeft />
        </Button>
        <h2 className="day-heading">
          {day === today ? "Heute" : longDay(day)}
        </h2>
        <Button
          className="secondary"
          aria-label="Nächster Tag"
          disabled={day >= today}
          onClick={() => shift(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      {content()}
    </>
  );
}

export function NutritionDialog({
  modal,
  setModal,
  mutate,
  busy,
  goals,
  revision,
}: {
  modal: NutritionModal;
  setModal: (modal: NutritionModal | null) => void;
  mutate: (
    action: () => Promise<unknown>,
    text?: string,
    undo?: () => Promise<unknown>,
    cue?: FeedbackCue,
  ) => Promise<void>;
  busy: boolean;
  goals: NutritionGoals;
  revision: number;
}) {
  if (modal.type === "goals")
    return (
      <GoalsForm
        goals={goals}
        busy={busy}
        onSave={async (next) => {
          await mutate(
            () => api.setNutritionGoals(next),
            "Tagesziele gespeichert",
          );
          setModal(null);
        }}
      />
    );
  const { day, meal } = modal;
  if (modal.type === "food")
    return (
      <FoodPicker
        revision={revision}
        onKnown={({ food, lastAmount }) =>
          setModal({ type: "amount", day, meal, food, lastAmount })
        }
        onForm={(food, missing, notice) =>
          setModal({ type: "foodForm", day, meal, food, missing, notice })
        }
      />
    );
  const { food, entry } = modal;
  if (modal.type === "foodForm")
    return (
      <FoodForm
        food={food}
        missing={modal.missing}
        notice={modal.notice}
        busy={busy}
        onSave={async (draft) => {
          let saved: Food | undefined;
          await mutate(async () => {
            saved = await api.saveFood(draft);
          });
          if (saved)
            setModal({ type: "amount", day, meal, food: saved, entry });
        }}
        onDelete={
          isOwn(food)
            ? async () => {
                await mutate(
                  () => api.deleteFood(food.id),
                  "Lebensmittel gelöscht",
                  () => api.saveFood(food),
                  "delete",
                );
                setModal(null);
              }
            : undefined
        }
      />
    );
  return (
    <AmountForm
      food={food}
      day={day}
      meal={meal}
      amount={entry?.amount ?? modal.lastAmount ?? food.serving ?? 100}
      existing={!!entry}
      busy={busy}
      onCorrect={() =>
        setModal({ type: "foodForm", day, meal, food, missing: [], entry })
      }
      onSave={async (amount, nextMeal) => {
        await mutate(
          () =>
            entry
              ? api.updateFoodEntry({ ...entry, food, amount, meal: nextMeal })
              : api.addFoodEntry(food, amount, nextMeal, day),
          entry ? "Eintrag gespeichert" : "Lebensmittel eingetragen",
        );
        setModal(null);
      }}
      onDelete={
        entry
          ? async () => {
              await mutate(
                () => api.deleteFoodEntry(entry.id),
                "Eintrag gelöscht",
                () => api.restoreFoodEntry(entry),
                "delete",
              );
              setModal(null);
            }
          : undefined
      }
    />
  );
}

const emptyFood = (name = "", barcode: string | null = null): Food => ({
  id: "",
  name,
  brand: null,
  barcode,
  unit: "g",
  serving: null,
  per100: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  source: "custom",
});

function FoodPicker({
  revision,
  onKnown,
  onForm,
}: {
  revision: number;
  onKnown: (food: KnownFood) => void;
  onForm: (food: Food, missing: string[], notice?: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [code, setCode] = useState(""),
    [loading, setLoading] = useState(false),
    [camera, setCamera] = useState(false),
    [denied, setDenied] = useState(false),
    [problem, setProblem] = useState<{ text: string; barcode?: string }>();
  const state = useResource(() => api.searchFoods(query), [query, revision]);
  // Closing the dialog must end the camera and discard late answers.
  const lifetime = useRef<AbortController>();
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => {
      controller.abort();
      cancelScan();
    };
  }, []);

  const lookup = async (raw: string, fromCamera = false) => {
    const signal = lifetime.current!.signal;
    let barcode: string | null = null;
    setProblem(undefined);
    setLoading(true);
    try {
      barcode = await api.normalizeBarcode(raw);
      if (signal.aborted) return;
      if (!barcode) {
        void playFeedback("error");
        setProblem({
          text: "Das ist kein gültiger Produkt-Barcode. Bitte prüfe die Nummer oder scanne erneut.",
        });
        return;
      }
      if (fromCamera) void playFeedback("scan");
      const known = await api.findFood(barcode);
      if (signal.aborted) return;
      if (known) {
        if (!fromCamera) void playFeedback("scan");
        return onKnown(known);
      }
      const product = await fetchProduct(barcode, signal);
      if (signal.aborted) return;
      if (!fromCamera) void playFeedback("scan");
      if (!product)
        onForm(
          emptyFood("", barcode),
          allFields,
          "Dieses Produkt ist noch nicht in der Datenbank. Trage die Werte von der Packung ein.",
        );
      else if (product.missing.length)
        onForm(
          product.food,
          product.missing,
          "In der Datenbank fehlen Angaben. Ergänze die leeren Felder von der Packung.",
        );
      else onKnown({ food: product.food, lastAmount: null });
    } catch {
      if (!signal.aborted) {
        void playFeedback("error");
        setProblem({
          text: "Das Produkt konnte nicht abgerufen werden. Prüfe die Internetverbindung oder trage die Werte selbst ein.",
          barcode: barcode ?? undefined,
        });
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };
  const startScan = async () => {
    warmFeedback();
    const signal = lifetime.current!.signal;
    setProblem(undefined);
    setDenied(false);
    try {
      const granted = await requestCamera();
      if (signal.aborted) return;
      if (!granted) {
        void playFeedback("error");
        setDenied(true);
        return;
      }
      setCamera(true);
      const result = await scanBarcode();
      if (signal.aborted) return;
      setCamera(false);
      if (result !== null) await lookup(result, true);
    } catch {
      if (signal.aborted) return;
      void playFeedback("error");
      setCamera(false);
      setProblem({
        text: "Die Kamera konnte nicht gestartet werden. Du kannst die Nummer unter dem Barcode eintippen.",
      });
    }
  };
  return (
    <>
      {canScan && (
        <Button
          className="wide"
          disabled={loading || camera}
          onClick={() => void startScan()}
        >
          <ScanBarcode size={20} /> Barcode scannen
        </Button>
      )}
      {camera &&
        createPortal(
          <div className="scanner" role="dialog" aria-label="Barcode scannen">
            <p>Halte den Barcode in den Rahmen</p>
            <div className="scanner-frame" />
            <Button onClick={() => cancelScan()}>Abbrechen</Button>
          </div>,
          document.body,
        )}
      {denied && (
        <div role="alert">
          <p className="error">
            Ohne Kamerazugriff kann Gymoire keine Barcodes scannen.
          </p>
          <Button
            className="wide secondary"
            onClick={() => void openAppSettings().catch(() => {})}
          >
            App-Einstellungen öffnen
          </Button>
        </div>
      )}
      <form
        className="barcode-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim() && !loading) {
            warmFeedback();
            void lookup(code);
          }
        }}
      >
        <Input
          aria-label="Barcode-Nummer"
          placeholder="Barcode-Nummer"
          inputMode="numeric"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <Button className="secondary" disabled={!code.trim() || loading}>
          {loading ? <Spinner /> : "Suchen"}
        </Button>
      </form>
      {problem && (
        <div role="alert">
          <p className="error">{problem.text}</p>
          {problem.barcode && (
            <Button
              className="wide secondary"
              onClick={() => onForm(emptyFood("", problem.barcode), allFields)}
            >
              Werte selbst eintragen
            </Button>
          )}
        </div>
      )}
      <div className="ink-rule" />
      <div className="search-field">
        <Search size={19} />
        <Input
          aria-label="Lebensmittel suchen"
          placeholder="Bekannte Lebensmittel …"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="picker-results">
        {!state.data ? (
          <ResourceError error={state.error} />
        ) : state.data.length ? (
          state.data.slice(0, 50).map((known) => (
            <button
              key={known.food.id}
              className="food-tile"
              onClick={() => onKnown(known)}
            >
              <span>
                <strong>{known.food.name}</strong>
                <small>
                  {kcalText(known.food.per100.kcal)} je 100 {known.food.unit}
                  {known.food.brand ? ` · ${known.food.brand}` : ""}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))
        ) : (
          <p className="empty-state">
            {query.trim()
              ? "Kein passendes Lebensmittel gefunden."
              : "Noch keine Lebensmittel verwendet."}
          </p>
        )}
      </div>
      <Button
        className="wide secondary"
        onClick={() => onForm(emptyFood(query.trim()), allFields)}
      >
        <Plus size={16} /> Eigenes Lebensmittel anlegen
      </Button>
    </>
  );
}

function AmountForm({
  food,
  day,
  meal: initialMeal,
  amount: initialAmount,
  existing,
  busy,
  onSave,
  onDelete,
  onCorrect,
}: {
  food: Food;
  day: string;
  meal: Meal;
  amount: number;
  existing: boolean;
  busy: boolean;
  onSave: (amount: number, meal: Meal) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCorrect: () => void;
}) {
  const [text, setText] = useState(input(initialAmount)),
    [meal, setMeal] = useState(initialMeal);
  const amount = numeric(text),
    valid = text.trim() !== "" && amount > 0 && amount <= 10000;
  const portion = (key: keyof Nutrients) =>
    valid ? (food.per100[key] * amount) / 100 : 0;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) void onSave(amount, meal).catch(() => {});
      }}
    >
      <h2>{food.name}</h2>
      <p className="muted">
        {food.brand ? `${food.brand} · ` : ""}
        {longDay(day)}
      </p>
      <Stepper
        label={`Menge · ${food.unit}`}
        value={text}
        step={10}
        onChange={setText}
      />
      <div className="quick-amounts">
        {food.serving && food.serving !== 100 && (
          <Button
            type="button"
            className="secondary"
            onClick={() => setText(input(food.serving))}
          >
            1 Portion · {number(food.serving)} {food.unit}
          </Button>
        )}
        <Button
          type="button"
          className="secondary"
          onClick={() => setText("100")}
        >
          100 {food.unit}
        </Button>
      </div>
      <div className="totals portion" aria-live="polite">
        <div>
          <strong>{Math.round(portion("kcal")).toLocaleString("de-DE")}</strong>
          <span>kcal</span>
        </div>
        {macros.map(([key, label]) => (
          <div key={key}>
            <strong>{number(portion(key))} g</strong>
            <span>{key === "carbs" ? "Kohlenh." : label}</span>
          </div>
        ))}
      </div>
      <p className="form-label">Mahlzeit</p>
      <div className="meal-grid">
        {mealKeys.map((key) => (
          <Button
            key={key}
            type="button"
            className="secondary"
            aria-pressed={key === meal}
            onClick={() => setMeal(key)}
          >
            {meals[key]}
          </Button>
        ))}
      </div>
      <div className="form-actions">
        <Button className="wide" disabled={!valid || busy}>
          {busy ? <Spinner /> : "✓"} {existing ? "Speichern" : "Eintragen"}
        </Button>
        <Button
          type="button"
          className="wide secondary"
          disabled={busy}
          onClick={onCorrect}
        >
          <Pencil size={16} /> Nährwerte anpassen
        </Button>
        {onDelete && (
          <Button
            type="button"
            className="wide secondary"
            disabled={busy}
            onClick={() => void onDelete().catch(() => {})}
          >
            <Trash2 size={17} /> Eintrag löschen
          </Button>
        )}
      </div>
      {food.source === "openfoodfacts" && (
        <p className="muted small center">
          Daten: Open Food Facts{isOwn(food) ? ", von dir angepasst" : ""}
        </p>
      )}
    </form>
  );
}

type NutrientTexts = Record<keyof Nutrients, string>;
function NutrientInputs({
  values,
  onChange,
  required,
}: {
  values: NutrientTexts;
  onChange: (values: NutrientTexts) => void;
  required?: boolean;
}) {
  return (
    <div className="nutrient-grid">
      {nutrientFields.map(([key, label]) => (
        <label key={key}>
          {label}
          <Input
            inputMode="decimal"
            value={values[key]}
            onChange={(event) =>
              onChange({ ...values, [key]: event.target.value })
            }
            required={required}
          />
        </label>
      ))}
    </div>
  );
}

function FoodForm({
  food,
  missing,
  notice,
  busy,
  onSave,
  onDelete,
}: {
  food: Food;
  missing: string[];
  notice?: string;
  busy: boolean;
  onSave: (food: Food) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const start = (key: keyof Nutrients) =>
    missing.includes(key) ? "" : input(food.per100[key]);
  const [name, setName] = useState(food.name),
    [brand, setBrand] = useState(food.brand ?? ""),
    [unit, setUnit] = useState(food.unit),
    [serving, setServing] = useState(input(food.serving)),
    [values, setValues] = useState<NutrientTexts>({
      kcal: start("kcal"),
      protein: start("protein"),
      carbs: start("carbs"),
      fat: start("fat"),
    });
  const within = (text: string, max: number) =>
    text.trim() !== "" && numeric(text) >= 0 && numeric(text) <= max;
  const valid =
    name.trim() !== "" &&
    within(values.kcal, 1000) &&
    macros.every(([key]) => within(values[key], 100)) &&
    (serving.trim() === "" ||
      (numeric(serving) > 0 && numeric(serving) <= 10000));
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        void onSave({
          ...food,
          name: name.trim(),
          brand: brand.trim() || null,
          unit,
          serving: serving.trim() ? numeric(serving) : null,
          per100: {
            kcal: numeric(values.kcal),
            protein: numeric(values.protein),
            carbs: numeric(values.carbs),
            fat: numeric(values.fat),
          },
        }).catch(() => {});
      }}
    >
      {notice && <p role="status">{notice}</p>}
      <label>
        Name
        <Input
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <label className="form-label food-label">
        Marke (optional)
        <Input
          maxLength={120}
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
        />
      </label>
      {food.barcode && <p className="muted small">Barcode {food.barcode}</p>}
      <p className="form-label">Nährwerte je</p>
      <div className="meal-grid">
        {(["g", "ml"] as const).map((key) => (
          <Button
            key={key}
            type="button"
            className="secondary"
            aria-pressed={unit === key}
            onClick={() => setUnit(key)}
          >
            100 {key}
          </Button>
        ))}
      </div>
      <NutrientInputs values={values} onChange={setValues} required />
      <label className="form-label food-label">
        Portion · {unit} (optional)
        <Input
          inputMode="decimal"
          value={serving}
          onChange={(event) => setServing(event.target.value)}
        />
      </label>
      <div className="form-actions">
        <Button className="wide" disabled={!valid || busy}>
          {busy ? <Spinner /> : "✓"} Speichern und weiter
        </Button>
        {onDelete && (
          <Button
            type="button"
            className="wide secondary"
            disabled={busy}
            onClick={() => void onDelete().catch(() => {})}
          >
            <Trash2 size={17} /> Lebensmittel löschen
          </Button>
        )}
      </div>
    </form>
  );
}

function GoalsForm({
  goals,
  busy,
  onSave,
}: {
  goals: NutritionGoals;
  busy: boolean;
  onSave: (goals: NutritionGoals) => Promise<void>;
}) {
  const [values, setValues] = useState<NutrientTexts>({
    kcal: input(goals.kcal),
    protein: input(goals.protein),
    carbs: input(goals.carbs),
    fat: input(goals.fat),
  });
  const goal = (key: keyof Nutrients) =>
    values[key].trim() ? numeric(values[key]) : null;
  const valid = nutrientFields.every(([key]) => {
    const value = goal(key);
    return value === null || (value > 0 && value <= 20000);
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid)
          void onSave({
            kcal: goal("kcal"),
            protein: goal("protein"),
            carbs: goal("carbs"),
            fat: goal("fat"),
          }).catch(() => {});
      }}
    >
      <p className="muted">Leere Felder bleiben ohne Ziel.</p>
      <NutrientInputs values={values} onChange={setValues} />
      <div className="form-actions">
        <Button className="wide" disabled={!valid || busy}>
          {busy ? <Spinner /> : "✓"} Speichern
        </Button>
      </div>
    </form>
  );
}

import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { Button, Card, Checkbox, Spinner } from "./components/ui";
import { api, type ImportSummary } from "./engine/api";
import { shortDay } from "./format";

const count = (value: number, one: string, many: string) =>
  `${value.toLocaleString("de-DE")} ${value === 1 ? one : many}`;
const list = (...parts: [number, string, string][]) =>
  parts
    .filter(([value]) => value > 0)
    .map((part) => count(...part))
    .join(", ");

/** Selects FitNotes exports, previews the replacement and imports on confirmation. */
export function FitNotesImport({
  busy,
  onImport,
}: {
  busy: boolean;
  onImport: (files: string[], clearNutrition: boolean) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null),
    [files, setFiles] = useState<string[]>([]),
    [clearNutrition, setClearNutrition] = useState(false),
    [summary, setSummary] = useState<ImportSummary | null>(null),
    [error, setError] = useState(false);
  const preview = async (next: string[], clear: boolean) => {
    try {
      const result = await api.previewFitnotes(next, clear);
      setFiles(next);
      setClearNutrition(clear);
      setSummary(result);
      setError(false);
    } catch {
      setSummary(null);
      setError(true);
    }
  };
  const deleted =
    summary &&
    list(
      [summary.deletedSets, "Satz", "Sätze"],
      [summary.deletedExercises, "eigene Übung", "eigene Übungen"],
      [summary.deletedWeights, "Gewichtseintrag", "Gewichtseinträge"],
      [summary.deletedFoodEntries, "Mahlzeiteneintrag", "Mahlzeiteneinträge"],
      [summary.deletedFoods, "eigenes Lebensmittel", "eigene Lebensmittel"],
    );
  return (
    <>
      <p>
        Exportiere in FitNotes unter Settings → Spreadsheet Export die „Workout
        Data“ und die „Body Tracker Data“. Wähle hier eine oder beide Dateien.
      </p>
      {/* No type filter: Android file pickers hide CSV files under varying types. */}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="FitNotes-Dateien"
        onChange={(event) => {
          const selected = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (!selected.length) return;
          void Promise.all(selected.map((file) => file.text())).then(
            (texts) => preview(texts, clearNutrition),
            () => {
              setSummary(null);
              setError(true);
            },
          );
        }}
      />
      <Button
        className={summary ? "wide secondary" : "wide"}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <FileUp size={17} /> {summary ? "Andere Dateien wählen" : "Dateien wählen"}
      </Button>
      {error && (
        <p role="alert" className="error">
          Das ist kein lesbarer FitNotes-Export. Wähle höchstens eine Datei je Art.
          Es wurde nichts geändert.
        </p>
      )}
      {summary && (
        <>
          <Card title="Wird importiert">
            <p>
              {list(
                [summary.newSets, "Satz", "Sätze"],
                [summary.newWeights, "Gewichtseintrag", "Gewichtseinträge"],
              )}
            </p>
            {summary.firstDay && summary.lastDay && (
              <p className="small muted">
                Training vom {shortDay(summary.firstDay)} bis{" "}
                {shortDay(summary.lastDay)}
              </p>
            )}
            {summary.newExercises.length > 0 && (
              <details className="small">
                <summary>
                  {count(
                    summary.newExercises.length,
                    "Übung wird neu angelegt",
                    "Übungen werden neu angelegt",
                  )}
                </summary>
                {summary.newExercises.join(", ")}
              </details>
            )}
            {summary.skippedSets > 0 && (
              <p className="small muted">
                {count(summary.skippedSets, "Zeile", "Zeilen")} ohne
                Wiederholungen, mit fremder Kategorie oder künftigem Datum
                ausgelassen.
              </p>
            )}
          </Card>
          <Card title="Wird gelöscht">
            <p>{deleted || "Nichts"}</p>
            <Checkbox
              checked={clearNutrition}
              onChange={() => void preview(files, !clearNutrition)}
            >
              Auch Ernährung und Tagesziele löschen
            </Checkbox>
          </Card>
          <Button
            className="wide"
            disabled={busy}
            onClick={() => void onImport(files, clearNutrition).catch(() => {})}
          >
            {busy && <Spinner />} Daten ersetzen
          </Button>
        </>
      )}
    </>
  );
}

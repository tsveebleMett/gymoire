import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { onBackButtonPress } from "@tauri-apps/api/app";
import { isTauri, type PluginListener } from "@tauri-apps/api/core";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  FileUp,
  ListPlus,
  Pencil,
  Plus,
  Scale,
  Search,
  Settings as SettingsIcon,
  Trash2,
  Trophy,
  TrendingUp,
  Utensils,
} from "lucide-react";
import {
  api,
  type Exercise,
  type LoggedSet,
  type MuscleGroup,
  type Snapshot,
  type RecordEntry,
  type TrainingOverview,
} from "./engine/api";
import {
  Badge,
  Button,
  Card,
  Dialog,
  Header,
  Input,
  ScrollArea,
  Segment,
  Stepper,
  Toast,
} from "./components/ui";
import { BarChart, LineChart } from "./components/ui/charts";
import {
  dateOf,
  groupKeys,
  groups,
  localDay,
  longDay,
  number,
  numeric,
  setText,
  shortDay,
  volumeText,
} from "./format";
import { Jimmy } from "./jimmy";
import { jimmyFor } from "./jimmyMood";
import {
  playFeedback,
  playPageTurn,
  warmFeedback,
  type FeedbackCue,
} from "./sound/pageTurn";
import { feedbackSoundEnabled } from "./preferences";
import { cancelScan } from "./engine/barcode";
import {
  ExerciseScreen,
  GroupBadge,
  SetForm,
  type OpenExercise,
} from "./exercise";
import { FitNotesImport } from "./fitnotes";
import { Settings } from "./settings";
import { linearTrend } from "./history";
import { RangePicker, useRange } from "./range";
import {
  isNutritionModal,
  Nutrition,
  nutritionBack,
  NutritionDialog,
  nutritionHeader,
  type NutritionModal,
} from "./nutrition";
import { useLazyCount } from "./useLazyCount";
import { ResourceError, useResource } from "./useResource";

type Tab = "Heute" | "Kalender" | "Ernährung" | "Statistik";
type Modal =
  | { type: "picker"; day: string }
  | { type: "custom"; day: string; name: string; group?: MuscleGroup }
  | { type: "set"; exercise: Exercise; existing: LoggedSet }
  | { type: "weight"; day: string }
  | { type: "import" }
  | NutritionModal
  | null;
type Notice = { text: string; undo?: () => Promise<unknown> };
export default function App() {
  const [tab, setTab] = useState<Tab>("Heute"),
    [revision, setRevision] = useState(0),
    [modal, setModal] = useState<Modal>(null),
    [detail, setDetail] = useState<OpenExercise | null>(null),
    [settings, setSettings] = useState(false),
    [notice, setNotice] = useState<Notice | null>(null),
    [busy, setBusy] = useState(false);
  const today = localDay();
  // Survives opening an exercise from a calendar day.
  const [calendarDay, setCalendarDay] = useState(today);
  const state = useResource(
    () =>
      Promise.all([api.snapshot(), api.exercises()]).then(
        ([snapshot, exercises]) => ({ snapshot, exercises }),
      ),
    [revision],
  );
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const notify = (next: Notice) => {
    clearTimeout(timer.current);
    setNotice(next);
    timer.current = setTimeout(() => setNotice(null), 12000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const mutate = async (
    action: () => Promise<unknown>,
    text?: string,
    undo?: () => Promise<unknown>,
    cue: FeedbackCue | (() => FeedbackCue) = "save",
  ) => {
    if (busy) return;
    warmFeedback();
    setBusy(true);
    try {
      await action();
      setRevision((value) => value + 1);
      if (text) notify({ text, undo });
      void playFeedback(typeof cue === "function" ? cue() : cue);
    } catch (error) {
      notify({ text: `Nicht gespeichert: ${String(error)}` });
      void playFeedback("error");
      throw error;
    } finally {
      setBusy(false);
    }
  };
  const openExercise = (exercise: Exercise, day: string) => {
    setModal(null);
    setDetail({ exercise, day, area: "track" });
  };
  const addSet = async (
    { exercise, day }: OpenExercise,
    kg: number,
    reps: number,
  ) => {
    let cue: FeedbackCue = "save";
    await mutate(
      async () => {
        const saved = await api.addSet(exercise.id, kg, reps, day);
        if (!feedbackSoundEnabled()) return;
        const sessions = await api.exerciseSessions(exercise.id).catch(() => []);
        if (
          sessions.some(
            (session) => session.record && session.bestSet.id === saved.id,
          )
        )
          cue = "record";
      },
      "Satz eingetragen",
      undefined,
      () => cue,
    );
  };
  const close = useCallback(() => setModal(null), []);
  const canConsumeBack =
    modal !== null || settings || detail !== null || tab !== "Heute";
  const backActionRef = useRef<() => void>(() => {});
  backActionRef.current = () => {
    if (cancelScan()) return;
    if (modal) {
      if (modal.type === "custom") {
        setModal({ type: "picker", day: modal.day });
      } else if (isNutritionModal(modal)) {
        setModal(nutritionBack(modal));
      } else {
        setModal(null);
      }
      return;
    }
    if (settings) {
      setSettings(false);
      return;
    }
    if (detail) {
      setDetail(null);
      return;
    }
    if (tab !== "Heute") {
      void playPageTurn();
      setTab("Heute");
    }
  };
  useEffect(() => {
    if (!canConsumeBack || !isTauri()) return;
    let cancelled = false;
    let listener: PluginListener | null = null;
    void onBackButtonPress(() => {
      backActionRef.current();
    })
      .then((handle) => {
        if (cancelled) {
          void handle.unregister();
        } else {
          listener = handle;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (listener) {
        const handle = listener;
        listener = null;
        void handle.unregister().catch(() => {});
      }
    };
  }, [canConsumeBack]);
  const data = state.data;
  const dayLog = (day: string) =>
    data && (
      <DayLog
        day={day}
        revision={revision}
        exercises={data.exercises}
        onPick={() => setModal({ type: "picker", day })}
        onOpen={(exercise) => openExercise(exercise, day)}
      />
    );
  const tabs: { name: Tab; icon: typeof Dumbbell }[] = [
    { name: "Heute", icon: Dumbbell },
    { name: "Kalender", icon: CalendarDays },
    { name: "Ernährung", icon: Utensils },
    { name: "Statistik", icon: TrendingUp },
  ];
  return (
    <>
      <div className="portrait-warning">
        <div className="medallion">
          <Dumbbell />
        </div>
        <h1>Hochformat erforderlich</h1>
        <p>Bitte drehe dein Gerät ins Hochformat.</p>
      </div>
      <main className="book-frame app" aria-busy={busy}>
        <Header
          title={settings ? "Einstellungen" : (detail?.exercise.name ?? tab)}
          icon={
            settings
              ? SettingsIcon
              : detail
                ? Dumbbell
                : tabs.find(({ name }) => name === tab)!.icon
          }
          close={
            settings
              ? () => setSettings(false)
              : detail
                ? () => setDetail(null)
                : undefined
          }
          action={
            settings || detail
              ? undefined
              : {
                  icon: SettingsIcon,
                  label: "Einstellungen",
                  onClick: () => setSettings(true),
                }
          }
        />
        <div className="book-cover">
          <div className="page-wrap">
            <div className="page parchment">
              <ScrollArea key={settings ? "settings" : (detail?.exercise.id ?? tab)}>
              {!data ? (
                <ResourceError error={state.error} />
              ) : settings ? (
                <Settings
                  onImport={() => setModal({ type: "import" })}
                  onGoals={() => setModal({ type: "goals" })}
                />
              ) : detail ? (
                <ExerciseScreen
                  open={detail}
                  today={today}
                  revision={revision}
                  busy={busy}
                  onAdd={(kg, reps) => addSet(detail, kg, reps)}
                  onEdit={(existing) =>
                    setModal({ type: "set", exercise: detail.exercise, existing })
                  }
                />
              ) : tab === "Heute" ? (
                <>
                  <p className="muted">{longDay(today)}</p>
                  <TodaySummary revision={revision} today={today} />
                  {dayLog(today)}
                </>
              ) : tab === "Kalender" ? (
                <Calendar
                  snapshot={data.snapshot}
                  exercises={data.exercises}
                  dayLog={dayLog}
                  today={today}
                  selected={calendarDay}
                  onSelect={setCalendarDay}
                />
              ) : tab === "Ernährung" ? (
                <Nutrition today={today} revision={revision} onOpen={setModal} />
              ) : (
                <Statistics
                  today={today}
                  revision={revision}
                  snapshot={data.snapshot}
                  exercises={data.exercises}
                  onDetail={(exercise) =>
                    setDetail({ exercise, day: today, area: "history" })
                  }
                  weight={
                    <Weight
                      today={today}
                      snapshot={data.snapshot}
                      onEdit={(day) => setModal({ type: "weight", day })}
                      onDelete={(weight) => {
                        void mutate(
                          () => api.deleteWeight(weight.day.slice(0, 10)),
                          "Gewichtseintrag gelöscht",
                          () => api.restoreWeight(weight),
                          "delete",
                        ).catch(() => {});
                      }}
                    />
                  }
                />
              )}
              </ScrollArea>
            </div>
          </div>
        </div>
        <nav className="bottom-bar" aria-label="Hauptnavigation">
          {tabs.map(({ name, icon: Icon }) => (
            <Button
              key={name}
              aria-current={
                tab === name && !detail && !settings ? "page" : undefined
              }
              onClick={() => {
                if (name !== tab) {
                  void playPageTurn();
                  setCalendarDay(today);
                }
                setTab(name);
                setDetail(null);
                setSettings(false);
              }}
            >
              <Icon size={19} />
              <span>{name}</span>
            </Button>
          ))}
        </nav>
      </main>
      {modal && data && isNutritionModal(modal) && (
        <Dialog {...nutritionHeader(modal)} close={close}>
          <NutritionDialog
            modal={modal}
            setModal={setModal}
            mutate={mutate}
            busy={busy}
            goals={data.snapshot.nutritionGoals}
            revision={revision}
          />
        </Dialog>
      )}
      {modal && data && !isNutritionModal(modal) && (
        <Dialog
          icon={
            modal.type === "picker"
              ? Search
              : modal.type === "custom"
                ? ListPlus
                : modal.type === "weight"
                  ? Scale
                  : modal.type === "import"
                    ? FileUp
                  : Pencil
          }
          title={
            modal.type === "picker"
              ? "Übung wählen"
              : modal.type === "custom"
                ? "Eigene Übung"
                : modal.type === "weight"
                  ? "Gewicht eintragen"
                  : modal.type === "import"
                    ? "FitNotes-Import"
                  : "Satz bearbeiten"
          }
          close={close}
        >
          {modal.type === "picker" ? (
            <ExercisePicker
              revision={revision}
              onSelect={(exercise) => openExercise(exercise, modal.day)}
              onCustom={(name, group) =>
                setModal({ type: "custom", day: modal.day, name, group })
              }
            />
          ) : modal.type === "custom" ? (
            <CustomExercise
              initialName={modal.name}
              initialGroup={modal.group}
              busy={busy}
              onSave={async (name, group) => {
                let exercise: Exercise | undefined;
                await mutate(async () => {
                  exercise = await api.addExercise(name, group);
                });
                if (exercise) openExercise(exercise, modal.day);
              }}
            />
          ) : modal.type === "import" ? (
            <FitNotesImport
              busy={busy}
              onImport={async (files, clearNutrition) => {
                await mutate(
                  () => api.importFitnotes(files, clearNutrition),
                  "FitNotes-Daten importiert",
                  () => api.restoreSnapshot(data.snapshot),
                );
                close();
              }}
            />
          ) : modal.type === "set" ? (
            <SetForm
              key={modal.existing.id}
              exercise={modal.exercise}
              existing={modal.existing}
              day={modal.existing.at.slice(0, 10)}
              busy={busy}
              onSave={async (kg, reps) => {
                await mutate(
                  () => api.updateSet({ ...modal.existing, weightKg: kg, reps }),
                  "Satz gespeichert",
                );
                close();
              }}
              onDelete={async () => {
                const set = modal.existing;
                await mutate(
                  () => api.deleteSet(set.id),
                  "Satz gelöscht",
                  () => api.restoreSet(set),
                  "delete",
                );
                close();
              }}
            />
          ) : (
            <WeightForm
              day={modal.day}
              snapshot={data.snapshot}
              busy={busy}
              onSave={async (day, kg) => {
                await mutate(
                  () => api.setWeight(day, kg),
                  "Gewicht gespeichert",
                );
                close();
              }}
            />
          )}
        </Dialog>
      )}
      {notice && (
        <Toast
          text={notice.text}
          dismiss={() => setNotice(null)}
          undo={
            notice.undo
              ? () => {
                  const undo = notice.undo!;
                  setNotice(null);
                  void mutate(undo, "Eintrag wiederhergestellt", undefined, "undo").catch(
                    () => {},
                  );
                }
              : undefined
          }
        />
      )}
    </>
  );
}

function TodaySummary({
  revision,
  today,
}: {
  revision: number;
  today: string;
}) {
  const state = useResource(
    () =>
      Promise.all([
        api.setsOn(today),
        api.weeklySummaries(1, today),
        api.recordsOn(today),
        api.streak(today),
      ]),
    [revision, today],
  );
  if (!state.data) return <ResourceError error={state.error} />;
  const [sets, weeks, records, streak] = state.data,
    done = weeks[0]?.trainingDays ?? 0,
    volume = sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0);
  return (
    <Card>
      <Jimmy
        {...jimmyFor({
          sets: sets.length,
          records: records.length,
          streak,
          trainingDays: done,
        })}
      />
      <div className="section-label">
        <span>WOCHENZIEL</span>
        <span>{done} / 3</span>
      </div>
      <div className="goal-seals" aria-label={`${done} von 3 Trainingstagen`}>
        {[1, 2, 3].map((i) => (
          <span key={i} className={done >= i ? "complete" : ""}>
            {done >= i ? "✓" : i}
          </span>
        ))}
        <div>
          <strong>
            {done >= 3
              ? "Wochenziel erreicht"
              : `Noch ${3 - done} Trainingstag${3 - done === 1 ? "" : "e"} bis zum Wochenziel`}
          </strong>
          <small>Diese Woche · drei Trainingstage</small>
        </div>
      </div>
      <div className="ink-rule" />
      <div className="summary-facts">
        <span>
          <strong>{sets.length}</strong> {sets.length === 1 ? "Satz" : "Sätze"}{" "}
          heute
        </span>
        <span>
          <strong>{volumeText(volume)}</strong> Volumen
        </span>
      </div>
      {(records.length > 0 || streak > 1) && (
        <p className="small muted">
          {records.length > 0
            ? `${records.length} neue Bestleistung${records.length === 1 ? "" : "en"} heute.`
            : ""}
          {streak > 1
            ? ` ${streak} Trainingstage in Folge${streak >= 4 ? " – Ruhetag empfohlen" : ""}.`
            : ""}
        </p>
      )}
    </Card>
  );
}

function DayLog({
  day,
  revision,
  exercises,
  onPick,
  onOpen,
}: {
  day: string;
  revision: number;
  exercises: Exercise[];
  onPick: () => void;
  onOpen: (exercise: Exercise) => void;
}) {
  const state = useResource(
    () => Promise.all([api.dayBlocks(day), api.recordsOn(day)]),
    [day, revision],
  );
  if (!state.data) return <ResourceError error={state.error} />;
  const [blocks, records] = state.data;
  const count = blocks.reduce((sum, [, sets]) => sum + sets.length, 0);
  return (
    <section className="day-log">
      <div className="section-heading">
        <h2>Training</h2>
        <span className="muted small">
          {count} {count === 1 ? "Satz" : "Sätze"}
        </span>
      </div>
      {!blocks.length && (
        <div className="empty-state">
          <div className="empty-emblem">
            <Dumbbell size={33} strokeWidth={1.2} />
          </div>
          <p>
            {day === localDay()
              ? "Heute noch keine Sätze."
              : "Keine Sätze an diesem Tag."}
          </p>
        </div>
      )}
      {blocks.map(([id, sets]) => {
        const exercise = exercises.find((item) => item.id === id) ?? {
          id,
          name: "Unbekannte Übung",
          muscleGroup: "core" as MuscleGroup,
        };
        return (
          <button
            className="card exercise-card"
            key={id}
            onClick={() => onOpen(exercise)}
          >
            <span className="exercise-heading">
              <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
              <span className="exercise-name">{exercise.name}</span>
              {records.includes(id) && <Badge>✦ PR</Badge>}
              <ChevronRight size={17} />
            </span>
            <span className="small muted">
              {groups[exercise.muscleGroup]} ·{" "}
              {volumeText(
                sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0),
              )}
            </span>
            <span className="set-list">
              {sets.map((set, i) => (
                <span className="set-chip" key={set.id}>
                  <span>{i + 1}</span>
                  {setText(set)}
                </span>
              ))}
            </span>
          </button>
        );
      })}
      <Button className="wide" onClick={onPick}>
        <Plus size={18} />
        {blocks.length ? "Weitere Übung" : "Übung eintragen"}
      </Button>
    </section>
  );
}

function ExercisePicker({
  revision,
  onSelect,
  onCustom,
}: {
  revision: number;
  onSelect: (exercise: Exercise) => void;
  onCustom: (name: string, group?: MuscleGroup) => void;
}) {
  const [query, setQuery] = useState(""),
    [group, setGroup] = useState<MuscleGroup>();
  const state = useResource(
    () =>
      Promise.all([api.searchExercises(query, group), api.recentExercises()]),
    [query, group, revision],
  );
  const tile = (exercise: Exercise, prefix: string) => (
    <button
      className="exercise-tile"
      key={prefix + exercise.id}
      onClick={() => onSelect(exercise)}
    >
      <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
      <span>
        <strong>{exercise.name}</strong>
        <small>
          {groups[exercise.muscleGroup]}
          {exercise.id.startsWith("custom") ? " · eigene Übung" : ""}
        </small>
      </span>
      <ChevronRight size={17} />
    </button>
  );
  return (
    <>
      <div className="search-field">
        <Search size={19} />
        <Input
          aria-label="Übung suchen"
          placeholder="Übung suchen …"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="filter-grid">
        {groupKeys.map((key) => (
          <Button
            key={key}
            className="secondary"
            aria-pressed={group === key}
            onClick={() => setGroup(group === key ? undefined : key)}
          >
            {groups[key]}
          </Button>
        ))}
      </div>
      <Button className="wide secondary" onClick={() => onCustom(query, group)}>
        <Plus size={16} /> Eigene Übung anlegen
      </Button>
      <div className="picker-results">
        {!state.data ? (
          <ResourceError error={state.error} />
        ) : (
          <>
            {!query.trim() && !group && state.data[1].length > 0 && (
              <>
                <h2>Zuletzt verwendet</h2>
                {state.data[1]
                  .slice(0, 5)
                  .map((exercise) => tile(exercise, "recent"))}
              </>
            )}
            <h2>
              Alle Übungen{" "}
              <span className="muted small">({state.data[0].length})</span>
            </h2>
            {state.data[0].map((exercise) => tile(exercise, "all"))}
            {!state.data[0].length && (
              <p className="empty-state">Keine passende Übung gefunden.</p>
            )}
          </>
        )}
      </div>
    </>
  );
}
function CustomExercise({
  initialName,
  initialGroup,
  busy,
  onSave,
}: {
  initialName: string;
  initialGroup?: MuscleGroup;
  busy: boolean;
  onSave: (name: string, group: MuscleGroup) => Promise<void>;
}) {
  const [name, setName] = useState(initialName),
    [group, setGroup] = useState<MuscleGroup>(initialGroup ?? "chest");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(name.trim(), group).catch(() => {});
      }}
    >
      <label>
        Name
        <Input
          autoFocus
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <p className="form-label">Muskelgruppe</p>
      <div className="filter-grid">
        {groupKeys.map((key) => (
          <Button
            type="button"
            className="secondary"
            key={key}
            aria-pressed={key === group}
            onClick={() => setGroup(key)}
          >
            {groups[key]}
          </Button>
        ))}
      </div>
      <Button className="wide" disabled={!name.trim() || busy}>
        Übung anlegen
      </Button>
    </form>
  );
}
function Calendar({
  today,
  selected,
  onSelect,
  snapshot,
  exercises,
  dayLog,
}: {
  today: string;
  selected: string;
  onSelect: (day: string) => void;
  snapshot: Snapshot;
  exercises: Exercise[];
  dayLog: (day: string) => React.ReactNode;
}) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  const first = dateOf(`${month}-01`),
    leading = (first.getDay() + 6) % 7,
    count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const shift = (delta: number) =>
    setMonth(
      localDay(
        new Date(first.getFullYear(), first.getMonth() + delta, 1),
      ).slice(0, 7),
    );
  const byDay = new Map<string, Set<MuscleGroup>>();
  snapshot.sets.forEach((set) => {
    const day = set.at.slice(0, 10),
      group = exercises.find(
        (exercise) => exercise.id === set.exerciseId,
      )?.muscleGroup;
    if (!byDay.has(day)) byDay.set(day, new Set());
    if (group) byDay.get(day)!.add(group);
  });
  const weight = snapshot.bodyWeights.find(
    (value) => value.day.slice(0, 10) === selected,
  );
  return (
    <>
      <div className="month-heading">
        <Button
          className="secondary"
          aria-label="Vorheriger Monat"
          onClick={() => shift(-1)}
        >
          <ChevronLeft />
        </Button>
        <h2>
          {first.toLocaleDateString("de-DE", {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <Button
          className="secondary"
          aria-label="Nächster Monat"
          disabled={month >= today.slice(0, 7)}
          onClick={() => shift(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="calendar-grid">
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => (
          <span className="weekday" key={day}>
            {day}
          </span>
        ))}
        {Array.from({ length: leading }, (_, i) => (
          <span key={`blank${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              key={day}
              disabled={day > today}
              aria-label={`${longDay(day)}${byDay.has(day) ? ", Training" : ""}`}
              aria-pressed={selected === day}
              className={`calendar-day ${day === today ? "today" : ""} ${byDay.has(day) ? "trained" : ""}`}
              onClick={() => onSelect(day)}
            >
              <span>{i + 1}</span>
              <span className="calendar-dots">
                {Array.from(byDay.get(day) ?? []).map((group) => (
                  <i className={group} key={group} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className="muted small center">
        {Array.from(byDay.keys()).filter((day) => day.startsWith(month)).length}{" "}
        Trainingstage in diesem Monat · Punkte = Muskelgruppen
      </p>
      <div className="ink-rule" />
      <h2>{selected === today ? "Heute" : longDay(selected)}</h2>
      {weight && <p>Körpergewicht: {number(weight.kg)} kg</p>}
      {dayLog(selected)}
    </>
  );
}

function Statistics({
  weight,
  ...training
}: {
  weight: ReactNode;
} & Parameters<typeof TrainingStatistics>[0]) {
  const [area, setArea] = useState<"training" | "weight">("training");
  return (
    <>
      <Segment
        value={area}
        values={[
          { value: "training", label: "Training" },
          { value: "weight", label: "Gewicht" },
        ]}
        onChange={setArea}
      />
      {area === "training" ? <TrainingStatistics {...training} /> : weight}
    </>
  );
}
function TrainingStatistics({
  today,
  revision,
  snapshot,
  exercises,
  onDetail,
}: {
  today: string;
  revision: number;
  snapshot: Snapshot;
  exercises: Exercise[];
  onDetail: (exercise: Exercise) => void;
}) {
  const firstDay = snapshot.sets.reduce(
      (first, set) => (set.at < first ? set.at : first),
      today,
    ),
    range = useRange("1m", firstDay.slice(0, 10), today);
  const state = useResource(
    () =>
      Promise.all([
        api.trainingOverview(range.start, range.end),
        api.exerciseRecords(),
      ]),
    [range.key, revision],
  );
  if (!snapshot.sets.length)
    return (
      <div className="empty-state">
        <Trophy size={45} />
        <p>Noch keine Trainingsdaten.</p>
      </div>
    );
  return (
    <>
      <RangePicker value={range} />
      {!state.data ? (
        <ResourceError error={state.error} />
      ) : (
        <StatisticsContent
          data={state.data}
          exercises={exercises}
          onDetail={onDetail}
        />
      )}
    </>
  );
}
function StatisticsContent({
  data: [overview, records],
  exercises,
  onDetail,
}: {
  data: [TrainingOverview, RecordEntry[]];
  exercises: Exercise[];
  onDetail: (exercise: Exercise) => void;
}) {
  const { current, previous, muscles, bars, barUnit } = overview;
  const delta = (a: number, b: number, volume = false) =>
    `${a === b ? "±" : a > b ? "+" : "−"}${volume ? volumeText(Math.abs(a - b)) : number(Math.abs(a - b))}`;
  const untrained = groupKeys.filter((group) => !muscles[group]),
    max = Math.max(1, ...Object.values(muscles));
  return (
    <>
      <Card
        title="Überblick"
        subtitle={`${shortDay(overview.from)} – ${shortDay(overview.to)}${previous ? ", verglichen mit dem Zeitraum davor" : ""}`}
      >
        <div className="totals">
          {(["trainingDays", "sets", "volume"] as const).map((key, i) => (
            <div key={key}>
              <strong>
                {key === "volume"
                  ? volumeText(current[key])
                  : current[key]}
              </strong>
              <span>{["Trainings", "Sätze", "Volumen"][i]}</span>
              {previous && (
                <small>
                  {delta(current[key], previous[key], key === "volume")}
                </small>
              )}
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="Trainings pro Woche"
        subtitle={`${{ week: "", month: "Durchschnitt pro Monat. ", year: "Durchschnitt pro Jahr. " }[barUnit]}Gestrichelt: Wochenziel von 3 Trainingstagen`}
      >
        {bars.length ? (
          <BarChart
            key={`${overview.from}-${overview.to}`}
            bars={bars}
            unit={barUnit}
          />
        ) : (
          <p className="empty-state">Der Zeitraum endet vor seinem Beginn.</p>
        )}
      </Card>
      <Card
        title="Sätze pro Muskelgruppe"
        subtitle={
          untrained.length
            ? `Nicht trainiert: ${untrained.map((key) => groups[key]).join(", ")}`
            : "Alle Muskelgruppen trainiert"
        }
      >
        {groupKeys.map((group) => (
          <div className="muscle-row" key={group}>
            <span>{groups[group]}</span>
            <div>
              <i
                className={group}
                style={{ width: `${(muscles[group] / max) * 100}%` }}
              />
            </div>
            <strong>{muscles[group]}</strong>
          </div>
        ))}
      </Card>
      <h2>Rekorde</h2>
      <p className="muted small">
        Geschätztes Maximalgewicht (1RM), bei Eigengewicht maximale
        Wiederholungen.
      </p>
      {records.map((record) => {
        const exercise = exercises.find(
          (item) => item.id === record.exerciseId,
        );
        if (!exercise) return null;
        return (
          <button
            className="record-tile"
            key={exercise.id}
            onClick={() => onDetail(exercise)}
          >
            <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
            <span>
              <strong>{exercise.name}</strong>
              <small>
                {setText(record.best.bestSet)} · {shortDay(record.best.day)}
              </small>
              <small>
                {record.sessionCount < 2
                  ? "Erstes Training"
                  : `${record.improvement > 0 ? "+" : ""}${number(record.improvement)} ${record.best.bodyweight ? "Wdh." : "kg"} seit ${shortDay(record.first.day)}`}
              </small>
            </span>
            <b>
              {number(record.best.progressValue)}
              <small>{record.best.bodyweight ? "Wdh." : "kg ≈ 1RM"}</small>
            </b>
            <ChevronRight size={14} />
          </button>
        );
      })}
    </>
  );
}
function Weight({
  today,
  snapshot,
  onEdit,
  onDelete,
}: {
  today: string;
  snapshot: Snapshot;
  onEdit: (day: string) => void;
  onDelete: (weight: Snapshot["bodyWeights"][number]) => void;
}) {
  const weights = [...snapshot.bodyWeights].sort((a, b) =>
      a.day.localeCompare(b.day),
    ),
    latest = weights[weights.length - 1];
  const range = useRange("all", weights[0]?.day.slice(0, 10) ?? today, today),
    shown = weights.filter((item) => range.contains(item.day)),
    points = shown.map((item) => ({ day: item.day, value: item.kg })),
    trend = linearTrend(points),
    change = shown.length ? shown[shown.length - 1].kg - shown[0].kg : 0;
  const lazy = useLazyCount(shown.length, range.key);
  const signed = (value: number, digits = 1) => {
    const text = Math.abs(value).toLocaleString("de-DE", {
      maximumFractionDigits: digits,
    });
    return `${text === "0" ? "±" : value > 0 ? "+" : "−"}${text} kg`;
  };
  return (
    <>
      <h2 className="page-heading">Körpergewicht</h2>
      <Card>
        <div className="section-label">LETZTER EINTRAG</div>
        {latest ? (
          <>
            <div className="weight-hero">
              {number(latest.kg)} <span>kg</span>
            </div>
            <p className="muted">{longDay(latest.day)}</p>
            <RangePicker value={range} />
            {shown.length ? (
              <LineChart
                key={range.key}
                points={points}
                unit="kg"
                trend={trend}
              />
            ) : (
              <p className="empty-state">Keine Einträge in diesem Zeitraum.</p>
            )}
            {trend && (
              <p className="small">
                {signed(change)} seit {shortDay(shown[0].day)} · Trend:{" "}
                {signed(trend.perMonth, 2)} pro Monat
              </p>
            )}
          </>
        ) : (
          <div className="empty-state">
            <Scale size={38} />
            <p>Noch kein Gewicht eingetragen.</p>
          </div>
        )}
        <Button className="wide" onClick={() => onEdit(localDay())}>
          <Plus size={17} />
          {weights.some((item) => item.day.slice(0, 10) === localDay())
            ? "Heutiges Gewicht ändern"
            : "Gewicht eintragen"}
        </Button>
      </Card>
      {shown.length > 0 && <h2>Verlauf</h2>}
      {[...shown].reverse().slice(0, lazy.count).map((weight) => (
        <div className="weight-row" key={weight.day}>
          <button
            className="text-button"
            onClick={() => onEdit(weight.day.slice(0, 10))}
          >
            <strong>{number(weight.kg)} kg</strong>
            <small>{longDay(weight.day)}</small>
          </button>
          <button
            className="icon-button"
            aria-label={`Gewicht vom ${shortDay(weight.day)} löschen`}
            onClick={() => onDelete(weight)}
          >
            <Trash2 size={18} />
          </button>
        </div>
      ))}
      {lazy.more && <div ref={lazy.sentinel} className="lazy-sentinel" />}
    </>
  );
}
function WeightForm({
  day,
  snapshot,
  busy,
  onSave,
}: {
  day: string;
  snapshot: Snapshot;
  busy: boolean;
  onSave: (day: string, kg: number) => Promise<void>;
}) {
  const weights = [...snapshot.bodyWeights].sort((a, b) =>
    a.day.localeCompare(b.day),
  );
  const start = (date: string) =>
    String(
      weights.find((item) => item.day.slice(0, 10) === date)?.kg ??
        weights[weights.length - 1]?.kg ??
        75,
    ).replace(".", ",");
  const [selected, setSelected] = useState(day),
    [kg, setKg] = useState(start(day));
  const valid =
    selected.length === 10 &&
    selected <= localDay() &&
    Number.isFinite(numeric(kg)) &&
    numeric(kg) > 0;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) void onSave(selected, numeric(kg)).catch(() => {});
      }}
    >
      <label>
        Datum
        <Input
          type="date"
          value={selected}
          min="2000-01-01"
          max={localDay()}
          onChange={(event) => {
            setSelected(event.target.value);
            setKg(start(event.target.value));
          }}
          required
        />
      </label>
      <Stepper
        label="Körpergewicht · kg"
        value={kg}
        step={0.1}
        onChange={setKg}
      />
      <div className="form-actions">
        <Button className="wide" disabled={!valid || busy}>
          ✓ Speichern
        </Button>
      </div>
    </form>
  );
}

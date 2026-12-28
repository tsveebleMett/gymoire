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
  type Session,
  type RecordEntry,
  type Week,
  type Totals,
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
  Spinner,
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
import { exerciseIconUrl } from "./assets/exercises";
import { cancelScan } from "./engine/barcode";
import { FitNotesImport } from "./fitnotes";
import { Settings } from "./settings";
import { linearTrend, rangeStart, type WeightRange } from "./weightHistory";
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
  | {
      type: "set";
      day: string;
      exercise: Exercise;
      existing?: LoggedSet;
      last?: LoggedSet | null;
    }
  | { type: "weight"; day: string }
  | { type: "import" }
  | NutritionModal
  | null;
type Notice = { text: string; undo?: () => Promise<unknown> };
function GroupBadge({
  group,
  exerciseId,
}: {
  group: MuscleGroup;
  exerciseId?: string;
}) {
  const icon = exerciseId ? exerciseIconUrl(exerciseId) : undefined;
  if (icon) {
    return (
      <img
        className="exercise-icon"
        src={icon}
        alt=""
        width={44}
        height={44}
        loading="lazy"
        decoding="async"
      />
    );
  }
  return (
    <span className={`muscle-seal ${group}`} aria-label={groups[group]}>
      {groups[group].slice(0, 2)}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("Heute"),
    [revision, setRevision] = useState(0),
    [modal, setModal] = useState<Modal>(null),
    [detail, setDetail] = useState<Exercise | null>(null),
    [settings, setSettings] = useState(false),
    [notice, setNotice] = useState<Notice | null>(null),
    [busy, setBusy] = useState(false);
  const today = localDay();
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
  const openSet = async (
    exercise: Exercise,
    day: string,
    existing?: LoggedSet,
  ) => {
    try {
      const last = await api.lastSetFor(exercise.id);
      setModal({ type: "set", exercise, day, existing, last });
    } catch (error) {
      notify({ text: String(error) });
    }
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
        onSet={openSet}
        onDetail={setDetail}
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
          title={settings ? "Einstellungen" : (detail?.name ?? tab)}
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
              <ScrollArea key={settings ? "settings" : (detail?.id ?? tab)}>
              {!data ? (
                <ResourceError error={state.error} />
              ) : settings ? (
                <Settings
                  onImport={() => setModal({ type: "import" })}
                  onGoals={() => setModal({ type: "goals" })}
                />
              ) : detail ? (
                <ExerciseDetail exercise={detail} revision={revision} />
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
                />
              ) : tab === "Ernährung" ? (
                <Nutrition today={today} revision={revision} onOpen={setModal} />
              ) : (
                <Statistics
                  revision={revision}
                  snapshot={data.snapshot}
                  exercises={data.exercises}
                  onDetail={setDetail}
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
                if (name !== tab) void playPageTurn();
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
                  : modal.existing
                    ? Pencil
                    : Dumbbell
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
                  : modal.existing
                    ? "Satz bearbeiten"
                    : "Satz eintragen"
          }
          close={close}
        >
          {modal.type === "picker" ? (
            <ExercisePicker
              revision={revision}
              onSelect={(exercise) => {
                void openSet(exercise, modal.day);
              }}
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
                if (exercise) await openSet(exercise, modal.day);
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
              key={modal.existing?.id ?? modal.exercise.id + modal.day}
              exercise={modal.exercise}
              existing={modal.existing}
              last={modal.last}
              day={modal.day}
              busy={busy}
              onSave={async (kg, reps) => {
                let cue: FeedbackCue = "save";
                await mutate(
                  async () => {
                    if (modal.existing) {
                      await api.updateSet({ ...modal.existing, weightKg: kg, reps });
                      return;
                    }
                    const saved = await api.addSet(modal.exercise.id, kg, reps, modal.day);
                    if (!feedbackSoundEnabled()) return;
                    const sessions = await api.exerciseSessions(saved.exerciseId).catch(() => []);
                    if (sessions.some((session) => session.record && session.bestSet.id === saved.id)) {
                      cue = "record";
                    }
                  },
                  modal.existing ? "Satz gespeichert" : "Satz eingetragen",
                  undefined,
                  () => cue,
                );
                close();
              }}
              onDelete={
                modal.existing
                  ? async () => {
                      const set = modal.existing!;
                      await mutate(
                        () => api.deleteSet(set.id),
                        "Satz gelöscht",
                        () => api.restoreSet(set),
                        "delete",
                      );
                      close();
                    }
                  : undefined
              }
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
  onSet,
  onDetail,
}: {
  day: string;
  revision: number;
  exercises: Exercise[];
  onPick: () => void;
  onSet: (
    exercise: Exercise,
    day: string,
    existing?: LoggedSet,
  ) => Promise<void>;
  onDetail: (exercise: Exercise) => void;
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
          <Card key={id}>
            <div className="exercise-heading">
              <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
              <button
                className="text-button exercise-name"
                onClick={() => onDetail(exercise)}
              >
                {exercise.name}
              </button>
              {records.includes(id) && <Badge>✦ PR</Badge>}
            </div>
            <p className="small muted">
              {groups[exercise.muscleGroup]} ·{" "}
              {volumeText(
                sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0),
              )}
            </p>
            <div className="set-list">
              {sets.map((set, i) => (
                <button
                  className="set-chip"
                  key={set.id}
                  onClick={() => {
                    void onSet(exercise, day, set);
                  }}
                >
                  <span>{i + 1}</span>
                  {setText(set)}
                </button>
              ))}
              <Button
                className="secondary"
                onClick={() => {
                  void onSet(exercise, day);
                }}
              >
                <Plus size={16} /> Satz wiederholen
              </Button>
            </div>
          </Card>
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
function SetForm({
  exercise,
  existing,
  last,
  day,
  busy,
  onSave,
  onDelete,
}: {
  exercise: Exercise;
  existing?: LoggedSet;
  last?: LoggedSet | null;
  day: string;
  busy: boolean;
  onSave: (kg: number, reps: number) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const start = existing ?? last,
    [kg, setKg] = useState(String(start?.weightKg ?? 20).replace(".", ",")),
    [reps, setReps] = useState(String(start?.reps ?? 10));
  const weight = numeric(kg),
    count = numeric(reps),
    valid =
      kg.trim() &&
      reps.trim() &&
      Number.isFinite(weight) &&
      weight >= 0 &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= 10000;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) void onSave(weight, count).catch(() => {});
      }}
    >
      <div className="exercise-heading">
        <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
        <h2>{exercise.name}</h2>
      </div>
      <p className="muted">{longDay(day)}</p>
      {!existing && (
        <p className="last-set">
          {last
            ? `Zuletzt: ${setText(last)} (${shortDay(last.at)})`
            : "Erster Satz dieser Übung"}
        </p>
      )}
      <Stepper label="Gewicht · kg" value={kg} step={2.5} onChange={setKg} />
      <p className="small muted">0 kg = Eigengewicht</p>
      <Stepper
        label="Wiederholungen"
        value={reps}
        step={1}
        onChange={setReps}
      />
      <div className="form-actions">
        <Button className="wide" disabled={!valid || busy}>
          {busy ? <Spinner /> : "✓"} {existing ? "Speichern" : "Satz eintragen"}
        </Button>
        {onDelete && (
          <Button
            type="button"
            className="wide secondary"
            disabled={busy}
            onClick={() => {
              void onDelete().catch(() => {});
            }}
          >
            <Trash2 size={17} /> Satz löschen
          </Button>
        )}
      </div>
    </form>
  );
}

function Calendar({
  today,
  snapshot,
  exercises,
  dayLog,
}: {
  today: string;
  snapshot: Snapshot;
  exercises: Exercise[];
  dayLog: (day: string) => React.ReactNode;
}) {
  const [selected, setSelected] = useState(today),
    [month, setMonth] = useState(today.slice(0, 7));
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
              onClick={() => setSelected(day)}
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
  revision,
  snapshot,
  exercises,
  onDetail,
}: {
  revision: number;
  snapshot: Snapshot;
  exercises: Exercise[];
  onDetail: (exercise: Exercise) => void;
}) {
  const [weeks, setWeeks] = useState(4);
  const state = useResource(
    () =>
      Promise.all([
        api.comparePeriods(weeks),
        api.weeklySummaries(weeks),
        api.setsPerMuscleGroup(weeks),
        api.exerciseRecords(),
      ]),
    [weeks, revision],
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
      <Segment
        value={weeks}
        values={[
          { value: 4, label: "4 Wochen" },
          { value: 12, label: "12 Wochen" },
        ]}
        onChange={setWeeks}
      />
      {!state.data ? (
        <ResourceError error={state.error} />
      ) : (
        <StatisticsContent
          data={state.data}
          weeks={weeks}
          exercises={exercises}
          onDetail={onDetail}
        />
      )}
    </>
  );
}
function StatisticsContent({
  data: [comparison, weeksData, muscle, records],
  weeks,
  exercises,
  onDetail,
}: {
  data: [
    { current: Totals; previous: Totals },
    Week[],
    Record<MuscleGroup, number>,
    RecordEntry[],
  ];
  weeks: number;
  exercises: Exercise[];
  onDetail: (exercise: Exercise) => void;
}) {
  const delta = (a: number, b: number, volume = false) =>
    `${a === b ? "±" : a > b ? "+" : "−"}${volume ? volumeText(Math.abs(a - b)) : number(Math.abs(a - b))}`;
  const untrained = groupKeys.filter((group) => !muscle[group]),
    max = Math.max(1, ...Object.values(muscle));
  return (
    <>
      <Card
        title="Überblick"
        subtitle={`Im Vergleich zu den ${weeks} Wochen davor`}
      >
        <div className="totals">
          {(["trainingDays", "sets", "volume"] as const).map((key, i) => (
            <div key={key}>
              <strong>
                {key === "volume"
                  ? volumeText(comparison.current[key])
                  : comparison.current[key]}
              </strong>
              <span>{["Trainings", "Sätze", "Volumen"][i]}</span>
              <small>
                {delta(
                  comparison.current[key],
                  comparison.previous[key],
                  key === "volume",
                )}
              </small>
            </div>
          ))}
        </div>
      </Card>
      <Card
        title="Trainings pro Woche"
        subtitle="Gestrichelt: Wochenziel von 3 Trainingstagen"
      >
        <BarChart values={weeksData} />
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
                style={{ width: `${(muscle[group] / max) * 100}%` }}
              />
            </div>
            <strong>{muscle[group]}</strong>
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
function ExerciseDetail({
  exercise,
  revision,
}: {
  exercise: Exercise;
  revision: number;
}) {
  const state = useResource(
    () => api.exerciseSessions(exercise.id),
    [exercise.id, revision],
  );
  if (!state.data) return <ResourceError error={state.error} />;
  const sessions = state.data;
  if (!sessions.length)
    return <p className="empty-state">Noch keine Sätze für diese Übung.</p>;
  const bodyweight = sessions.every((item) => item.bodyweight),
    // Never mix repetitions and kilograms in one chart or maximum.
    comparable = sessions.filter((item) => item.bodyweight === bodyweight),
    best = comparable.reduce((a, b) =>
      b.progressValue > a.progressValue ? b : a,
    );
  return (
    <>
      <p className="muted">{groups[exercise.muscleGroup]}</p>
      <Card
        title={bodyweight ? "Maximale Wiederholungen" : "Geschätztes 1RM"}
        subtitle="Bester Satz pro Training"
      >
        <LineChart
          points={comparable.map((session) => ({
            day: session.day,
            value: session.progressValue,
          }))}
          unit={bodyweight ? "Wdh." : "kg"}
        />
      </Card>
      <div className="totals detail-facts">
        <div>
          <strong>
            {number(best.progressValue)} {bodyweight ? "Wdh." : "kg"}
          </strong>
          <span>Bestleistung</span>
        </div>
        <div>
          <strong>{sessions.length}</strong>
          <span>Trainings</span>
        </div>
        <div>
          <strong>
            {volumeText(sessions.reduce((sum, item) => sum + item.volume, 0))}
          </strong>
          <span>Volumen</span>
        </div>
      </div>
      <h2>Alle Sessions</h2>
      {[...sessions].reverse().map((session) => (
        <SessionCard
          key={session.day}
          session={session}
          record={session.record}
        />
      ))}
    </>
  );
}
function SessionCard({
  session,
  record,
}: {
  session: Session;
  record: boolean;
}) {
  return (
    <Card>
      <div className="section-heading">
        <h3>{longDay(session.day)}</h3>
        {record && <Badge>✦ PR</Badge>}
      </div>
      <p>{session.sets.map(setText).join(" · ")}</p>
      <small className="muted">
        {session.sets.length} {session.sets.length === 1 ? "Satz" : "Sätze"} ·{" "}
        {volumeText(session.volume)}
      </small>
    </Card>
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
  const [range, setRange] = useState<WeightRange>("all"),
    [from, setFrom] = useState(weights[0]?.day.slice(0, 10) ?? today),
    [to, setTo] = useState(today);
  const start = range === "custom" ? from : rangeStart(range, today),
    end = range === "custom" ? to : today,
    shown = weights.filter((item) => {
      const day = item.day.slice(0, 10);
      return (!start || day >= start) && day <= end;
    }),
    points = shown.map((item) => ({ day: item.day, value: item.kg })),
    trend = linearTrend(points),
    change = shown.length ? shown[shown.length - 1].kg - shown[0].kg : 0;
  const lazy = useLazyCount(shown.length, `${start}-${end}`);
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
            <div
              className="segment weight-range"
              role="group"
              aria-label="Zeitraum"
            >
              {(
                [
                  ["3m", "3 Monate"],
                  ["1y", "1 Jahr"],
                  ["5y", "5 Jahre"],
                  ["all", "Alles"],
                  ["custom", "Eigener Zeitraum"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  aria-pressed={range === value}
                  onClick={() => setRange(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
            {range === "custom" && (
              <div className="date-range">
                <label>
                  Von
                  <Input
                    type="date"
                    value={from}
                    max={to}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </label>
                <label>
                  Bis
                  <Input
                    type="date"
                    value={to}
                    min={from}
                    max={today}
                    onChange={(event) => setTo(event.target.value)}
                  />
                </label>
              </div>
            )}
            {shown.length ? (
              <LineChart
                key={`${start}-${end}`}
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

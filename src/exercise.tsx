import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { exerciseIconUrl } from "./assets/exercises";
import { Badge, Button, Card, Segment, Spinner, Stepper } from "./components/ui";
import { LineChart } from "./components/ui/charts";
import {
  api,
  type Exercise,
  type LoggedSet,
  type MuscleGroup,
  type Session,
} from "./engine/api";
import {
  groups,
  longDay,
  number,
  numeric,
  setText,
  shortDay,
  volumeText,
} from "./format";
import { RangePicker, useRange } from "./range";
import { useLazyCount } from "./useLazyCount";
import { ResourceError, useResource } from "./useResource";

type Area = "track" | "history" | "graph";
/** The exercise on screen, the day it is tracked for and the area shown first. */
export type OpenExercise = { exercise: Exercise; day: string; area: Area };

export function ExerciseScreen({
  open: { exercise, day, area: initialArea },
  today,
  revision,
  busy,
  onAdd,
  onEdit,
}: {
  open: OpenExercise;
  today: string;
  revision: number;
  busy: boolean;
  onAdd: (kg: number, reps: number) => Promise<void>;
  onEdit: (set: LoggedSet) => void;
}) {
  const [area, setArea] = useState<Area>(initialArea);
  const state = useResource(
    () =>
      Promise.all([api.exerciseSessions(exercise.id), api.lastSetFor(exercise.id)]),
    [exercise.id, revision],
  );
  // Kept here so that the graph remembers it while another area is open.
  const range = useRange("all", state.data?.[0][0]?.day ?? today, today);
  return (
    <>
      <Segment
        value={area}
        values={[
          { value: "track", label: "Tracking" },
          { value: "history", label: "Historie" },
          { value: "graph", label: "Graph" },
        ]}
        onChange={setArea}
      />
      {!state.data ? (
        <ResourceError error={state.error} />
      ) : area === "track" ? (
        <>
          <SetForm
            exercise={exercise}
            last={state.data[1]}
            day={day}
            busy={busy}
            onSave={onAdd}
          />
          <DaySets
            session={state.data[0].find((session) => session.day === day)}
            onEdit={onEdit}
          />
        </>
      ) : !state.data[0].length ? (
        <p className="empty-state">Noch keine Sätze für diese Übung.</p>
      ) : area === "history" ? (
        <History sessions={state.data[0]} />
      ) : (
        <Graph sessions={state.data[0]} range={range} />
      )}
    </>
  );
}

function DaySets({
  session,
  onEdit,
}: {
  session?: Session;
  onEdit: (set: LoggedSet) => void;
}) {
  if (!session) return null;
  return (
    <section className="day-sets">
      <div className="section-heading">
        <h2>Sätze</h2>
        {session.record && <Badge>✦ PR</Badge>}
        <span className="muted small">{volumeText(session.volume)}</span>
      </div>
      {session.sets.map((set, i) => (
        <button
          className="set-row"
          key={set.id}
          aria-label={`Satz ${i + 1} bearbeiten: ${setText(set)}`}
          onClick={() => onEdit(set)}
        >
          <span>{i + 1}</span>
          <SetValues set={set} />
          <Pencil size={18} />
        </button>
      ))}
    </section>
  );
}

function History({ sessions }: { sessions: Session[] }) {
  const lazy = useLazyCount(sessions.length, "history");
  return (
    <>
      {[...sessions]
        .reverse()
        .slice(0, lazy.count)
        .map((session) => (
          <SessionCard
            key={session.day}
            session={session}
            record={session.record}
          />
        ))}
      {lazy.more && <div ref={lazy.sentinel} className="lazy-sentinel" />}
    </>
  );
}

function Graph({
  sessions,
  range,
}: {
  sessions: Session[];
  range: ReturnType<typeof useRange>;
}) {
  const shown = sessions.filter((session) => range.contains(session.day));
  return (
    <>
      <RangePicker value={range} />
      {shown.length ? (
        <Progress
          key={range.key}
          sessions={shown}
          bodyweight={sessions.every((item) => item.bodyweight)}
        />
      ) : (
        <p className="empty-state">Keine Trainings in diesem Zeitraum.</p>
      )}
    </>
  );
}

function Progress({
  sessions,
  bodyweight,
}: {
  sessions: Session[];
  bodyweight: boolean;
}) {
  // Never mix repetitions and kilograms in one chart or maximum.
  const comparable = sessions.filter((item) => item.bodyweight === bodyweight);
  if (!comparable.length)
    return (
      <p className="empty-state">
        In diesem Zeitraum nur Sätze mit Eigengewicht.
      </p>
    );
  const best = comparable.reduce((a, b) =>
    b.progressValue > a.progressValue ? b : a,
  );
  return (
    <>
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
    </>
  );
}

/** Weight and repetitions in columns that line up across the sets of a day. */
function SetValues({ set }: { set: LoggedSet }) {
  return (
    <>
      <span className="set-value">
        {set.weightKg === 0 ? (
          "Eigengewicht"
        ) : (
          <>
            <strong>{number(set.weightKg)}</strong> kg
          </>
        )}
      </span>
      <span className="set-value">
        <strong>{set.reps}</strong> Wdh.
      </span>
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
      <ol className="history-sets">
        {session.sets.map((set, i) => (
          <li
            key={set.id}
            className={`set-row ${record && set.id === session.bestSet.id ? "best" : ""}`}
          >
            <span>{i + 1}</span>
            <SetValues set={set} />
          </li>
        ))}
      </ol>
      {session.volume > 0 && (
        <p className="muted small">Volumen: {volumeText(session.volume)}</p>
      )}
    </Card>
  );
}
export function SetForm({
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
      {existing && (
        <div className="exercise-heading">
          <GroupBadge group={exercise.muscleGroup} exerciseId={exercise.id} />
          <h2>{exercise.name}</h2>
        </div>
      )}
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

export function GroupBadge({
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

import { useState } from "react";
import { dateOf, number, shortDay } from "../../format";
import type { TrainingBar } from "../../engine/api";

// Plot area inside the 300 × 196 view box; the rest holds the labels.
const LEFT = 50,
  RIGHT = 290,
  TOP = 16,
  BOTTOM = 158;

export function LineChart({
  points,
  unit,
  trend,
}: {
  points: { day: string; value: number }[];
  unit: string;
  trend?: { start: number; end: number } | null;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  if (!points.length)
    return <p className="muted">Noch kein Verlauf vorhanden.</p>;
  const values = [
      ...points.map((p) => p.value),
      ...(trend ? [trend.start, trend.end] : []),
    ],
    low = Math.min(...values) - 1,
    high = Math.max(...values) + 1;
  const time = (day: string) => new Date(day.slice(0, 10)).getTime(),
    last = points.length - 1,
    start = time(points[0].day),
    end = time(points[last].day);
  const x = (i: number) =>
    end === start
      ? (LEFT + RIGHT) / 2
      : LEFT +
        6 +
        ((time(points[i].day) - start) / (end - start)) * (RIGHT - LEFT - 12);
  const y = (v: number) =>
    BOTTOM - 4 - ((v - low) / (high - low)) * (BOTTOM - TOP - 4);
  const chosen = selected === null ? null : points[selected];
  // Long histories would turn into a band of dots with overlapping touch areas.
  const dense = points.length > 40;
  return (
    <div className="chart">
      <svg viewBox="0 0 300 196" role="img" aria-label={`Verlauf in ${unit}`}>
        <path d={`M${LEFT} ${TOP}V${BOTTOM}H${RIGHT}`} className="chart-axis" />
        {[low, (low + high) / 2, high].map((v) => (
          <g key={v}>
            <path d={`M${LEFT} ${y(v)}H${RIGHT}`} className="chart-grid" />
            <text x={LEFT - 6} y={y(v) + 5} textAnchor="end">
              {number(v)}
            </text>
          </g>
        ))}
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
          className="chart-line"
        />
        {trend && (
          <path
            d={`M${x(0)} ${y(trend.start)}L${x(last)} ${y(trend.end)}`}
            className="chart-trend"
          />
        )}
        {dense && (
          <>
            {chosen && (
              <circle
                cx={x(selected!)}
                cy={y(chosen.value)}
                r="4"
                className="chart-dot"
              />
            )}
            <rect
              x={LEFT}
              y={TOP}
              width={RIGHT - LEFT}
              height={BOTTOM - TOP}
              fill="transparent"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect(),
                  at =
                    LEFT +
                    ((event.clientX - box.left) / box.width) * (RIGHT - LEFT);
                setSelected(
                  points.reduce(
                    (best, _, i) =>
                      Math.abs(x(i) - at) < Math.abs(x(best) - at) ? i : best,
                    0,
                  ),
                );
              }}
            />
          </>
        )}
        {!dense && points.map((p, i) => (
          <g key={p.day}>
            <circle cx={x(i)} cy={y(p.value)} r="4" className="chart-dot" />
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r="22"
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${shortDay(p.day)}: ${number(p.value)} ${unit}`}
              onClick={() => setSelected(i)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") setSelected(i);
              }}
            />
          </g>
        ))}
        {end === start ? (
          <text x={(LEFT + RIGHT) / 2} y="182" textAnchor="middle">
            {shortDay(points[0].day)}
          </text>
        ) : (
          <>
            <text x={LEFT} y="182">
              {shortDay(points[0].day)}
            </text>
            <text x={RIGHT} y="182" textAnchor="end">
              {shortDay(points[last].day)}
            </text>
          </>
        )}
      </svg>
      <p className="chart-caption">
        {chosen
          ? `${shortDay(chosen.day)} · ${number(chosen.value)} ${unit}`
          : dense
            ? "Verlauf antippen, um den Wert zu lesen"
            : "Punkt antippen, um den Wert zu lesen"}
      </p>
    </div>
  );
}

const barLabel = (start: string, unit: TrainingBar) =>
  unit === "year"
    ? start.slice(0, 4)
    : unit === "month"
      ? dateOf(start).toLocaleDateString("de-DE", { month: "short" })
      : shortDay(start);

const barDetail = (
  { start, perWeek }: { start: string; perWeek: number },
  unit: TrainingBar,
) =>
  unit === "week"
    ? `Woche ab ${shortDay(start)} · ${perWeek} ${perWeek === 1 ? "Training" : "Trainings"}`
    : `${
        unit === "year"
          ? start.slice(0, 4)
          : dateOf(start).toLocaleDateString("de-DE", {
              month: "long",
              year: "numeric",
            })
      } · Ø ${number(perWeek)} pro Woche`;

/** Training days per week; months and years show their weekly average. */
export function BarChart({
  bars,
  unit,
}: {
  bars: { start: string; perWeek: number }[];
  unit: TrainingBar;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const left = 26,
    max = Math.max(4, ...bars.map((bar) => Math.ceil(bar.perWeek))),
    slot = (RIGHT - left - 4) / bars.length,
    y = (value: number) => BOTTOM - (value / max) * (BOTTOM - TOP - 6),
    labelStep = Math.ceil(bars.length / 4),
    ticks = Array.from({ length: max + 1 }, (_, i) => i).filter(
      (tick) => max <= 4 || tick % 2 === 0,
    );
  return (
    <div className="chart">
      <svg
        viewBox="0 0 300 196"
        role="img"
        aria-label="Trainingstage pro Woche; Wochenziel 3"
      >
        <path d={`M${left} ${TOP}V${BOTTOM}H${RIGHT}`} className="chart-axis" />
        {ticks.map((tick) => (
          <text key={tick} x={left - 7} y={y(tick) + 5} textAnchor="end">
            {tick}
          </text>
        ))}
        {bars.map((bar, i) => {
          const at = left + 4 + i * slot;
          return (
            <g key={bar.start}>
              <rect
                x={at + slot * 0.15}
                y={y(bar.perWeek)}
                width={slot * 0.7}
                height={BOTTOM - y(bar.perWeek)}
                className={`chart-bar ${selected === i ? "chosen" : ""}`}
              />
              {i % labelStep === 0 && (
                <text x={at + slot / 2} y="182" textAnchor="middle">
                  {barLabel(bar.start, unit)}
                </text>
              )}
            </g>
          );
        })}
        <path d={`M${left} ${y(3)}H${RIGHT}`} className="chart-goal" />
        {bars.map((bar, i) => (
          <rect
            key={bar.start}
            x={left + 4 + i * slot}
            y={TOP}
            width={slot}
            height={BOTTOM - TOP}
            fill="transparent"
            onClick={() => setSelected(i)}
          />
        ))}
      </svg>
      <p className="chart-caption">
        {selected === null
          ? "Balken antippen, um den Wert zu lesen"
          : barDetail(bars[selected], unit)}
      </p>
    </div>
  );
}

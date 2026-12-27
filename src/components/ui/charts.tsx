import { useState } from "react";
import { number, shortDay } from "../../format";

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
  const start = new Date(points[0].day.slice(0, 10)).getTime(),
    end = new Date(points[points.length - 1].day.slice(0, 10)).getTime();
  const x = (i: number) =>
    end === start
      ? 166
      : 40 +
        ((new Date(points[i].day.slice(0, 10)).getTime() - start) /
          (end - start)) *
          252;
  const y = (v: number) => 126 - ((v - low) / (high - low)) * 106;
  const chosen = selected === null ? null : points[selected];
  // Long histories would turn into a band of dots with overlapping touch areas.
  const dense = points.length > 40;
  return (
    <div className="chart">
      <svg viewBox="0 0 320 166" role="img" aria-label={`Verlauf in ${unit}`}>
        <path d="M38 14V128H298" className="chart-axis" />
        {[low, (low + high) / 2, high].map((v) => (
          <g key={v}>
            <path d={`M38 ${y(v)}H298`} className="chart-grid" />
            <text x="32" y={y(v) + 4} textAnchor="end">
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
            d={`M${x(0)} ${y(trend.start)}L${x(points.length - 1)} ${y(trend.end)}`}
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
              x="38"
              y="8"
              width="260"
              height="124"
              fill="transparent"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect(),
                  at = 38 + ((event.clientX - box.left) / box.width) * 260;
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
        <text x="40" y="152">
          {shortDay(points[0].day)}
        </text>
        <text x="294" y="152" textAnchor="end">
          {shortDay(points[points.length - 1].day)}
        </text>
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
export function BarChart({
  values,
}: {
  values: { start: string; trainingDays: number }[];
}) {
  const max = Math.max(4, ...values.map((v) => v.trainingDays)),
    width = 260 / values.length;
  return (
    <svg
      className="chart"
      viewBox="0 0 320 172"
      role="img"
      aria-label="Trainingstage pro Woche; Wochenziel 3"
    >
      <path d="M30 12V136H300" className="chart-axis" />
      {[0, 1, 2, 3, 4].map((v) => (
        <text key={v} x="20" y={136 - (v / max) * 110 + 4}>
          {v}
        </text>
      ))}
      <path d={`M30 ${136 - (3 / max) * 110}H300`} className="chart-goal" />
      {values.map((v, i) => (
        <g key={v.start}>
          <rect
            x={38 + i * width}
            y={136 - (v.trainingDays / max) * 110}
            width={width * 0.58}
            height={(v.trainingDays / max) * 110}
            fill="#68412a"
          />
          <text
            x={38 + i * width + width * 0.29}
            y={128 - (v.trainingDays / max) * 110}
            textAnchor="middle"
          >
            {v.trainingDays || ""}
          </text>
          {(values.length <= 4 || i % 3 === 0) && (
            <text x={38 + i * width} y="157" fontSize="10">
              {shortDay(v.start)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

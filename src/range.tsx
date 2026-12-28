import { useState } from "react";
import { CalendarRange } from "lucide-react";
import { Input } from "./components/ui";
import { rangeStart, type Range } from "./history";

const options = [
  ["1m", "1 M", "1 Monat"],
  ["3m", "3 M", "3 Monate"],
  ["1y", "1 J", "1 Jahr"],
  ["5y", "5 J", "5 Jahre"],
  ["all", "Alles", "Alles"],
] as const;

/** Time range of a graph; `start` is null while the beginning is open. */
export function useRange(initial: Range, firstDay: string, today: string) {
  const [range, setRange] = useState(initial),
    [from, setFrom] = useState(firstDay),
    [to, setTo] = useState(today),
    custom = range === "custom",
    start = custom ? from || null : rangeStart(range, today),
    end = (custom && to) || today;
  return {
    range,
    from,
    to,
    today,
    start,
    end,
    key: `${start}-${end}`,
    contains: (day: string) =>
      (!start || day.slice(0, 10) >= start) && day.slice(0, 10) <= end,
    setFrom,
    setTo,
    select: (next: Range) => {
      // A custom range starts out as the one currently shown.
      if (next === "custom" && !custom) {
        setFrom(start ?? firstDay);
        setTo(end);
      }
      setRange(next);
    },
  };
}

export function RangePicker({ value }: { value: ReturnType<typeof useRange> }) {
  return (
    <div className="range">
      <div className="range-bar" role="group" aria-label="Zeitraum">
        {options.map(([range, label, name]) => (
          <button
            key={range}
            aria-label={name}
            aria-pressed={value.range === range}
            onClick={() => value.select(range)}
          >
            {label}
          </button>
        ))}
        <button
          aria-label="Eigener Zeitraum"
          aria-pressed={value.range === "custom"}
          onClick={() => value.select("custom")}
        >
          <CalendarRange size={20} />
        </button>
      </div>
      {value.range === "custom" && (
        <div className="date-range">
          <label>
            Von
            <Input
              type="date"
              value={value.from}
              max={value.to || value.today}
              onChange={(event) => value.setFrom(event.target.value)}
            />
          </label>
          <label>
            Bis
            <Input
              type="date"
              value={value.to}
              min={value.from}
              max={value.today}
              onChange={(event) => value.setTo(event.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  );
}

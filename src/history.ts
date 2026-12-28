export type Range = "1m" | "3m" | "1y" | "5y" | "all" | "custom";

const DAY = 86_400_000;
const time = (day: string) => Date.parse(day.slice(0, 10));

/** First day of a range ending today; null leaves the start open. */
export function rangeStart(range: Range, today: string): string | null {
  const months = { "1m": 1, "3m": 3, "1y": 12, "5y": 60, all: 0, custom: 0 }[range];
  if (!months) return null;
  const [year, month, day] = today.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  // 31 May minus three months is the last day of February, not early March.
  first.setUTCDate(Math.min(day, lastDay));
  return first.toISOString().slice(0, 10);
}

/** Least-squares line through values on their real dates; null below two days. */
export function linearTrend(points: { day: string; value: number }[]) {
  if (points.length < 2) return null;
  const origin = time(points[0].day),
    xs = points.map((point) => (time(point.day) - origin) / DAY),
    meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length,
    meanY = points.reduce((sum, point) => sum + point.value, 0) / xs.length,
    spread = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  if (!spread) return null;
  const slope =
      xs.reduce((sum, x, i) => sum + (x - meanX) * (points[i].value - meanY), 0) /
      spread,
    at = (x: number) => meanY + slope * (x - meanX);
  return {
    start: at(xs[0]),
    end: at(xs[xs.length - 1]),
    perMonth: slope * (365.25 / 12),
  };
}

import type { LoggedSet, MuscleGroup } from "./engine/api";
export const groups: Record<MuscleGroup, string> = {
  chest: "Brust",
  back: "Rücken",
  legs: "Beine",
  shoulders: "Schultern",
  arms: "Arme",
  core: "Rumpf",
};
export const groupKeys = Object.keys(groups) as MuscleGroup[];
export const number = (value: number) =>
  value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const dateOf = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00`);
export const shortDay = (day: string) =>
  dateOf(day).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: dateOf(day).getFullYear() === new Date().getFullYear() ? undefined : "2-digit",
  });
export const longDay = (day: string) =>
  dateOf(day).toLocaleDateString("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export const setText = (set: LoggedSet) =>
  set.weightKg === 0
    ? `${set.reps} Wdh. · Eigengewicht`
    : `${number(set.weightKg)} kg × ${set.reps}`;
export const volumeText = (kg: number) =>
  kg >= 1000 ? `${number(kg / 1000)} t` : `${number(kg)} kg`;
export const numeric = (value: string) => Number(value.replace(",", "."));

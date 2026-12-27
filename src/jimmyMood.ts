export type JimmyMood = "ready" | "proud" | "record" | "sleep";
export type JimmyState = { mood: JimmyMood; message: string };

export const weeklyGoal = 3;
const restAfterDays = 4;

/** Rest beats the weekly goal: long streaks earn a break instead of pressure. */
export function jimmyFor({
  sets,
  records,
  streak,
  trainingDays,
}: {
  sets: number;
  records: number;
  streak: number;
  trainingDays: number;
}): JimmyState {
  if (sets > 0 && records > 0)
    return { mood: "record", message: "Neuer Rekord. Kommt ins Buch." };
  if (sets > 0)
    return {
      mood: "proud",
      message:
        trainingDays >= weeklyGoal
          ? "Stark. Das Wochenziel steht."
          : "Stark. Das steht im Buch.",
    };
  if (streak >= restAfterDays)
    return {
      mood: "sleep",
      message: `${streak} Tage am Stück. Heute ist Pause.`,
    };
  if (trainingDays >= weeklyGoal)
    return { mood: "proud", message: "Wochenziel geschafft. Rest ist Bonus." };
  return { mood: "ready", message: "Ich steh hier nur rum. Und du?" };
}

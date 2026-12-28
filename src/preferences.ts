const PAGE_SOUND = "gymoire.pageSound";
const FEEDBACK_SOUND = "gymoire.feedbackSound";
const soundOverrides = new Map<string, boolean>();

// Device preferences stay out of the training data. Storage may be unavailable.
function readSound(key: string): boolean | undefined {
  const override = soundOverrides.get(key);
  if (override !== undefined) return override;
  try {
    const stored = localStorage.getItem(key);
    if (stored === "on" || stored === "off") return stored === "on";
  } catch {
    return undefined;
  }
}

function writeSound(key: string, enabled: boolean): void {
  soundOverrides.set(key, enabled);
  try {
    localStorage.setItem(key, enabled ? "on" : "off");
    soundOverrides.delete(key);
  } catch {
    // Keep the choice for this session when persistent storage is unavailable.
  }
}

export function pageSoundEnabled(): boolean {
  return readSound(PAGE_SOUND) ?? true;
}

export function feedbackSoundEnabled(): boolean {
  return readSound(FEEDBACK_SOUND) ?? pageSoundEnabled();
}

export function setPageSound(enabled: boolean): void {
  // An existing silent installation starts with both sound groups muted.
  if (readSound(FEEDBACK_SOUND) === undefined) setFeedbackSound(feedbackSoundEnabled());
  writeSound(PAGE_SOUND, enabled);
}

export function setFeedbackSound(enabled: boolean): void {
  writeSound(FEEDBACK_SOUND, enabled);
}

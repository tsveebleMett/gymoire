const PAGE_SOUND = "gymoire.pageSound";

// Device preferences stay out of the training data. Storage may be unavailable.
export function pageSoundEnabled(): boolean {
  try {
    return localStorage.getItem(PAGE_SOUND) !== "off";
  } catch {
    return true;
  }
}
export function setPageSound(enabled: boolean): void {
  try {
    localStorage.setItem(PAGE_SOUND, enabled ? "on" : "off");
  } catch {
    // The default applies again after a restart.
  }
}

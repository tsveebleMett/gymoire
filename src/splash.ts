const visibleMs = 1550;
const leaveMs = 220;

/** Shows face and name once per start; a tap skips the rest. */
export function dismissSplash() {
  const splash = document.getElementById("splash");
  if (!splash) return;
  const leave = () => {
    clearTimeout(timer);
    splash.classList.add("leaving");
    setTimeout(() => splash.remove(), leaveMs);
  };
  const timer = setTimeout(leave, Math.max(0, visibleMs - performance.now()));
  splash.addEventListener("pointerdown", leave, { once: true });
}

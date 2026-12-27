const visibleMs = 1700;
const leaveMs = 650;

/** Opens the book cover once per start; a tap opens it early. */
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

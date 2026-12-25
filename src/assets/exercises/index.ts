const iconModules = import.meta.glob<string>("./*.webp", {
  eager: true,
  import: "default",
});

const iconsById: Record<string, string> = Object.fromEntries(
  Object.entries(iconModules).map(([path, url]) => [
    path.replace(/^\.\//, "").replace(/\.webp$/, ""),
    url,
  ]),
);

export function exerciseIconUrl(id: string): string | undefined {
  return iconsById[id];
}

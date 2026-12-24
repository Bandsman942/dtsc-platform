import { readFileSync } from "node:fs";

/**
 * What the shared components look like today, in one place for every test.
 * A design change edits the component, this contract and docs/DTSC_FRONTEND_DESIGN_SYSTEM.md together:
 * no other test repeats these classes, and none is removed or loosened.
 */
export const DESIGN = Object.freeze({
  focusRing: "focus-visible:ring-2 focus-visible:ring-dtsc-focus",
  headerSurface: "bg-dtsc-surface px-3.5 py-3",
  headerTitle: "text-title text-dtsc-ink",
  workspaceRhythm: "space-y-6 sm:space-y-7",
  workspaceRhythmCompact: "space-y-3 sm:space-y-4",
  contentRhythm: "space-y-6 sm:space-y-8",
  contentRhythmCompact: "space-y-4 sm:space-y-5",
  sectionTitle: "text-heading text-dtsc-ink",
  sectionPadding: "gap-4 px-4 py-4 sm:px-5 sm:py-5",
  sectionPaddingCompact: "gap-2 px-3 py-3 sm:px-4 sm:py-3",
  toolbarSurface: "rounded-2xl bg-dtsc-page/70",
  toolbarPadding: "p-3.5 sm:p-4",
  toolbarPaddingCompact: "p-2.5 sm:p-3",
  listTitle: "text-body font-semibold text-dtsc-ink",
  detailTitle: "text-body font-semibold text-dtsc-ink",
  metricValue: "text-title tabular-nums text-dtsc-ink",
  statusBadge: "rounded-full border text-caption font-semibold",
  emptyState: "border-dashed bg-dtsc-page/35",
  listControls: "rounded-xl bg-dtsc-page/55",
  dialogHeader: "border-b border-dtsc-border bg-dtsc-surface",
  dialogPanel: "rounded-sheet shadow-sheet",
  mainAction: "bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover",
  field: "rounded-control border bg-dtsc-surface",
  panel: "rounded-2xl border border-dtsc-border bg-dtsc-surface",
  compactTable: "text-[12px] sm:text-[13px]",
  fieldHelp: "break-words text-sm leading-6 text-dtsc-muted",
  requiredMark: "text-red-700 dark:text-red-300",
  mobileNavigation: "bg-dtsc-surface border-dtsc-border",
  mobileHeaderControl: "h-11 w-11 shrink-0 rounded-control",
});

/** The vertical coloured rail of Design 2.0. Size and space carry the hierarchy instead. */
export const RETIRED_RAIL = /border-l-\[3px\]/;

/** True when one class string of the source holds every expected class, in any order. */
export function hasClasses(source, classes) {
  const expected = classes.split(" ");
  return [...source.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)].some((match) => {
    const found = new Set((match[1] ?? match[2] ?? match[3]).split(/\s+/));
    return expected.every((name) => found.has(name));
  });
}

/** Every rule of a sheet, with the at-rules around it. */
export function cssRules(css) {
  const rules = [];
  const parents = [];
  let start = 0;
  // `@source "…/*.js"` holds a comment opening: these lines go first.
  const text = css.replace(/^@(?:import|source) [^;]*;/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === ";") { if (!parents.some((parent) => !parent.head.startsWith("@"))) start = index + 1; continue; }
    if (text[index] === "{") {
      parents.push({ head: text.slice(start, index).trim(), body: index + 1 });
      start = index + 1;
    } else if (text[index] === "}") {
      const { head, body } = parents.pop();
      if (!head.startsWith("@")) rules.push({ selector: head, body: text.slice(body, index), parents: parents.map((parent) => parent.head) });
      start = index + 1;
    }
  }
  return rules;
}

/** The delivered value of a DTSC role. `.dark` only repeats what changes, and a role can point to another one. */
export function designColor(name, theme = "light") {
  const rules = cssRules(readFileSync(new URL("../../app/design-system.css", import.meta.url), "utf8")).filter((rule) => !rule.parents.length);
  const declared = (selector) => rules.filter((rule) => rule.selector === selector)
    .map((rule) => rule.body.match(new RegExp(`--dtsc-${name}:\\s*([^;]+);`))?.[1].trim()).filter(Boolean).at(-1);
  const value = (theme === "dark" && declared(".dark")) || declared(":root");
  const target = value?.match(/^var\(--dtsc-([a-z-]+)\)$/)?.[1];
  return target ? designColor(target, theme) : value;
}

/** WCAG contrast between two `#rrggbb` colours. */
export function contrast(first, second) {
  const [high, low] = [first, second].map((hex) => {
    const [red, green, blue] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05;
  }).sort((one, two) => two - one);
  return high / low;
}

/** The same colour as a browser reports it: `rgb(0, 43, 91)`. */
export function designRgb(name, theme = "light") {
  const hex = designColor(name, theme)?.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!hex) throw new Error(`dtsc-${name} has no hexadecimal value`);
  return `rgb(${hex.slice(1).map((part) => Number.parseInt(part, 16)).join(", ")})`;
}

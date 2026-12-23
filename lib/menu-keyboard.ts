/**
 * Item to focus in a `role="menu"` for a pressed key, or null when the key is not a move.
 * Arrows wrap around, Home and End jump, a letter goes to the next item that starts with it.
 */
export function nextMenuIndex(key: string, current: number, labels: readonly string[]): number | null {
  if (!labels.length) return null;
  if (key === "ArrowDown") return (current + 1) % labels.length;
  if (key === "ArrowUp") return current <= 0 ? labels.length - 1 : current - 1;
  if (key === "Home") return 0;
  if (key === "End") return labels.length - 1;
  if (key.length !== 1 || key === " ") return null;
  const letter = normalize(key);
  for (let step = 1; step <= labels.length; step += 1) {
    const index = (Math.max(current, -1) + step) % labels.length;
    if (normalize(labels[index]).startsWith(letter)) return index;
  }
  return null;
}

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Moves the focus inside an open menu. Returns true when the key was used. */
export function moveMenuFocus(event: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; preventDefault: () => void }, menu: HTMLElement | null): boolean {
  if (!menu || event.altKey || event.ctrlKey || event.metaKey) return false;
  const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter((item) => item.getClientRects().length > 0);
  const active = items.indexOf(document.activeElement as HTMLElement);
  if (event.key === " " && items[active]?.matches("a[href]")) {
    // A link only answers to Enter by itself; in a menu, Space must work too.
    event.preventDefault();
    items[active].click();
    return true;
  }
  const next = nextMenuIndex(event.key, active, items.map((item) => item.textContent || ""));
  if (next === null) return false;
  event.preventDefault();
  items[next].focus({ preventScroll: true });
  items[next].scrollIntoView({ block: "nearest" });
  return true;
}

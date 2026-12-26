"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SLOT = "console-primary-action";

/** Place of the main action in the header of a section. */
export function ConsolePrimaryActionSlot() {
  return <div id={SLOT} className="empty:hidden" />;
}

/** The main action of the open view, shown in the header while its panel keeps its state and its form. */
export function ConsolePrimaryAction({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(SLOT)), []);
  return slot ? createPortal(children, slot) : null;
}

"use client";

import { useCallback, useEffect, useReducer, useRef, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import {
  CLOSED_DISCLOSURE,
  HOVER_CLOSE_DELAY_MS,
  HOVER_OPEN_DELAY_MS,
  HOVER_SWITCH_DELAY_MS,
  nextDisclosureState,
} from "@/lib/navigation-disclosure";

const TRIGGER = "[data-navigation-trigger]";

/** Mouse, touch and keyboard behaviour of the desktop navigation (WAI-ARIA disclosure navigation). */
export function useNavigationDisclosure() {
  const [state, dispatch] = useReducer(nextDisclosureState, CLOSED_DISCLOSURE);
  const rootRef = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const dismiss = useCallback(() => {
    cancelTimer();
    dispatch({ type: "dismiss" });
  }, [cancelTimer]);

  useEffect(() => cancelTimer, [cancelTimer]);
  useEffect(() => {
    if (!state.key) return;
    function onPointerDown(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) dismiss();
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      const root = rootRef.current;
      if (root?.contains(document.activeElement)) root.querySelector<HTMLElement>(`${TRIGGER}[aria-expanded="true"]`)?.focus({ preventScroll: true });
      dismiss();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dismiss, state.key]);

  function enterItem(event: PointerEvent<HTMLElement>, key: string) {
    if (event.pointerType !== "mouse") return;
    cancelTimer();
    if (state.pinned || state.key === key) return;
    timer.current = setTimeout(() => dispatch({ type: "hover", key }), state.key ? HOVER_SWITCH_DELAY_MS : HOVER_OPEN_DELAY_MS);
  }
  function leaveItem(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse") return;
    cancelTimer();
    if (state.key && !state.pinned) timer.current = setTimeout(() => dispatch({ type: "leave" }), HOVER_CLOSE_DELAY_MS);
  }
  /** Focus never opens a menu; it closes the menu that it leaves. */
  function blurItem(event: FocusEvent<HTMLElement>, key: string) {
    if (state.key === key && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) dismiss();
  }
  function press(key: string) {
    cancelTimer();
    dispatch({ type: "press", key });
  }

  function keyDownItem(event: KeyboardEvent<HTMLElement>, key: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const item = event.currentTarget;
    const active = document.activeElement as HTMLElement;
    const onTrigger = active.matches(TRIGGER);
    const links = () => Array.from(item.querySelectorAll<HTMLElement>("a[href]"));
    let group: HTMLElement[];
    let index: number;
    if (onTrigger && event.key === "ArrowDown") {
      cancelTimer();
      // The panel must be displayed before it can receive focus.
      flushSync(() => dispatch({ type: "open", key }));
      group = links();
      index = 0;
    } else {
      group = onTrigger ? Array.from(rootRef.current?.querySelectorAll<HTMLElement>(TRIGGER) || []) : links();
      const current = group.indexOf(active);
      const [next, previous] = onTrigger ? ["ArrowRight", "ArrowLeft"] : ["ArrowDown", "ArrowUp"];
      if (event.key === next) index = (current + 1) % group.length;
      else if (event.key === previous) index = (current - 1 + group.length) % group.length;
      else if (event.key === "Home") index = 0;
      else if (event.key === "End") index = group.length - 1;
      else return;
    }
    event.preventDefault();
    group[index]?.focus({ preventScroll: true });
  }

  return { rootRef, openKey: state.key, dismiss, press, enterItem, leaveItem, blurItem, keyDownItem };
}

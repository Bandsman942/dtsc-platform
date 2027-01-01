"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isTopmostModal } from "@/lib/client-focus-management";

/** « stay »: the surface asks a question first, and keeps its place meanwhile. */
type Closing = void | "stay";
type OpenSurface = { element: RefObject<HTMLElement | null>; close: () => Closing };

/**
 * One history entry per open full-screen surface, so the browser Back button closes the surface on top first.
 * The open surfaces are the reference: `reconcile` adds or removes entries until the history matches them.
 */
const surfaces: OpenSurface[] = [];
let entryDepth = 0;
let entryUrl = "";
let timer: ReturnType<typeof setTimeout> | undefined;

function depthOf(state: unknown) {
  const depth = (state as { dtscSurfaceDepth?: unknown } | null)?.dtscSurfaceDepth;
  return typeof depth === "number" ? depth : 0;
}

function reconcile() {
  if (window.location.href !== entryUrl) {
    // A navigation already replaced the page address: its entries are not ours to remove.
    entryUrl = window.location.href;
    entryDepth = depthOf(window.history.state);
  }
  if (surfaces.length < entryDepth) {
    const extra = entryDepth - surfaces.length;
    entryDepth = surfaces.length;
    window.history.go(-extra);
    return;
  }
  if (surfaces.length > entryDepth && entryDepth > 0) {
    // router.refresh() rewrites the current entry without our marker; restore it before stacking another one.
    window.history.replaceState({ dtscSurfaceDepth: entryDepth }, "");
  }
  while (surfaces.length > entryDepth) {
    entryDepth += 1;
    // No spread of history.state: Next.js adds its own router state to each entry.
    window.history.pushState({ dtscSurfaceDepth: entryDepth }, "");
  }
}

function schedule(delay = 0) {
  clearTimeout(timer);
  timer = setTimeout(reconcile, delay);
}

function onPopState(event: PopStateEvent) {
  entryDepth = depthOf(event.state);
  entryUrl = window.location.href;
  if (surfaces.length <= entryDepth) return;
  const top = surfaces[surfaces.length - 1];
  // A dialog above the surface may hold an unsaved input: keep everything open.
  if (!isTopmostModal(top.element.current)) return schedule();
  const answers = surfaces.slice(entryDepth).reverse().map((surface) => surface.close());
  // Given back at once: a second Back during the question must not leave the page.
  if (answers.includes("stay")) return reconcile();
  // A surface that refuses to close gets its history entry back.
  schedule(150);
}

export function useSurfaceHistory(open: boolean, element: RefObject<HTMLElement | null>, onClose: () => Closing) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const surface: OpenSurface = { element, close: () => closeRef.current() };
    if (!surfaces.length) {
      entryUrl = window.location.href;
      entryDepth = depthOf(window.history.state);
      window.addEventListener("popstate", onPopState);
    }
    surfaces.push(surface);
    schedule();
    return () => {
      surfaces.splice(surfaces.indexOf(surface), 1);
      if (!surfaces.length) window.removeEventListener("popstate", onPopState);
      schedule();
    };
  }, [element, open]);
}

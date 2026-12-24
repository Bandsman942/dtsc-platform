"use client";

import { useEffect, type RefObject } from "react";

/**
 * Shares how far the writing area reaches above the end of the workspace, so that the quick actions rest above it
 * and never cover a field or its Send button. The area grows with the message, the notices, the zoom and the language.
 */
export function useComposerClearance(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    const workspace = node?.closest<HTMLElement>(".dtsc-private-main");
    if (!node || !workspace) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      const reach = workspace.getBoundingClientRect().bottom - node.getBoundingClientRect().top;
      root.style.setProperty("--dtsc-composer-reach", `${Math.max(0, Math.ceil(reach))}px`);
    });
    // The message list takes the remaining height: it resizes whenever something appears around the writing area.
    for (const element of [node, workspace, ...(node.parentElement?.children ?? [])]) observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--dtsc-composer-reach");
    };
  }, [ref]);
}

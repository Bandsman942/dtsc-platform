"use client";

import { useCallback, useState } from "react";

/** Only in-memory, per mounted workspace and conversation. No browser storage
 * of potentially confidential prompts. The server remains authoritative for
 * sent messages. */
export function useScopedAssistantDraft(scope: string) {
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(() => new Map());
  const value = drafts.get(scope) || "";
  const setValue = useCallback((next: string) => {
    setDrafts(current => {
      if ((current.get(scope) || "") === next) return current;
      const updated = new Map(current);
      updated.delete(scope);
      if (next) updated.set(scope, next);
      return updated;
    });
  }, [scope]);
  return [value, setValue] as const;
}

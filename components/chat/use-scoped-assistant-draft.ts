"use client";

import { useCallback, useState } from "react";

/** Only in-memory, per mounted workspace and conversation. No browser storage
 * of potentially confidential prompts. The server remains authoritative for
 * sent messages. */
export function useScopedAssistantDraft(scope: string) {
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(() => new Map());
  const value = drafts.get(scope) || "";
  const setDraftForScope = useCallback((targetScope: string, next: string) => {
    setDrafts(current => {
      if ((current.get(targetScope) || "") === next) return current;
      const updated = new Map(current);
      updated.delete(targetScope);
      if (next) updated.set(targetScope, next);
      return updated;
    });
  }, []);
  const setValue = useCallback((next: string) => setDraftForScope(scope, next), [scope, setDraftForScope]);
  return [value, setValue, setDraftForScope] as const;
}

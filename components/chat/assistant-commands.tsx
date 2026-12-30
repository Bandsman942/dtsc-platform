"use client";

import { useCallback, useRef, useState } from "react";
import { assistantLengthOptions, assistantStyleOptions, type AssistantCommand } from "@/components/chat/assistant-conversation-ui";
import { ASSISTANT_MEMORY_ENDPOINT, ASSISTANT_SHARED_MEMORY_ENDPOINT, type MemoryNote, type MemoryScope } from "@/lib/ai/assistant-memory-contract";
import { translate } from "@/lib/i18n";

type Toggle = { key: string; label: string; active?: boolean; disabled?: boolean; onSelect: () => void };
export type MemoryTemplate = { key: string; label: string; content: string };

/**
 * Memory notes offered as text templates in the « / » menu (lot 8 3/4). They are read only when
 * the menu opens, with the same endpoints as the memory dialog, and are never sent by themselves.
 */
export function useAssistantMemoryTemplates(scope: MemoryScope, locale: string) {
  const [templates, setTemplates] = useState<MemoryTemplate[]>([]);
  const loading = useRef(false);
  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const t = (key: string) => translate(locale, "aiHarness." + key);
    try {
      const [own, shared] = await Promise.all([
        fetch(`${ASSISTANT_MEMORY_ENDPOINT}&scope=${scope}`, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
        fetch(ASSISTANT_SHARED_MEMORY_ENDPOINT, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
      ]) as Array<{ note?: MemoryNote | null } | null>;
      setTemplates([
        ...(own?.note?.content?.trim() ? [{ key: "memory", label: t("commandMemory"), content: own.note.content }] : []),
        ...(shared?.note?.content?.trim() ? [{ key: "shared-memory", label: t("commandSharedMemory"), content: shared.note.content }] : []),
      ]);
    } finally { loading.current = false; }
  }, [scope, locale]);
  return { templates, load };
}

/** The commands of both assistants, grouped as the design notebook lists them: modes, sources, style and length, memory. */
export function buildAssistantCommands(input: {
  locale: string;
  modes: Toggle[];
  sources: Toggle[];
  style: { value: string | null; disabled?: boolean; onSelect: (value: string) => void };
  length: { value: string | null; disabled?: boolean; onSelect: (value: string) => void };
  memory: MemoryTemplate[];
  memoryDisabled?: boolean;
  onInsert: (text: string) => void;
}): AssistantCommand[] {
  const t = (key: string) => translate(input.locale, "aiHarness." + key);
  return [
    ...input.modes.map((mode) => ({ ...mode, group: "modes" as const })),
    ...input.sources.map((source) => ({ ...source, group: "sources" as const })),
    ...assistantStyleOptions(input.locale).map((option) => ({ key: "style-" + option.value, group: "style" as const, label: t("commandStyle").replace("{label}", option.label), active: input.style.value === option.value, disabled: input.style.disabled, onSelect: () => input.style.onSelect(option.value) })),
    ...assistantLengthOptions(input.locale).map((option) => ({ key: "length-" + option.value, group: "style" as const, label: t("commandLength").replace("{label}", option.label), active: input.length.value === option.value, disabled: input.length.disabled, onSelect: () => input.length.onSelect(option.value) })),
    ...input.memory.map((template) => ({ key: template.key, group: "memory" as const, label: template.label, description: template.content.slice(0, 80), disabled: input.memoryDisabled, keepsInput: true, onSelect: () => input.onInsert(template.content) })),
  ];
}

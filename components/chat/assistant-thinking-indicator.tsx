import { translate } from "@/lib/i18n";

/** Visible, indeterminate request activity — never a model's private reasoning or a progress percentage. */
export function AssistantThinkingIndicator({ locale }: { locale: string }) {
  return (
    <div data-assistant-thinking role="status" aria-live="polite" aria-atomic="true" className="flex min-h-8 min-w-0 max-w-full items-center gap-2 text-sm font-medium leading-5 text-dtsc-ink">
      <span aria-hidden="true" className="inline-flex h-5 shrink-0 items-center gap-1 text-cyan-700 dark:text-cyan-300">
        <span data-thinking-dot className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:-600ms]" />
        <span data-thinking-dot className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:-300ms]" />
        <span data-thinking-dot className="h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse" />
      </span>
      <span className="min-w-0 break-words">{translate(locale, "assistantRich.thinking")}</span>
    </div>
  );
}

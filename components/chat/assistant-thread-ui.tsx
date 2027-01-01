"use client";

import { CheckCircle2, ChevronRight, Loader2, PencilLine, ShieldCheck, X, XCircle } from "lucide-react";
import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { AssistantStep } from "@/lib/ai/assistant-steps";

const t = (locale: string | null | undefined, key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);

/**
 * The thread of an assistant conversation. It is a log, but nothing is read
 * word by word: a separate polite region says when a response starts and ends.
 */
export const AssistantThreadLog = forwardRef<HTMLDivElement, {
  locale?: string | null;
  responding?: boolean;
  className?: string;
  children: ReactNode;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
} & Record<`data-${string}`, string | boolean | undefined>>(function AssistantThreadLog({ locale, responding = false, className, children, onScroll, ...data }, ref) {
  const [announcement, setAnnouncement] = useState("");
  const previous = useRef(responding);
  useEffect(() => {
    if (responding === previous.current) return;
    previous.current = responding;
    setAnnouncement(t(locale, responding ? "responding" : "responded"));
  }, [locale, responding]);
  return (
    <div ref={ref} {...data} role="log" aria-live="off" aria-label={t(locale, "thread")} onScroll={onScroll} className={className}>
      {children}
      <p data-assistant-thread-status role="status" aria-live="polite" className="sr-only">{announcement}</p>
    </div>
  );
});

/** An icon action under a message: always 44 px and always named. */
export function AssistantMessageAction({ label, pressed, tone = "neutral", className, children, ...props }: {
  label: string;
  pressed?: boolean;
  tone?: "neutral" | "negative";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label">) {
  return (
    <button
      type="button"
      data-assistant-message-action
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-dtsc-muted transition-colors hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4",
        pressed && (tone === "negative" ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-selected text-dtsc-ink"),
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** An active context of the conversation, with a named way to remove it. */
export function ContextChip({ label, onRemove, removeDisabled, locale, icon, className }: {
  label: string;
  onRemove?: () => void;
  removeDisabled?: boolean;
  locale?: string | null;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <span data-assistant-context-chip className={cn("inline-flex min-h-11 max-w-full shrink-0 items-center gap-1 rounded-full border border-dtsc-border bg-dtsc-soft pl-3 text-meta font-medium text-dtsc-ink", !onRemove && "pr-3", className)}>
      {icon ? <span aria-hidden="true" className="shrink-0 text-dtsc-muted [&_svg]:h-4 [&_svg]:w-4">{icon}</span> : null}
      <span className="truncate">{label}</span>
      {onRemove ? (
        <button type="button" disabled={removeDisabled} onClick={onRemove} aria-label={t(locale, "removeContext").replace("{label}", label)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-dtsc-muted hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed disabled:opacity-50">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : null}
    </span>
  );
}

/** One tool call in the thread: a collapsible line named by what it did. */
export function ToolCallRow({ label, status, tone = "neutral", icon, children, defaultOpen = false, className }: {
  label: ReactNode;
  status: string;
  tone?: StatusBadgeTone;
  icon?: ReactNode;
  children?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const content = (
    <>
      {icon ? <span aria-hidden="true" className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <StatusBadge tone={tone}>{status}</StatusBadge>
    </>
  );
  if (!children) {
    return <div data-assistant-tool-call className={cn("flex min-h-11 min-w-0 items-center gap-2 px-1 text-meta text-dtsc-muted", className)}>{content}</div>;
  }
  return (
    <details data-assistant-tool-call open={defaultOpen || undefined} className={cn("group/tool min-w-0 text-meta text-dtsc-muted", className)}>
      <summary className="flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-2 rounded-control px-1 hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-open/tool:rotate-90 motion-reduce:transition-none" />
        {content}
      </summary>
      <div className="mt-1 min-w-0 overflow-x-auto rounded-control bg-dtsc-soft p-3 font-mono text-caption text-dtsc-ink [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}

const STEP_LABEL_KEYS: Record<AssistantStep["kind"], string> = {
  ATTACHMENTS: "stepAttachments",
  TIME: "stepTime",
  WEB: "stepWeb",
  NEWS: "stepNews",
  DOCUMENTS: "stepDocuments",
  SOURCES: "stepSources",
  BUSINESS_TOOLS: "stepBusinessTools",
  AGENT_MODEL: "stepAgentModel",
  AGENT_TOOL: "stepAgentTool",
  AGENT_APPROVAL: "stepAgentApproval",
  MODEL_REPLACED: "stepModelReplaced",
  AGENT_PLAN: "stepAgentPlan",
  AGENT_QUESTION: "stepAgentQuestion",
};

/** What a step did, in words: « Heure certifiée », « 3 sources lues », « Lecture d’un outil autorisé ». */
export function assistantStepLabel(step: AssistantStep, locale?: string | null) {
  const key = STEP_LABEL_KEYS[step.kind] + (typeof step.count === "number" && step.count === 1 ? "One" : "");
  return translate(locale === "en" ? "en" : "fr", "aiHarness." + key).replace("{count}", String(step.count ?? 0));
}

/**
 * The steps of an answer, at its head (lot 8 2/4): open while the answer is being written,
 * folded once it ends with its summary « N étapes ». Never the model's private reasoning.
 */
export function AssistantStepsBlock({ locale, steps, live = false, onViewDetail }: {
  locale?: string | null;
  steps: AssistantStep[];
  live?: boolean;
  onViewDetail?: () => void;
}) {
  const [open, setOpen] = useState(live);
  const wasLive = useRef(live);
  const regionId = useId();
  useEffect(() => {
    if (live) setOpen(true);
    else if (wasLive.current) setOpen(false);
    wasLive.current = live;
  }, [live]);
  if (!steps.length) return null;
  const t = (key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);
  const summary = steps.length === 1 ? t("stepsCountOne") : t("stepsCount").replace("{count}", String(steps.length));
  return (
    <div data-assistant-steps className="mb-2 min-w-0">
      <button type="button" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((value) => !value)} className="inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-meta font-semibold text-dtsc-muted hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        <ChevronRight aria-hidden="true" className={cn("h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
        <span>{summary}</span>
      </button>
      <div id={regionId} hidden={!open} data-assistant-steps-list className="grid min-w-0 gap-0.5 border-l border-dtsc-border pl-3">
        {steps.map((step, index) => <ToolCallRow key={`${step.kind}-${index}`} label={assistantStepLabel(step, locale)} status={t(step.status === "failed" ? "toolFailed" : step.status === "running" ? "toolRunning" : "toolDone")} tone={step.status === "failed" ? "danger" : step.status === "running" ? "info" : "success"} />)}
        {onViewDetail ? <button type="button" data-assistant-steps-detail onClick={onViewDetail} className="inline-flex min-h-11 items-center rounded-control px-1 text-left text-meta font-semibold text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("viewDetail")}</button> : null}
      </div>
    </div>
  );
}

export type ApprovalPreviewField = { label: string; value: string; long?: boolean };

/**
 * A sensitive action waiting in the thread. Approve is never the default
 * button of the Enter key, and an incomplete preview cannot be approved.
 */
export function ApprovalCard({ locale, title, fields, table, consequence, note, incompleteReason, busy, onApprove, onReject, onEdit, editing = false, approveLabel, children }: {
  locale?: string | null;
  title: string;
  fields: ApprovalPreviewField[];
  /** Rows of an import, shown in full before approval (lot 9 1/5). */
  table?: { caption: string; columns: string[]; rows: string[][] } | null;
  consequence: string;
  note?: ReactNode;
  incompleteReason?: string | null;
  busy?: boolean;
  onApprove: () => void;
  onReject: () => void;
  /** « Modifier »: opens the fields of the preview; saving creates a new confirmation. */
  onEdit?: (() => void) | null;
  /** While the fields are open, the form in `children` replaces the decision buttons. */
  editing?: boolean;
  approveLabel?: string;
  children?: ReactNode;
}) {
  return (
    <section data-assistant-approval-card tabIndex={-1} aria-label={title} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-dtsc-warning" />
        <StatusBadge tone="warning">{t(locale, "toApprove")}</StatusBadge>
      </div>
      <h3 className="mt-2 text-heading text-dtsc-ink [overflow-wrap:anywhere]">{title}</h3>
      {note ? <div className="mt-1 text-meta text-dtsc-muted">{note}</div> : null}
      {fields.length && !editing ? (
        <dl data-assistant-approval-preview className="mt-3 grid max-h-80 min-w-0 gap-2 overflow-y-auto overscroll-contain rounded-control bg-dtsc-soft p-3 text-body text-dtsc-ink">
          {fields.map((field) => (
            <div key={field.label} className="min-w-0">
              <dt className="text-meta font-semibold text-dtsc-muted">{field.label}</dt>
              <dd className={cn("min-w-0 [overflow-wrap:anywhere]", field.long && "whitespace-pre-wrap")} aria-label={field.long ? t(locale, "fullText") : undefined}>{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {table && table.rows.length && !editing ? (
        <div data-assistant-approval-table className="mt-3 max-h-80 min-w-0 overflow-auto overscroll-contain rounded-control bg-dtsc-soft">
          <table className="w-full min-w-max border-collapse text-left text-meta text-dtsc-ink">
            <caption className="sr-only">{table.caption}</caption>
            <thead><tr>{table.columns.map((column, index) => <th key={index} scope="col" className="border-b border-dtsc-border px-3 py-2 font-semibold text-dtsc-muted">{column}</th>)}</tr></thead>
            <tbody>{table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, index) => <td key={index} className="border-b border-dtsc-border px-3 py-2 align-top [overflow-wrap:anywhere]">{value}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {children}
      {incompleteReason ? <p role="alert" className="mt-3 text-meta text-dtsc-danger">{incompleteReason}</p> : null}
      {editing ? null : <>
      <p className="mt-3 text-meta text-dtsc-muted">{consequence}</p>
      <p className="mt-1 text-meta text-dtsc-muted">{t(locale, "typedYes")}</p>
      <div className="mt-3 grid gap-2 sm:flex sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onReject}>
          <XCircle aria-hidden="true" />{t(locale, "reject")}
        </Button>
        {onEdit ? <Button type="button" variant="outline" disabled={busy} onClick={onEdit} data-assistant-approval-edit>
          <PencilLine aria-hidden="true" />{t(locale, "edit")}
        </Button> : null}
        <Button type="button" disabled={busy || Boolean(incompleteReason)} onClick={onApprove} className={cn(busy && "cursor-wait")}>
          {busy ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <CheckCircle2 aria-hidden="true" />}{approveLabel || t(locale, "approve")}
        </Button>
      </div>
      </>}
    </section>
  );
}

/** What an approval card leaves in the thread once the person has chosen. */
export function ApprovalOutcomeRow({ locale, title, outcome, at }: { locale?: string | null; title: string; outcome: "approved" | "rejected"; at: Date }) {
  const time = new Intl.DateTimeFormat(locale === "en" ? "en" : "fr", { hour: "2-digit", minute: "2-digit" }).format(at);
  return (
    <ToolCallRow label={title} tone={outcome === "approved" ? "success" : "neutral"}
      icon={outcome === "approved" ? <CheckCircle2 className="text-dtsc-success" /> : <XCircle />}
      status={outcome === "approved" ? t(locale, "approvedAt").replace("{time}", time) : t(locale, "rejected")} />
  );
}

/** The reminder in the thread header that leads to the waiting approvals. */
export function PendingApprovalsLink({ locale, count, targetId }: { locale?: string | null; count: number; targetId: string }) {
  if (!count) return null;
  const label = t(locale, count > 1 ? "pendingApprovalsMany" : "pendingApprovals").replace("{count}", String(count));
  return (
    <a href={"#" + targetId} data-assistant-pending-approvals-link onClick={(event) => {
      const target = document.getElementById(targetId);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      target.querySelector<HTMLElement>("[data-assistant-approval-card]")?.focus({ preventScroll: true });
    }} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control px-2 text-meta font-semibold text-dtsc-warning hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      <ShieldCheck aria-hidden="true" className="h-4 w-4" />{label}
    </a>
  );
}

const NO_CHOICE = "__none__";

/** A choice in an assistant form, drawn with the shared selector. */
export function AssistantChoiceField({ name, label, defaultValue = "", options, placeholder, emptyLabel, required }: {
  name: string;
  label: string;
  defaultValue?: string | null;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  /** Offers « none » as a choice, sent as an empty value. */
  emptyLabel?: string;
  required?: boolean;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue || "");
  return (
    <div className="grid min-w-0 gap-1">
      <span id={id} className="text-meta font-semibold text-dtsc-ink">{label}</span>
      {emptyLabel ? <input type="hidden" name={name} value={value} /> : null}
      <Select name={emptyLabel ? undefined : name} required={required} value={value || (emptyLabel ? NO_CHOICE : "")} onValueChange={(next) => setValue(next === NO_CHOICE ? "" : next)}>
        <SelectTrigger aria-labelledby={id} className="min-h-11 w-full min-w-0 max-w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
          {emptyLabel ? <SelectItem value={NO_CHOICE}>{emptyLabel}</SelectItem> : null}
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

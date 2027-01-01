"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApprovalCard, ApprovalOutcomeRow, type ApprovalPreviewField } from "@/components/chat/assistant-thread-ui";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  isPreviewedConfirmationTool,
  type ConfirmationEditField,
  type ConfirmationFieldCode,
  type ConfirmationPreview,
} from "@/lib/ai/tools/confirmation-preview-contract";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

/** The approvals of both assistants share one poll, one card and one outcome. */
const POLL_INTERVAL_MS = 5_000;

export type PendingConfirmation = {
  id: string;
  conversationId: string | null;
  turnId: string | null;
  toolCode: string;
  expiresAt: string;
  createdAt: string;
  /** Built by the server from the stored arguments (lot 9 1/5); null when it cannot be shown in full. */
  preview?: ConfirmationPreview | null;
};

type ToolExecutionResult = {
  ok?: boolean;
  status?: string;
  result?: Record<string, unknown> | null;
  error?: string;
  reasonCode?: string;
};

type Outcome = { id: string; title: string; outcome: "approved" | "rejected"; at: Date };

const TITLE_KEYS: Record<string, string> = {
  SUPPORT_TICKET_CREATE: "ticketTitle",
  DTSC_CONTACT_EMAIL_SEND: "emailTitle",
  ERP_MANUFACTURING_ORDER_SUBMIT: "manufacturingSubmitTitle",
  ERP_TAILORING_FITTING_COMPLETE: "fittingCompleteTitle",
  ERP_TAILORING_ALTERATION_UPDATE: "alterationUpdateTitle",
  ERP_TAILORING_FINISHING_UPDATE: "finishingUpdateTitle",
  ENTERPRISE_FORM_BATCH_IMPORT: "formImportTitle",
};

/** The label of a preview field; the first three keep the keys of the lots 7 and 8. */
function fieldLabel(code: ConfirmationFieldCode, t: (key: string) => string) {
  if (code === "subject" || code === "priority" || code === "message") return t(code);
  return t("field" + code.charAt(0).toUpperCase() + code.slice(1));
}

function runIdFromTurnId(turnId?: string | null) {
  if (!turnId) return null;
  const candidate = turnId.split(":")[0]?.trim();
  return candidate || null;
}

async function consumeTextStream(response: Response) {
  if (!response.body) return;
  const reader = response.body.getReader();
  while (true) {
    const { done } = await reader.read();
    if (done) break;
  }
}

/** Actions prepared in the Studio are approved there: the gateway refuses them here. */
function approvableHere(item: PendingConfirmation) {
  return !item.turnId?.startsWith("artifact-action:");
}

export function approvalTitle(item: Pick<PendingConfirmation, "toolCode">, locale: string) {
  return translate(locale, "aiHarness." + (TITLE_KEYS[item.toolCode] || "actionTitle"));
}

/**
 * Every stored field is shown in full, already resolved by the server into references and
 * names. Without a complete preview an action can only be rejected, whatever its tool.
 */
export function approvalPreview(item: Pick<PendingConfirmation, "toolCode" | "preview">, locale: string): {
  fields: ApprovalPreviewField[];
  table: { caption: string; columns: string[]; rows: string[][] } | null;
  incomplete: boolean;
} {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const preview = item.preview || null;
  const fields: ApprovalPreviewField[] = (preview?.fields || []).map((field) => ({
    label: fieldLabel(field.code, t),
    value: typeof field.flag === "boolean" ? t(field.flag ? "flagYes" : "flagNo") : field.value || "",
    long: field.long,
  }));
  const table = preview?.table ? { caption: t("importRows"), columns: preview.table.columns, rows: preview.table.rows } : null;
  const incomplete = !preview || !fields.length || !isPreviewedConfirmationTool(item.toolCode);
  return { fields, table, incomplete };
}

export function approvalConsequence(item: PendingConfirmation, locale: string, resumesAgent: boolean) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  if (resumesAgent) return t("consequenceAgent");
  if (item.toolCode === "SUPPORT_TICKET_CREATE") return t("consequenceTicket");
  if (item.toolCode === "DTSC_CONTACT_EMAIL_SEND") return t("consequenceEmail");
  return t("consequenceAction");
}

type EditValues = Record<string, string | boolean | null>;

function initialEditValues(fields: ConfirmationEditField[]): EditValues {
  return Object.fromEntries(fields.map((field) => [field.code, field.kind === "flag" ? Boolean(field.value) : typeof field.value === "string" ? field.value : ""]));
}

/** The fields of a preview, opened by « Modifier »; only editable fields, never identifiers. */
function ApprovalEditForm({ fields, locale, busy, onSave, onCancel }: {
  fields: ConfirmationEditField[];
  locale: string;
  busy: boolean;
  onSave: (changes: EditValues) => void;
  onCancel: () => void;
}) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const [values, setValues] = useState<EditValues>(() => initialEditValues(fields));
  const set = (code: string, value: string | boolean) => setValues((current) => ({ ...current, [code]: value }));
  const initial = initialEditValues(fields);
  const changes = Object.fromEntries(Object.entries(values).filter(([code, value]) => value !== initial[code]));
  const invalid = fields.some((field) => {
    if (field.kind === "flag" || field.kind === "choice") return false;
    const length = String(values[field.code] ?? "").trim().length;
    return (!field.optional && length < (field.min || 1)) || (field.max ? length > field.max : false);
  });
  return (
    <form data-assistant-approval-edit-form className="mt-3 grid min-w-0 gap-3" onSubmit={(event) => { event.preventDefault(); if (!invalid && Object.keys(changes).length) onSave(changes); }}>
      <p className="text-meta text-dtsc-muted">{t("editApprovalHint")}</p>
      {fields.map((field) => {
        const id = `dtsc-approval-edit-${field.code}`;
        const name = fieldLabel(field.code, t) + (field.optional ? ` (${t("optional")})` : "");
        if (field.kind === "flag") return (
          <label key={field.code} htmlFor={id} className="flex min-h-11 min-w-0 items-center gap-2 text-body text-dtsc-ink">
            <input id={id} type="checkbox" checked={Boolean(values[field.code])} disabled={busy} onChange={(event) => set(field.code, event.target.checked)} className="h-5 w-5 shrink-0 rounded-control border border-dtsc-border" />
            {name}
          </label>
        );
        if (field.kind === "choice") return (
          <div key={field.code} className="grid min-w-0 gap-1">
            <span id={id} className="text-meta font-semibold text-dtsc-muted">{name}</span>
            <Select value={String(values[field.code] || "")} disabled={busy} onValueChange={(value) => set(field.code, value)}>
              <SelectTrigger aria-labelledby={id} className="min-h-11 w-full min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent>{(field.options || []).map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        );
        const common = { id, value: String(values[field.code] ?? ""), disabled: busy, maxLength: field.max, onChange: (event: { target: { value: string } }) => set(field.code, event.target.value), className: "min-h-11 w-full min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" };
        return (
          <label key={field.code} htmlFor={id} className="grid min-w-0 gap-1">
            <span className="text-meta font-semibold text-dtsc-muted">{name}</span>
            {field.kind === "long" ? <textarea {...common} rows={5} className={common.className + " resize-y"} /> : <input type="text" {...common} />}
          </label>
        );
      })}
      <div className="grid gap-2 sm:flex sm:justify-end">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{t("editCancel")}</Button>
        <Button type="submit" disabled={busy || invalid || !Object.keys(changes).length}>{t("editApprovalSave")}</Button>
      </div>
    </form>
  );
}

/**
 * One action waiting for the person, the same card in the three agent modes and in the
 * thread (lot 9 1/5): full preview, Refuser, Modifier when the tool allows it, Valider.
 * « Modifier » stores a new confirmation on the server and hands it back with `onRevised`.
 */
export function ApprovalDecision({ item, locale, resumesAgent, note, busy, onApprove, onReject, onRevised }: {
  item: PendingConfirmation;
  locale: string;
  resumesAgent: boolean;
  note?: string | null;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onRevised: (next: PendingConfirmation) => void;
}) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const { fields, table, incomplete } = approvalPreview(item, locale);
  const editable = !incomplete && item.preview?.edit?.length ? item.preview.edit : null;

  async function save(changes: EditValues) {
    setSaving(true);
    try {
      const response = await fetch("/api/ai/tools/revise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: item.id, changes }),
      });
      const body = await response.json().catch(() => null) as { confirmation?: PendingConfirmation; error?: string } | null;
      if (!response.ok || !body?.confirmation) {
        toastError(t(body?.error === "EDIT_UNCHANGED" ? "editApprovalUnchanged" : "editApprovalError"));
        return;
      }
      setEditing(false);
      onRevised(body.confirmation);
      toastSuccess(t("editApprovalSaved"));
    } catch {
      // A network failure never shows its technical text.
      toastError(t("editApprovalError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ApprovalCard locale={locale} title={approvalTitle(item, locale)} fields={fields} table={table}
      consequence={approvalConsequence(item, locale, resumesAgent)} note={note}
      incompleteReason={incomplete ? t("incompletePreview") : null}
      busy={busy || saving} onApprove={onApprove} onReject={onReject}
      onEdit={editable ? () => setEditing(true) : null} editing={editing}>
      {editing && editable ? <ApprovalEditForm key={item.id} fields={editable} locale={locale} busy={saving} onSave={(changes) => void save(changes)} onCancel={() => setEditing(false)} /> : null}
    </ApprovalCard>
  );
}

/**
 * The sensitive actions waiting for the person, in the thread where they
 * were requested, oldest first. Typing in the composer never approves them.
 * The enterprise assistant resumes the agent run that asked for the action.
 */
export function AssistantApprovals({
  scope,
  conversationId,
  locale,
  regionId,
  onCountChange,
  onResolved,
}: {
  scope: "chatbot" | "enterprise";
  conversationId?: string | null;
  locale: string;
  regionId: string;
  onCountChange?: (count: number) => void;
  onResolved?: () => void;
}) {
  const t = useCallback((key: string) => translate(locale, "aiHarness." + key), [locale]);
  const [confirmations, setConfirmations] = useState<PendingConfirmation[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [busyId, setBusyId] = useState("");
  const busyRef = useRef(false);

  const refresh = useCallback(async () => {
    if (busyRef.current || document.visibilityState === "hidden") return;
    const suffix = scope === "chatbot" && conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : "";
    const response = await fetch(`/api/ai/tools/pending${suffix}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const body = await response.json().catch(() => null);
    const list: PendingConfirmation[] = Array.isArray(body?.confirmations) ? body.confirmations : [];
    setConfirmations(list.filter(approvableHere).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }, [conversationId, scope]);

  useEffect(() => {
    setOutcomes([]);
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => { onCountChange?.(confirmations.length); }, [confirmations.length, onCountChange]);

  const settle = useCallback((item: PendingConfirmation, outcome: Outcome["outcome"]) => {
    setConfirmations((current) => current.filter((entry) => entry.id !== item.id));
    setOutcomes((current) => [...current, { id: item.id, title: approvalTitle(item, locale), outcome, at: new Date() }]);
  }, [locale]);

  async function confirm(item: PendingConfirmation) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(item.id);
    try {
      const response = await fetch("/api/ai/tools/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: item.id }),
      });
      const body = await response.json().catch(() => null) as ToolExecutionResult | null;
      if (!response.ok || !body?.ok) throw new Error("CONFIRM_FAILED");
      if (item.toolCode === "SUPPORT_TICKET_CREATE" && typeof body.result?.ticketId !== "string") throw new Error("TICKET_NOT_CONFIRMED");
      if (item.toolCode === "DTSC_CONTACT_EMAIL_SEND" && body.result?.sent !== true) throw new Error("EMAIL_NOT_CONFIRMED");

      const runId = scope === "enterprise" ? runIdFromTurnId(item.turnId) : null;
      if (runId) {
        const resumed = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/resume`, { method: "POST" });
        if (!resumed.ok) throw new Error("AGENT_RESUME_FAILED");
        await consumeTextStream(resumed);
      }
      settle(item, "approved");
      window.dispatchEvent(new Event("dtsc-ai-tool-history-updated"));
      if (item.toolCode === "SUPPORT_TICKET_CREATE") {
        const ticketId = String(body.result?.ticketId || "");
        toastSuccess(ticketId ? t("ticketCreated").replace("{id}", ticketId) : t("ticketCreatedNoId"));
      } else if (item.toolCode === "DTSC_CONTACT_EMAIL_SEND") {
        toastSuccess(t("emailSent"));
      } else {
        toastSuccess(runId ? t("agentResumed") : t("actionDone"));
      }
      onResolved?.();
    } catch {
      toastError(t("approveError"));
    } finally {
      busyRef.current = false;
      setBusyId("");
      await refresh();
    }
  }

  async function reject(item: PendingConfirmation) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(item.id);
    try {
      const response = await fetch("/api/ai/tools/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: item.id }),
      });
      if (!response.ok) throw new Error("CANCEL_FAILED");
      settle(item, "rejected");
      toastSuccess(t("actionRejected"));
      onResolved?.();
    } catch {
      toastError(t("rejectError"));
    } finally {
      busyRef.current = false;
      setBusyId("");
      await refresh();
    }
  }

  if (!confirmations.length && !outcomes.length) return null;
  return (
    <div id={regionId} data-assistant-approvals aria-label={t("approvalRegion")} className="mx-auto grid w-full max-w-[45rem] gap-2 px-4 py-2 sm:px-5">
      {outcomes.map((item) => <ApprovalOutcomeRow key={item.id} locale={locale} title={item.title} outcome={item.outcome} at={item.at} />)}
      {confirmations.map((item) => (
        <ApprovalDecision key={item.id} item={item} locale={locale}
          resumesAgent={scope === "enterprise" && Boolean(runIdFromTurnId(item.turnId))}
          note={scope === "enterprise" && conversationId && item.conversationId && item.conversationId !== conversationId ? t("otherConversation") : null}
          busy={busyId === item.id} onApprove={() => void confirm(item)} onReject={() => void reject(item)}
          onRevised={(next) => setConfirmations((current) => current.map((entry) => entry.id === item.id ? next : entry))} />
      ))}
    </div>
  );
}

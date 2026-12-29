"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApprovalCard, ApprovalOutcomeRow, type ApprovalPreviewField } from "@/components/chat/assistant-thread-ui";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

/** The approvals of both assistants share one poll, one card and one outcome. */
const POLL_INTERVAL_MS = 5_000;

export type PendingConfirmation = {
  id: string;
  conversationId: string | null;
  turnId: string | null;
  toolCode: "SUPPORT_TICKET_CREATE" | "DTSC_CONTACT_EMAIL_SEND" | string;
  expiresAt: string;
  createdAt: string;
  preview?: { subject?: string | null; message?: string | null; priority?: string | null } | null;
};

type ToolExecutionResult = {
  ok?: boolean;
  status?: string;
  result?: Record<string, unknown> | null;
  error?: string;
  reasonCode?: string;
};

type Outcome = { id: string; title: string; outcome: "approved" | "rejected"; at: Date };

const PREVIEWED_TOOLS = new Set(["SUPPORT_TICKET_CREATE", "DTSC_CONTACT_EMAIL_SEND"]);
const PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH", "URGENT"]);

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
  const t = (key: string) => translate(locale, "aiHarness." + key);
  if (item.toolCode === "SUPPORT_TICKET_CREATE") return t("ticketTitle");
  if (item.toolCode === "DTSC_CONTACT_EMAIL_SEND") return t("emailTitle");
  return t("actionTitle");
}

/** Every stored field is shown in full; a known tool with a gap cannot be approved. */
export function approvalPreview(item: PendingConfirmation, locale: string): { fields: ApprovalPreviewField[]; incomplete: boolean } {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const preview = item.preview || null;
  const fields: ApprovalPreviewField[] = [];
  if (preview?.subject?.trim()) fields.push({ label: t("subject"), value: preview.subject });
  const priority = preview?.priority?.toUpperCase();
  if (priority) fields.push({ label: t("priority"), value: PRIORITIES.has(priority) ? t("priority" + priority) : preview!.priority! });
  if (preview?.message?.trim()) fields.push({ label: t("message"), value: preview.message, long: true });
  const incomplete = PREVIEWED_TOOLS.has(item.toolCode) && (
    !preview?.subject?.trim()
    || !preview?.message?.trim()
    || (item.toolCode === "SUPPORT_TICKET_CREATE" && !PRIORITIES.has(priority || ""))
  );
  return { fields, incomplete };
}

export function approvalConsequence(item: PendingConfirmation, locale: string, resumesAgent: boolean) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  if (resumesAgent) return t("consequenceAgent");
  if (item.toolCode === "SUPPORT_TICKET_CREATE") return t("consequenceTicket");
  if (item.toolCode === "DTSC_CONTACT_EMAIL_SEND") return t("consequenceEmail");
  return t("consequenceAction");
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
      {confirmations.map((item) => {
        const { fields, incomplete } = approvalPreview(item, locale);
        const resumesAgent = scope === "enterprise" && Boolean(runIdFromTurnId(item.turnId));
        return (
          <ApprovalCard key={item.id} locale={locale} title={approvalTitle(item, locale)} fields={fields}
            consequence={approvalConsequence(item, locale, resumesAgent)}
            note={scope === "enterprise" && conversationId && item.conversationId && item.conversationId !== conversationId ? t("otherConversation") : null}
            incompleteReason={incomplete ? t("incompletePreview") : null}
            busy={busyId === item.id} onApprove={() => void confirm(item)} onReject={() => void reject(item)} />
        );
      })}
    </div>
  );
}

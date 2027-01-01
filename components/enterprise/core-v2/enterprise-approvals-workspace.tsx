"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, ExternalLink, RefreshCcw, Send, Undo2, UserRoundCog, X } from "lucide-react";
import { ApprovalCoordinationPanel, type ApprovalRecord, type ApprovalRow } from "@/components/enterprise/core-v2/approval-coordination-panel";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { approvalStatus, approvalTone } from "@/components/enterprise/core-v2/request-coordination-panel";
import { performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceDecisionDialog, FinanceRecordDialog, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, professionalErpMoney, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RegisterStanding, useAddress } from "@/components/enterprise/professional/register-parts";
import { FormerRecords, isConflict, priorityWords, workError, workText, type FormerRecord } from "@/components/enterprise/professional/work-parts";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseApprovalTargetLabel as canonicalApprovalTargetLabel } from "@/lib/enterprise/approval-targets";

const QUEUES = ["pending", "corrections", "mine", "treated", "all"] as const;
type Queue = (typeof QUEUES)[number];
type Extra = { lists?: Partial<Record<Queue, number>>; statusTotals?: Record<string, number> };
const FAMILIES = ["MONEY", "PEOPLE", "STOCK", "WORK"] as const;
type Decision = "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "DELEGATE" | "RESUBMIT" | "CANCEL";
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** The kind, then the name: the same words in the list, in the record and in the notification. */
const nameOf = (locale: ProfessionalErpLocale, approval: ApprovalRow) => [canonicalApprovalTargetLabel(approval.targetEntityType, locale), approval.fact?.name].filter(Boolean).join(" · ");
const amountOf = (locale: ProfessionalErpLocale, approval: ApprovalRow) => approval.fact?.amount && approval.fact.currency ? professionalErpMoney(approval.fact.amount, approval.fact.currency, locale) : undefined;

/** What waits for a decision of this person, the oldest first; then what comes back to them, what they wait for, and what is behind. */
export function EnterpriseApprovalsWorkspace({ organizationId, organizationName, title, legacyRecords = [], footer }: { organizationId: string; organizationName: string; title: string; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const router = useRouter();
  const endpoint = `/api/enterprise/${organizationId}/approvals`;
  const [address, changeAddress] = useAddress();
  const asked = address.get("queue") || "";
  const queue: Queue = QUEUES.find((id) => id === asked) || "pending";
  const [refreshKey, setRefreshKey] = useState(0);
  const [lists, setLists] = useState<Extra["lists"]>();
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [record, setRecord] = useState<ApprovalRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const [message, setMessage] = useState("");
  const turn = useRef(0);
  useToastMessage(message, "error");

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++turn.current;
    const url = `${endpoint}/${encodeURIComponent(id)}`;
    const load = () => professionalRequest<ApprovalRecord>(`${url}/coordination`);
    setOpened({ id, name });
    if (!keep) setRecord(null);
    setRecordError("");
    try {
      let body = await load();
      const { capabilities, versions, approval } = body;
      // Whoever decides judges a version that can no longer change. It is written as they open it, and nobody has to ask for it.
      if (!versions.length && (capabilities.canApprove || capabilities.canReject || capabilities.canRequestCorrection)) {
        await professionalMutation(`${url}/actions`, { action: "PREPARE_REVIEW", revision: approval.revision });
        body = await load();
      }
      if (mine === turn.current) setRecord(body);
      return true;
    } catch (issue) { if (mine === turn.current) setRecordError(workError(locale, issue).message || workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const changed = useCallback(() => { setRefreshKey((value) => value + 1); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open]);
  const { saving, error, setError, save } = useHrSaver(changed);

  const linked = address.get("approval") || (address.get("entityType") === "EnterpriseApproval" ? address.get("recordId") : "") || "";
  useEffect(() => {
    if (!ID.test(linked)) return;
    void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } });
  }, [linked, locale, open]);
  const close = () => { turn.current++; setOpened(null); setRecord(null); if (linked) changeAddress((params) => ["approval", "recordId", "entityType"].forEach((name) => params.delete(name))); };

  function decide(action: Decision) {
    if (!record || !opened) return;
    const { approval, capabilities, versions, delegates } = record;
    const [latest] = versions;
    const identity = (action === "APPROVE" && capabilities.approveNeedsIdentity) || (action === "REJECT" && capabilities.rejectNeedsIdentity);
    const label = t(`a.act.${action}`);
    const held = { opened, record };
    setError("");
    setDecision({
      title: label, description: [nameOf(locale, approval), amountOf(locale, approval)].filter(Boolean).join(" · "), confirmLabel: label, consequence: t(`a.told.${action}`), destructive: action === "REJECT" || action === "CANCEL",
      reason: action === "APPROVE" || action === "DELEGATE" ? "optional" : action === "CANCEL" ? undefined : "required", reasonMax: 3000, stepUp: identity ? "APPROVE" : undefined,
      fields: action === "DELEGATE" ? <Field label={t("a.delegate")} help=""><NativeSelect name="delegateUserId" required items={[{ id: "", label: t("a.choosePerson") }, ...delegates]} /></Field> : undefined,
      submit: async (form) => {
        await save(async () => {
          if (identity) await performFinanceCriticalStepUp(form, "APPROVE", locale);
          try {
            await professionalMutation(`${endpoint}/${approval.id}/actions`, {
              action, revision: approval.revision, decisionComment: String(form.get("reason") || "").trim() || undefined, delegateUserId: String(form.get("delegateUserId") || "") || undefined,
              // The decision bears on the version that was read, and on no other.
              reviewedVersionId: action === "APPROVE" || action === "REJECT" ? latest?.id : undefined, idempotencyKey: `ui:${approval.id}:${approval.revision}:${action}:${latest?.id || "none"}`,
            });
          } catch (issue) { if (isConflict(issue)) changed(); throw workError(locale, issue); }
        }, t(action === "APPROVE" || action === "REJECT" ? "a.done" : "a.doneOther"), () => setDecision(null));
      },
    });
    // The foot of the record closed it: it stays under the decision.
    setOpened(held.opened); setRecord(held.record);
  }
  const actions = record ? approvalActions(record, locale, decide, (url) => router.push(url)) : [];
  const next = ["APPROVE", "decide", "RESUBMIT", "fix"].find((id) => actions.some((action) => action.id === id));

  const columns = useMemo<FinanceExportColumn[]>(() => {
    const row = (value: Record<string, unknown>) => value as unknown as ApprovalRow;
    return [
      { key: "kind", labelFr: "Nature", labelEn: "Kind", get: (value) => canonicalApprovalTargetLabel(row(value).targetEntityType, locale) },
      { key: "name", labelFr: "Objet", labelEn: "Subject", get: (value) => row(value).fact?.name || "" },
      { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (value) => row(value).fact?.reference || "" },
      { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (value) => row(value).fact?.amount || "" },
      { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (value) => row(value).fact?.currency || "" },
      { key: "status", labelFr: "Statut", labelEn: "Status", get: (value) => approvalStatus(locale, row(value).status) },
      { key: "requester", labelFr: "Demandé par", labelEn: "Asked by", get: (value) => row(value).requesterName || "" },
      { key: "approver", labelFr: "Décision de", labelEn: "Decision of", get: (value) => row(value).approverName || "" },
      { key: "asked", labelFr: "Demandé le", labelEn: "Asked on", get: (value) => String(row(value).requestedAt || "").slice(0, 10) },
      { key: "decided", labelFr: "Décidé le", labelEn: "Decided on", get: (value) => String(row(value).decidedAt || "").slice(0, 10) },
    ];
  }, [locale]);
  const onRead = useCallback((extra: Partial<Extra>) => { if (extra.lists) setLists(extra.lists); }, []);
  const tabs = QUEUES.filter((id) => id !== "all" || lists?.all !== undefined || queue === "all").map((id) => ({ id, label: t(`a.${id}`), ...(id === "treated" ? {} : { count: lists?.[id] }) }));

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} />
    <ProfessionalTabs value={queue} onChange={(id) => changeAddress((search) => { if (id === "pending") search.delete("queue"); else search.set("queue", id); })} items={tabs} label={t("views")} />
    <HrRegister<ApprovalRow, Extra> key={queue} kind={{ id: "approvals", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("a.register")} searchLabel={t("a.search")} onRead={onRead} scopes={FAMILIES.map((id) => ({ id, label: t(`a.${id}`) }))} statuses={queue === "treated" ? (["APPROVED", "REJECTED", "CANCELLED"] as const).map((id) => ({ id, label: t(`a.status.${id}`) })) : []} quick={[...FAMILIES]}
      narrowed={{ params: { queue }, applied: [], fields: null }}
      empty={{ title: t(`a.none.${queue}`), description: t("a.noneHelp") }}
      item={(approval) => <BusinessListItem key={approval.id} title={nameOf(locale, approval)} status={<ApprovalStanding approval={approval} locale={locale} />}
        meta={[approval.mine || approval.fact?.name === approval.requesterName ? "" : approval.requesterName ? t("a.by", { name: approval.requesterName }) : "", approval.yours || !approval.approverName ? "" : `${t("a.approver")} ${approval.approverName}`, waiting(locale, approval)].filter(Boolean).join(" · ")}
        description={approval.fact ? [days(locale, approval), approval.fact.priority ? priorityWords(locale, approval.fact.priority) : "", approval.fact.reference].filter(Boolean).join(" · ") || undefined : undefined}
        onOpen={() => void open(approval.id, nameOf(locale, approval))} openLabel={t("open", { name: nameOf(locale, approval) })} />} />
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !decision} wide locale={locale} title={record ? nameOf(locale, record.approval) : opened?.name || t("a.register")} actions={actions} next={next} busy={saving} error={recordError} onClose={close}>
      {!record ? recordError ? null : <ProfessionalLoading /> : <>
        <ApprovalStanding approval={record.approval} locale={locale} inRecord />
        <ApprovalCoordinationPanel record={record} locale={locale} />
      </>}
    </FinanceRecordDialog>
    <FinanceDecisionDialog organizationId={organizationId} locale={locale} rawLocale={locale} decision={decision} busy={saving} error={error} onClose={() => { setError(""); setDecision(null); }} />
  </ModuleWorkspace>;
}

function ApprovalStanding({ approval, locale, inRecord = false }: { approval: ApprovalRow; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = workText(locale);
  return <RegisterStanding amount={amountOf(locale, approval)} inRecord={inRecord}>
    {approval.yours ? <StatusBadge tone="warning">{t("a.yours")}</StatusBadge> : <StatusBadge tone={approval.status === "PENDING" ? "neutral" : approvalTone(approval.status)}>{approval.status === "QUEUED" ? t("a.queued") : approvalStatus(locale, approval.status)}</StatusBadge>}
  </RegisterStanding>;
}
function waiting(locale: ProfessionalErpLocale, approval: ApprovalRow) {
  const t = workText(locale);
  if (approval.decidedAt) return t("a.decidedOn", { date: professionalErpDate(approval.decidedAt, locale) });
  return approval.waitingDays === null ? "" : approval.waitingDays === 0 ? t("a.waitsToday") : approval.waitingDays === 1 ? t("a.waitsOne") : t("a.waits", { count: approval.waitingDays });
}
const days = (locale: ProfessionalErpLocale, approval: ApprovalRow) => [approval.fact?.from, approval.fact?.to].flatMap((value) => value ? [professionalErpDate(value, locale)] : []).filter((value, index, all) => all.indexOf(value) === index).join(" → ");

/** The steps that the server opens to this person, on this approval. The ones taken elsewhere lead there. */
function approvalActions({ approval, capabilities, versions }: ApprovalRecord, locale: ProfessionalErpLocale, decide: (action: Decision) => void, go: (url: string) => void): BusinessContextAction[] {
  const t = workText(locale);
  const step = (id: Decision, icon: BusinessContextAction["icon"], allowed: boolean, destructive = false): BusinessContextAction[] => allowed ? [{ id, label: t(`a.act.${id}`), icon, destructive, onSelect: () => decide(id) }] : [];
  const url = approval.recordUrl;
  const elsewhere = Boolean(url && capabilities.canDecideElsewhere);
  const fix = Boolean(url && approval.status === "CORRECTION_REQUESTED" && approval.mine);
  return [
    ...(elsewhere ? [{ id: "decide", label: t("a.decideThere"), icon: ExternalLink, onSelect: () => go(url!) }] : []),
    ...step("APPROVE", CheckCheck, capabilities.canApprove && versions.length > 0),
    ...(fix ? [{ id: "fix", label: t("a.fixThere"), icon: ExternalLink, onSelect: () => go(url!) }] : []),
    ...step("RESUBMIT", Send, capabilities.canResubmit), ...step("REQUEST_CORRECTION", RefreshCcw, capabilities.canRequestCorrection), ...step("DELEGATE", UserRoundCog, capabilities.canDelegate),
    ...(url && !elsewhere && !fix ? [{ id: "open", label: t("a.openRecord"), icon: ExternalLink, onSelect: () => go(url) }] : []),
    ...step("REJECT", X, capabilities.canReject && versions.length > 0, true), ...step("CANCEL", Undo2, capabilities.canCancel, true),
  ];
}

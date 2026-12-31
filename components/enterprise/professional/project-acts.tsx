"use client";

import { AlertTriangle, CheckCircle2, CircleStop, Flag, Lock, PauseCircle, Pencil, PlayCircle, RotateCcw, Send, Undo2, UserMinus, XCircle } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceDecisionDialog, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import { itemName, projectText, type Deliverable, type ProjectItem, type ProjectRecord, type TeamMember } from "@/components/enterprise/professional/project-parts";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { PROJECT_REASONED_ACTIONS, type ProjectAction } from "@/lib/enterprise/projects-assets/project-rules";

/** What a decision says before it is taken, and what it sends once it is. `reason`: read by the people concerned. */
export type ProjectAct = Pick<FinanceDecision, "title" | "consequence" | "confirmLabel" | "destructive" | "reason" | "fields" | "approver" | "approverLabel" | "approverIndependent"> & { about: string; done: string; write: (form: FormData) => Promise<unknown> };
type Start = (act: ProjectAct) => void;
const said = (form: FormData, name = "reason") => String(form.get(name) || "").trim() || null;

export function ProjectActDialog({ organizationId, act, onClose, onChanged }: { organizationId: string; act: ProjectAct | null; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const close = () => { setError(""); onClose(); };
  return <FinanceDecisionDialog organizationId={organizationId} locale={locale} rawLocale={locale} busy={saving} error={error} onClose={close}
    decision={act ? { ...act, description: act.about, reasonMax: 4000, submit: async (form) => { await save(() => act.write(form), act.done, close); } } : null} />;
}

const ACTIONS = {
  PLAN: { icon: Flag, label: "pj.act.plan", told: "pj.act.planTold" },
  START: { icon: PlayCircle, label: "pj.act.start", told: "pj.act.startTold" },
  RESUME: { icon: PlayCircle, label: "pj.act.resume", told: "pj.act.resumeTold" },
  COMPLETE: { icon: CheckCircle2, label: "pj.act.complete", told: "pj.act.completeTold" },
  CLOSE: { icon: CircleStop, label: "pj.act.close", told: "pj.act.closeTold" },
  REOPEN: { icon: RotateCcw, label: "pj.act.reopen", told: "pj.act.reopenTold" },
  MARK_AT_RISK: { icon: AlertTriangle, label: "pj.act.atRisk", told: "pj.act.atRiskTold" },
  BLOCK: { icon: PauseCircle, label: "pj.act.block", told: "pj.act.blockTold" },
  CANCEL: { icon: XCircle, label: "pj.act.cancel", told: "pj.act.cancelTold" },
} as const satisfies Record<ProjectAction, unknown>;

/** The life of a project. The server says which steps are open to this person. */
export function projectLifecycle(locale: ProfessionalErpLocale, base: string, project: ProjectRecord, start: Start): BusinessContextAction[] {
  const t = projectText(locale);
  return project.actions.map((action) => {
    const { icon, label, told } = ACTIONS[action];
    const waits = action === "COMPLETE" && project.blockers && Object.values(project.blockers).some((count) => count > 0);
    return {
      id: action, label: t(label), icon, destructive: action === "CANCEL", disabled: Boolean(waits),
      onSelect: () => start({
        about: project.name, title: t(label), consequence: t(told), confirmLabel: t(label), destructive: action === "CANCEL", reason: PROJECT_REASONED_ACTIONS.includes(action) ? "required" : undefined, done: t("pj.done.state"),
        write: (form) => professionalMutation(`${base}/projects/${project.id}/transition`, { action, revision: project.revision, comment: said(form) }),
      }),
    };
  });
}

/** What can be done on a deliverable, from its project and from its own list alike. */
export function deliverableActions(locale: ProfessionalErpLocale, base: string, item: Deliverable, start: Start, edit?: () => void): BusinessContextAction[] {
  const t = projectText(locale);
  const act = (action: string, told: Parameters<typeof t>[0], label: Parameters<typeof t>[0], reason?: "required" | "optional", destructive = false) => () => start({
    about: item.name, title: t(label), consequence: t(told), confirmLabel: t(label), destructive, reason, done: t("pj.done.deliverable"),
    write: (form) => professionalMutation(`${base}/deliverables/${item.id}/transition`, { action, revision: item.revision, comment: said(form) }),
  });
  const again = ["CHANGES_REQUESTED", "REJECTED"].includes(item.status);
  return [
    ...(item.canAccept ? [{ id: "accept", label: t("pj.dl.accept"), icon: CheckCircle2, onSelect: act("ACCEPT", "pj.dl.acceptTold", "pj.dl.accept", "optional") }] : []),
    ...(item.canRequestChanges ? [{ id: "changes", label: t("pj.dl.changes"), icon: RotateCcw, onSelect: act("REQUEST_CHANGES", "pj.dl.changesTold", "pj.dl.changes", "required") }] : []),
    ...(item.canReject ? [{ id: "reject", label: t("pj.dl.reject"), icon: XCircle, destructive: true, onSelect: act("REJECT", "pj.dl.rejectTold", "pj.dl.reject", "required", true) }] : []),
    ...(item.canSubmit ? [{ id: "submit", label: t(again ? "pj.dl.resend" : "pj.dl.submit"), icon: Send, onSelect: act("SUBMIT", "pj.dl.submitTold", again ? "pj.dl.resend" : "pj.dl.submit") }] : []),
    ...(edit && item.canEdit ? [{ id: "edit", label: t("pj.edit"), icon: Pencil, onSelect: edit }] : []),
    ...(item.canWithdraw ? [{ id: "withdraw", label: t("pj.withdraw"), icon: Undo2, onSelect: act("WITHDRAW", "pj.dl.withdrawTold", "pj.withdraw") }] : []),
    ...(item.canReopen ? [{ id: "reopen", label: t("pj.bringBack"), icon: RotateCcw, onSelect: act("REOPEN", "pj.dl.reopenTold", "pj.bringBack", "required") }] : []),
    ...(item.canCancel ? [{ id: "cancel", label: t("pj.remove"), icon: XCircle, destructive: true, onSelect: act("CANCEL", "pj.removeTold", "pj.remove", "required", true) }] : []),
  ];
}

/** What can be done on a milestone, a deliverable, a risk or an incident of an open project. */
export function itemActions(locale: ProfessionalErpLocale, base: string, projectId: string, entry: ProjectItem, start: Start, edit: () => void): BusinessContextAction[] {
  const t = projectText(locale);
  if (entry.kind === "DELIVERABLE") return deliverableActions(locale, base, entry.item, start, edit);
  const name = itemName(entry);
  const change = entry.item.canEdit ? [{ id: "edit", label: t("pj.edit"), icon: Pencil, onSelect: edit }] : [];
  type Key = Parameters<typeof t>[0];
  const step = (id: string, icon: BusinessContextAction["icon"], label: Key, told: Key, url: string, body: (form: FormData) => Record<string, unknown>, more: Partial<ProjectAct> = {}): BusinessContextAction => ({
    id, icon, label: t(label), destructive: more.destructive,
    onSelect: () => start({ about: name, title: t(label), consequence: t(told), confirmLabel: t(label), done: t("pj.done.item"), write: (form) => professionalMutation(`${base}/${url}`, body(form)), ...more }),
  });
  if (entry.kind === "MILESTONE") {
    const { item } = entry;
    const url = `projects/${projectId}/milestones/${item.id}/transition`;
    const { approval } = item;
    const send = (action: string) => (form: FormData) => ({ action, revision: item.revision, comment: said(form) });
    // A decision names the version that was sent and read. What is sent can no longer change: this is the one on the screen.
    const decide = (action: "APPROVE" | "REJECT") => async (form: FormData) => {
      if (!approval) return;
      const decision = `${base}/approvals/${approval.id}/actions`;
      const { submissionVersion } = await professionalMutation(decision, { action: "PREPARE_REVIEW", revision: approval.revision }) as { submissionVersion?: { id?: string } };
      await professionalMutation(decision, { action, revision: approval.revision, reviewedVersionId: submissionVersion?.id, decisionComment: said(form) || undefined });
    };
    return [
      ...(approval ? [
        step("approve", CheckCircle2, "people.approve", "pj.ms.approveTold", "", () => ({}), { reason: "optional", write: decide("APPROVE") }),
        step("refuse", XCircle, "people.refuse", "pj.ms.refuseTold", "", () => ({}), { reason: "required", destructive: true, write: decide("REJECT") }),
      ] : []),
      ...(item.canComplete ? [step("complete", CheckCircle2, "pj.act.complete", "pj.ms.completeTold", url, send("COMPLETE"))] : []),
      ...(item.canSubmit ? [step("submit", Send, item.status === "REJECTED" ? "pj.dl.resend" : "pj.ms.submit", "pj.ms.submitTold", url, (form) => ({ action: "SUBMIT_APPROVAL", revision: item.revision, approverUserId: said(form, "approverUserId") }), { approver: "PROJECTS_SERVICES", approverIndependent: true, approverLabel: t("pj.ms.approver") })] : []),
      ...change,
      ...(item.canWithdraw ? [step("withdraw", Undo2, "pj.withdraw", "pj.ms.withdrawTold", url, send("WITHDRAW"))] : []),
      ...(item.canReopen ? [step("reopen", RotateCcw, item.status === "CANCELLED" ? "pj.bringBack" : "pj.act.reopen", "pj.ms.reopenTold", url, send("REOPEN"), { reason: "required" })] : []),
      ...(item.canCancel ? [step("cancel", XCircle, "pj.remove", "pj.removeTold", url, send("CANCEL"), { reason: "required", destructive: true })] : []),
    ];
  }
  if (entry.kind === "RISK") {
    const { item } = entry;
    const url = `project-risks/${item.id}/transition`;
    const send = (action: string) => (form: FormData) => ({ action, revision: item.revision, comment: said(form) });
    return [
      ...(item.canClose ? [step("close", Lock, "pj.rk.close", "pj.rk.closeTold", url, send("CLOSE"), { reason: "required" })] : []),
      ...change,
      ...(item.canReopen ? [step("reopen", RotateCcw, "pj.act.reopen", "pj.rk.reopenTold", url, send("REOPEN"))] : []),
    ];
  }
  const { item } = entry;
  const url = `project-issues/${item.id}/transition`;
  const send = (action: string) => (form: FormData) => ({ action, revision: item.revision, ...(action === "RESOLVE" ? { resolution: said(form, "resolution") } : {}) });
  return [
    ...(item.canResolve ? [step("resolve", CheckCircle2, "pj.is.resolve", "pj.is.resolveTold", url, send("RESOLVE"), { fields: <Field label={t("pj.is.resolution")} required help=""><textarea name="resolution" rows={4} minLength={3} maxLength={6000} required className={FINANCE_TEXTAREA} /></Field> })] : []),
    ...change,
    ...(item.canClose ? [step("close", Lock, "pj.is.close", "pj.is.closeTold", url, send("CLOSE"))] : []),
    ...(item.canReopen ? [step("reopen", RotateCcw, "pj.act.reopen", "pj.is.reopenTold", url, send("REOPEN"))] : []),
  ];
}

export function memberActions(locale: ProfessionalErpLocale, base: string, projectId: string, member: TeamMember, start: Start, edit: () => void): BusinessContextAction[] {
  const t = projectText(locale);
  return [
    { id: "edit", label: t("pj.team.edit"), icon: Pencil, onSelect: edit },
    { id: "remove", label: t("pj.team.remove"), icon: UserMinus, destructive: true, onSelect: () => start({
      about: member.employee.displayName, title: t("pj.team.remove"), consequence: t("pj.team.removeTold"), confirmLabel: t("pj.team.remove"), destructive: true, done: t("pj.done.team"),
      write: () => professionalMutation(`${base}/projects/${projectId}/members`, { action: "REMOVE", employeeId: member.employee.id }),
    }) },
  ];
}

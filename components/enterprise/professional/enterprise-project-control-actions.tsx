"use client";

import { useState } from "react";
import {Input} from "@/components/ui/input";
import {NGO_FIELD_ISSUE_TYPES,isNgoFieldIssueType,ngoFieldIssueLabel} from "@/lib/enterprise/ngo/field-feedback-policy";
import { CheckCircle2, CircleStop, RotateCcw, Send, ShieldAlert, Wrench } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { professionalErpDate, professionalErpEnumLabel, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalFormSection, professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";

type Milestone = {
  id: string;
  reference: string;
  name: string;
  description: string | null;
  dueDate: string | null;
  status: string;
  approvalRequired: boolean;
  revision: number;
};

type Risk = {
  id: string;
  reference: string;
  title: string;
  description: string;
  probability: string;
  impact: string;
  severity: string;
  status: string;
  mitigationPlan: string | null;
  dueDate: string | null;
  revision: number;
};

type Issue = {
  id: string;
  reference: string;
  title: string;
  description: string;
  issueType: string | null;
  priority: string;
  status: string;
  dueDate: string | null;
  resolution: string | null;
  revision: number;
};

type ApprovalCandidate = {
  userId: string;
  name: string;
  email: string;
  positionTitle: string | null;
  role: string;
  isRequester: boolean;
  selfApprovalOverride: boolean;
};

type ControlAction =
  | { kind: "MILESTONE"; action: "COMPLETE" | "SUBMIT_APPROVAL"; item: Milestone }
  | { kind: "RISK"; action: "CLOSE" | "REOPEN"; item: Risk }
  | { kind: "ISSUE"; action: "RESOLVE" | "CLOSE" | "REOPEN"; item: Issue };

function statusTone(status: string) {
  if (["COMPLETED", "APPROVED", "CLOSED", "RESOLVED"].includes(status)) return "success" as const;
  if (["SUBMITTED", "PLANNED", "OPEN", "REJECTED"].includes(status)) return "warning" as const;
  return "neutral" as const;
}

export function EnterpriseProjectControlActions({
  organizationId,
  projectId,
  locale,
  milestones,
  risks,
  issues,
  ngoFeedback=false,
  canWrite,
  canManage = canWrite,
  disabled,
  onChanged,
  onMessage,
}: {
  organizationId: string;
  projectId: string;
  locale: ProfessionalErpLocale;
  milestones: Milestone[];
  risks: Risk[];
  issues: Issue[];
  ngoFeedback?:boolean;
  canWrite: boolean;
  canManage?: boolean;
  disabled: boolean;
  onChanged: () => Promise<void>;
  onMessage: (message: string) => void;
}) {
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const [issueFilter,setIssueFilter]=useState("ALL"),[issueSearch,setIssueSearch]=useState(""),[issuePage,setIssuePage]=useState(1);
  const fieldIssues=issues.filter(row=>isNgoFieldIssueType(row.issueType));
  const matchingIssues=ngoFeedback?issues.filter(row=>(issueFilter==="ALL"||issueFilter==="FIELD"&&isNgoFieldIssueType(row.issueType)||row.issueType===issueFilter)&&[row.reference,row.title,ngoFieldIssueLabel(row.issueType,locale==="fr"?"fr":"en")].some(value=>value.toLowerCase().includes(issueSearch.trim().toLowerCase()))):issues;
  const issuePages=Math.max(1,Math.ceil(matchingIssues.length/20)),currentIssuePage=Math.min(issuePage,issuePages);
  const visibleIssues=ngoFeedback?matchingIssues.slice((currentIssuePage-1)*20,currentIssuePage*20):matchingIssues;
  const [control, setControl] = useState<ControlAction | null>(null);
  const [comment, setComment] = useState("");
  const [approverUserId, setApproverUserId] = useState("");
  const [candidates, setCandidates] = useState<ApprovalCandidate[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [saving, setSaving] = useState(false);

  async function openControl(next: ControlAction) {
    setControl(next);
    setComment("");
    setApproverUserId("");
    setCandidates([]);
    if (next.kind !== "MILESTONE" || next.action !== "SUBMIT_APPROVAL") return;
    setLoadingCandidates(true);
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/approval-candidates?moduleCode=PROJECTS_SERVICES`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { candidates?: ApprovalCandidate[]; message?: string } | null;
      if (!response.ok || !body) throw new Error(body?.message || tr("Impossible de charger les validateurs.", "Unable to load approvers."));
      const independent = (body.candidates || []).filter((candidate) => !candidate.isRequester && !candidate.selfApprovalOverride);
      setCandidates(independent);
      if (independent.length === 1) setApproverUserId(independent[0]!.userId);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : tr("Impossible de charger les validateurs.", "Unable to load approvers."));
    } finally {
      setLoadingCandidates(false);
    }
  }

  async function applyControl() {
    if (!control || saving) return;
    if (control.kind === "MILESTONE" && control.action === "SUBMIT_APPROVAL" && !approverUserId) return;
    if (control.kind === "RISK" && control.action === "CLOSE" && comment.trim().length < 3) return;
    if (control.kind === "ISSUE" && control.action === "RESOLVE" && comment.trim().length < 3) return;
    setSaving(true);
    try {
      if (control.kind === "MILESTONE") {
        await professionalMutation(`/api/enterprise/${organizationId}/projects/${projectId}/milestones/${control.item.id}/transition`, {
          action: control.action,
          revision: control.item.revision,
          approverUserId: control.action === "SUBMIT_APPROVAL" ? approverUserId : null,
          comment: comment.trim() || null,
        });
      } else if (control.kind === "RISK") {
        await professionalMutation(`/api/enterprise/${organizationId}/project-risks/${control.item.id}/transition`, {
          action: control.action,
          revision: control.item.revision,
          comment: comment.trim() || null,
        });
      } else {
        await professionalMutation(`/api/enterprise/${organizationId}/project-issues/${control.item.id}/transition`, {
          action: control.action,
          revision: control.item.revision,
          resolution: control.action === "RESOLVE" ? comment.trim() : null,
        });
      }
      const success = control.kind === "MILESTONE"
        ? control.action === "SUBMIT_APPROVAL"
          ? tr("Jalon soumis à validation.", "Milestone submitted for approval.")
          : tr("Jalon terminé.", "Milestone completed.")
        : control.kind === "RISK"
          ? control.action === "CLOSE" ? tr("Risque clôturé.", "Risk closed.") : tr("Risque rouvert.", "Risk reopened.")
          : control.action === "RESOLVE" ? tr("Incident résolu.", "Issue resolved.") : control.action === "CLOSE" ? tr("Incident clôturé.", "Issue closed.") : tr("Incident rouvert.", "Issue reopened.");
      setControl(null);
      setComment("");
      setApproverUserId("");
      onMessage(success);
      await onChanged();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : tr("L’action n’a pas pu être appliquée.", "The action could not be applied."));
    } finally {
      setSaving(false);
    }
  }

  function milestoneActions(item: Milestone): BusinessContextAction[] {
    if (!canWrite || disabled || !["PLANNED", "REJECTED"].includes(item.status)) return [];
    if (item.approvalRequired) return [{ id: "submit-approval", label: tr("Soumettre à validation", "Submit for approval"), icon: Send, onSelect: () => void openControl({ kind: "MILESTONE", action: "SUBMIT_APPROVAL", item }) }];
    if (item.status === "PLANNED") return [{ id: "complete", label: tr("Terminer le jalon", "Complete milestone"), icon: CheckCircle2, onSelect: () => void openControl({ kind: "MILESTONE", action: "COMPLETE", item }) }];
    return [];
  }

  function riskActions(item: Risk): BusinessContextAction[] {
    if (!canManage || disabled) return [];
    return item.status === "OPEN"
      ? [{ id: "close", label: tr("Clôturer le risque", "Close risk"), icon: CircleStop, onSelect: () => void openControl({ kind: "RISK", action: "CLOSE", item }) }]
      : item.status === "CLOSED"
        ? [{ id: "reopen", label: tr("Rouvrir le risque", "Reopen risk"), icon: RotateCcw, onSelect: () => void openControl({ kind: "RISK", action: "REOPEN", item }) }]
        : [];
  }

  function issueActions(item: Issue): BusinessContextAction[] {
    if (!canManage || disabled) return [];
    if (item.status === "OPEN") return [{ id: "resolve", label: tr("Résoudre", "Resolve"), icon: Wrench, onSelect: () => void openControl({ kind: "ISSUE", action: "RESOLVE", item }) }];
    if (item.status === "RESOLVED") return [
      { id: "close", label: tr("Clôturer", "Close"), icon: CircleStop, onSelect: () => void openControl({ kind: "ISSUE", action: "CLOSE", item }) },
      { id: "reopen", label: tr("Rouvrir", "Reopen"), icon: RotateCcw, onSelect: () => void openControl({ kind: "ISSUE", action: "REOPEN", item }) },
    ];
    if (item.status === "CLOSED") return [{ id: "reopen", label: tr("Rouvrir", "Reopen"), icon: RotateCcw, onSelect: () => void openControl({ kind: "ISSUE", action: "REOPEN", item }) }];
    return [];
  }

  const needsText = Boolean(control && ((control.kind === "RISK" && control.action === "CLOSE") || (control.kind === "ISSUE" && control.action === "RESOLVE")));
  const needsApprover = Boolean(control?.kind === "MILESTONE" && control.action === "SUBMIT_APPROVAL");
  const canConfirm = !saving && (!needsText || comment.trim().length >= 3) && (!needsApprover || Boolean(approverUserId));

  return <>
    <ModuleSection title={tr("Pilotage des jalons", "Milestone controls")} description={tr("Terminez les jalons simples ou envoyez les jalons gouvernés dans la file Validations.", "Complete simple milestones or send governed milestones to the Approvals queue.")}>
      {milestones.length ? <BusinessList ariaLabel={tr("Pilotage des jalons", "Milestone controls")}>{milestones.map((item) => <BusinessListItem key={item.id} title={`${item.reference} · ${item.name}`} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "projectStatus", item.status)}</StatusBadge>} meta={item.dueDate ? professionalErpDate(item.dueDate, locale) : tr("Sans échéance", "No due date")} description={item.approvalRequired ? tr("Validation indépendante obligatoire", "Independent approval required") : item.description || tr("Complétion directe autorisée", "Direct completion allowed")} actions={milestoneActions(item).length ? <ContextActions label={tr("Actions du jalon", "Milestone actions")} actions={milestoneActions(item)} /> : undefined} />)}</BusinessList> : <EmptyState compact title={tr("Aucun jalon", "No milestone")} description={tr("Ajoutez un jalon pour piloter les étapes du projet.", "Add a milestone to control project stages.")} />}
    </ModuleSection>
    <ModuleSection title={tr("Pilotage des risques", "Risk controls")} description={tr("Un projet ne peut pas être terminé tant qu’un risque reste ouvert.", "A project cannot be completed while a risk remains open.")}>
      {risks.length ? <BusinessList ariaLabel={tr("Pilotage des risques", "Risk controls")}>{risks.map((item) => <BusinessListItem key={item.id} title={`${item.reference} · ${item.title}`} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "projectStatus", item.status)}</StatusBadge>} meta={`${professionalErpEnumLabel(locale, "riskLevel", item.severity)} · ${item.dueDate ? professionalErpDate(item.dueDate, locale) : tr("sans échéance", "no due date")}`} description={item.mitigationPlan || item.description} actions={riskActions(item).length ? <ContextActions label={tr("Actions du risque", "Risk actions")} actions={riskActions(item)} /> : undefined} />)}</BusinessList> : <EmptyState compact title={tr("Aucun risque", "No risk")} description={tr("Aucun risque n’est enregistré sur ce projet.", "No risk is recorded on this project.")} />}
    </ModuleSection>
    <ModuleSection title={ngoFeedback?tr("Incidents et retours terrain","Issues and field feedback"):tr("Pilotage des incidents", "Issue controls")} description={tr("Résolvez puis clôturez les incidents ; une résolution peut être rouverte si nécessaire.", "Resolve then close issues; a resolution can be reopened when needed.")}>
      {ngoFeedback?<div className="grid gap-2 pb-2"><p className="text-xs text-dtsc-muted">{tr("Retours opérationnels non confidentiels, dans le registre canonique du projet. Aucun dossier de protection sensible.","Non-confidential operational feedback in the canonical project register. No sensitive safeguarding case files.")}</p><div className="grid grid-cols-3 gap-2 text-xs">{["OPEN","RESOLVED","CLOSED"].map((status,index)=><div key={status} className="rounded-lg border border-dtsc-border p-2"><p>{[tr("Ouverts","Open"),tr("Résolus","Resolved"),tr("Clôturés","Closed")][index]}</p><p className="font-semibold tabular-nums">{fieldIssues.filter(row=>row.status===status).length}</p></div>)}</div><Input aria-label={tr("Rechercher un incident","Search issues")} value={issueSearch} maxLength={120} onChange={event=>{setIssueSearch(event.target.value);setIssuePage(1);}}/><NativeSelect value={issueFilter} onChange={value=>{setIssueFilter(value);setIssuePage(1);}} items={[{id:"ALL",label:tr("Tous les incidents","All issues")},{id:"FIELD",label:tr("Retours terrain uniquement","Field feedback only")},...NGO_FIELD_ISSUE_TYPES.map(row=>({id:row.id,label:locale==="fr"?row.fr:row.en}))]}/></div>:null}
      {visibleIssues.length ? <BusinessList ariaLabel={tr("Pilotage des incidents", "Issue controls")}>{visibleIssues.map((item) => <BusinessListItem key={item.id} title={`${item.reference} · ${item.title}`} leading={<ShieldAlert className="h-5 w-5 text-dtsc-blue" />} status={<StatusBadge tone={statusTone(item.status)}>{professionalErpEnumLabel(locale, "projectStatus", item.status)}</StatusBadge>} meta={`${ngoFieldIssueLabel(item.issueType,locale==="fr"?"fr":"en")} · ${professionalErpEnumLabel(locale, "priority", item.priority)}`} description={item.resolution || item.description} actions={issueActions(item).length ? <ContextActions label={tr("Actions de l’incident", "Issue actions")} actions={issueActions(item)} /> : undefined} />)}</BusinessList> : <EmptyState compact title={tr("Aucun incident", "No issue")} description={ngoFeedback?tr("Aucun dossier dans ce filtre.","No record in this filter."):tr("Aucun incident n’est enregistré sur ce projet.", "No issue is recorded on this project.")} />}{ngoFeedback?<div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="outline" disabled={currentIssuePage===1} onClick={()=>setIssuePage(currentIssuePage-1)}>{tr("Précédent","Previous")}</Button><span className="text-xs">{currentIssuePage}/{issuePages} · {matchingIssues.length}</span><Button type="button" variant="outline" disabled={currentIssuePage===issuePages} onClick={()=>setIssuePage(currentIssuePage+1)}>{tr("Suivant","Next")}</Button></div>:null}
    </ModuleSection>

    <Dialog open={Boolean(control)} onClose={() => { if (!saving) setControl(null); }} title={tr("Action métier", "Business action")} presentation="editor" className="max-w-3xl">
      {control ? <div className="grid gap-5 p-4 sm:p-5">
        <ProfessionalFormSection title={control.kind === "MILESTONE" ? `${control.item.reference} · ${control.item.name}` : `${control.item.reference} · ${control.item.title}`} description={tr("Cette action est versionnée, auditée et revalidée côté serveur.", "This action is versioned, audited and revalidated server-side.")}>
          {needsApprover ? <Field label={tr("Validateur indépendant", "Independent approver")}><NativeSelect value={approverUserId} onChange={setApproverUserId} disabled={loadingCandidates} items={[{ id: "", label: loadingCandidates ? tr("Chargement…", "Loading…") : candidates.length ? tr("Sélectionner un validateur", "Select an approver") : tr("Aucun validateur indépendant disponible", "No independent approver available") }, ...candidates.map((candidate) => ({ id: candidate.userId, label: `${candidate.name || candidate.email}${candidate.positionTitle ? ` · ${candidate.positionTitle}` : ""}` }))]} /></Field> : null}
          {control.kind==="ISSUE"&&isNgoFieldIssueType(control.item.issueType)?<p className="text-xs text-amber-600 dark:text-amber-400">{tr("Résolution non confidentielle uniquement. Ne saisissez aucune donnée personnelle ou sensible.","Non-confidential resolution only. Do not enter personal or sensitive data.")}</p>:null}{needsText ? <Field label={control.kind === "ISSUE" ? tr("Résolution", "Resolution") : tr("Motif de clôture", "Closure reason")}><textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={5} required className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base" /></Field> : control.kind === "MILESTONE" ? <Field label={tr("Commentaire", "Comment")}><textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={4} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base" /></Field> : null}
        </ProfessionalFormSection>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={saving} onClick={() => setControl(null)}>{tr("Annuler", "Cancel")}</Button><Button type="button" disabled={!canConfirm} onClick={() => void applyControl()}>{saving ? tr("Traitement…", "Processing…") : tr("Confirmer", "Confirm")}</Button></div>
      </div> : null}
    </Dialog>
  </>;
}

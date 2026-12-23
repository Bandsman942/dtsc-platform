"use client";

import { ErpDesign2Metric, ErpDesign2RegisterSection } from "@/components/enterprise/professional/erp-design2-register";
import { CoordinationDesign2Tools, coordinationDesign2Locale } from "@/components/enterprise/professional/coordination-design2-tools";

import { priorityChoices as corePriorityChoices } from "@/components/enterprise/core-v2/erp-v2-ui";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { REQUEST_STATUSES } from "@/lib/enterprise/core-v2/constants";
import { requestTypeChoices, requestTypeLabel } from "@/lib/standard-work-coordination/request-i18n";
import { Archive, CheckCircle2, Eye, Pencil, Plus, Send, ShieldCheck, UserCheck, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { EnterpriseRequestForm } from "@/components/enterprise/core-v2/request-form";
import { RequestCoordinationPanel } from "@/components/enterprise/core-v2/request-coordination-panel";
import { NativeSelect, formatEnterpriseDate, priorityLabel, statusLabel, statusTone, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseV2Mutation, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";

type RequestItem = { id: string; requestType: string; title: string; description: string; status: string; priority: string; requestedByUserId: string; assignedToUserId: string | null; departmentId: string | null; dueAt: string | null; sourceModule: string | null; sourceEntityType: string | null; revision: number; createdAt: string };
type LegacyRecord = { id: string; title: string; description: string | null; status: string; priority: string; updatedAt: string };
type PendingRequestAction = { request: RequestItem; action: string };

export function EnterpriseRequestsWorkspace({ organizationId, organizationName = "Entreprise", members, departments, canCreate, canManage, locale, legacyRecords = [] }: { organizationId: string; organizationName?: string; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; canCreate: boolean; canManage: boolean; locale?: string | null; legacyRecords?: LegacyRecord[] }) {
  const searchParams = useSearchParams();
  const deepLinkedRequestId = searchParams.get("request");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [priority, setPriority] = useState("");
  const [department, setDepartment] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [detail, setDetail] = useState<RequestItem | null>(null);
  const [dismissedDeepLinkId, setDismissedDeepLinkId] = useState<string | null>(null);
  const [edit, setEdit] = useState<RequestItem | null>(null);
  const [approvalTarget, setApprovalTarget] = useState<RequestItem | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingRequestAction | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  useToastMessage(message);
  const params = useMemo(() => {
    const value = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (deepLinkedRequestId) value.set("id", deepLinkedRequestId);
    if (search.trim()) value.set("search", search.trim());
    if (status) value.set("status", status);
    if (type) value.set("type", type);
    if (priority) value.set("priority", priority);
    if (department) value.set("department", department);
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    return value;
  }, [dateFrom, dateTo, deepLinkedRequestId, department, page, priority, search, status, type]);
  const collection = useEnterpriseV2Collection<RequestItem>({ endpoint: `/api/enterprise/${organizationId}/requests`, params, refreshKey });
  const focusedRequest = deepLinkedRequestId && dismissedDeepLinkId !== deepLinkedRequestId
    ? collection.items.find((item) => item.id === deepLinkedRequestId) || null
    : null;
  const activeDetail = detail || focusedRequest;

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/requests`, "POST", Object.fromEntries(new FormData(event.currentTarget).entries())); setCreateOpen(false); setPage(1); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "requests.draft.created")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!edit) return;
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/requests/${edit.id}`, "PATCH", { ...Object.fromEntries(new FormData(event.currentTarget).entries()), revision: edit.revision }); setEdit(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "requests.request.updated")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function runAction() {
    if (!pendingAction || actionSubmitting) return;
    const requiresReason = ["CANCEL", "ARCHIVE"].includes(pendingAction.action);
    const normalizedReason = actionReason.trim();
    if (requiresReason && normalizedReason.length < 3) {
      setActionError(enterpriseCoreT(locale, "requests.coordination.professional.response.or.reason"));
      return;
    }
    setActionError("");
    setActionSubmitting(true);
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/requests/${pendingAction.request.id}/actions`, "POST", { action: pendingAction.action, revision: pendingAction.request.revision, comment: normalizedReason || undefined });
      setPendingAction(null); setActionReason(""); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "requests.request.action.saved"));
    } catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
    finally { setActionSubmitting(false); }
  }

  async function createApproval(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!approvalTarget) return;
    const approverUserId = String(new FormData(event.currentTarget).get("approverUserId") || "");
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/approvals`, "POST", { targetEntityType: "EnterpriseRequest", targetEntityId: approvalTarget.id, approverUserId }); setApprovalTarget(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "requests.approval.requested")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  function closeDetail() {
    setDetail(null);
    if (deepLinkedRequestId) setDismissedDeepLinkId(deepLinkedRequestId);
  }

  function closeAction() {
    if (actionSubmitting) return;
    setPendingAction(null);
    setActionReason("");
    setActionError("");
  }

  const actionRequiresReason = Boolean(pendingAction && ["CANCEL", "ARCHIVE"].includes(pendingAction.action));

  return <div className="grid min-w-0 gap-5">
    <ModuleMetrics label={enterpriseCoreT(locale, "requests.request.indicators")}>
      <ErpDesign2Metric tone="sky" label={enterpriseCoreT(locale, "tasks.visible")} value={collection.pagination.total} />
      <ErpDesign2Metric tone="amber" label={enterpriseCoreT(locale, "requests.submitted")} value={collection.items.filter((item) => item.status === "SUBMITTED").length} />
      <ErpDesign2Metric tone="emerald" label={statusLabel(locale, "IN_REVIEW")} value={collection.items.filter((item) => item.status === "IN_REVIEW").length} />
      <ErpDesign2Metric tone="violet" label={enterpriseCoreT(locale, "tasks.historicalMetric")} value={legacyRecords.length} />
    </ModuleMetrics>
    <ErpDesign2RegisterSection title={enterpriseCoreT(locale, "requests.internal.requests")} description={enterpriseCoreT(locale, "requests.self.service.requests.with.information.resolution.closure.and")} count={`${collection.pagination.total}`} action={canCreate ? <Button onClick={() => setCreateOpen(true)} className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text"><Plus className="h-4 w-4" />{enterpriseCoreT(locale, "requests.new.request")}</Button> : undefined}>
      <div className="grid gap-2 border-y border-dtsc-border py-3 md:grid-cols-3 xl:grid-cols-5">
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={enterpriseCoreT(locale, "requests.search.requests")} />

        <NativeSelect value={type} onChange={(value) => { setType(value); setPage(1); }} items={[{ id: "", label: enterpriseCoreT(locale, "requests.request.type") }, ...requestTypeChoices(locale)]} />
        <NativeSelect value={priority} onChange={(value) => { setPriority(value); setPage(1); }} items={corePriorityChoices(locale)} />
        <NativeSelect value={department} onChange={(value) => { setDepartment(value); setPage(1); }} items={departments} />
      </div>
      <CoordinationDesign2Tools kind="requests" organizationId={organizationId} organizationName={organizationName}
        title={enterpriseCoreT(locale, "requests.internal.requests")} locale={coordinationDesign2Locale(locale)} filters={params}
        status={status} statuses={[{ id: "", label: enterpriseCoreT(locale, "requests.all.statuses") }, ...REQUEST_STATUSES.map((id) => ({ id, label: statusLabel(locale, id) }))]}
        onStatusChange={(next) => { setStatus(next); setPage(1); }} dateFrom={dateFrom} dateTo={dateTo}
        onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }} />
      {collection.loading ? <p className="py-8 text-center text-sm text-dtsc-muted">{enterpriseCoreT(locale, "common.loading")}</p> : collection.items.length ? <BusinessList ariaLabel={enterpriseCoreT(locale, "requests.requests")}>{collection.items.map((requestRecord) => <BusinessListItem key={requestRecord.id} title={requestRecord.title} status={<StatusBadge tone={statusTone(requestRecord.status)}>{statusLabel(locale, requestRecord.status)}</StatusBadge>} meta={`${requestTypeLabel(locale, requestRecord.requestType)} · ${priorityLabel(locale, requestRecord.priority)} · ${formatEnterpriseDate(requestRecord.createdAt, locale)}`} description={requestRecord.description} onOpen={() => setDetail(requestRecord)} openLabel={enterpriseCoreT(locale, "requests.open.named", { title: requestRecord.title })} actions={<ContextActions label={enterpriseCoreT(locale, "requests.request.actions")} actions={actionsFor(requestRecord, canManage, locale, setDetail, setEdit, setApprovalTarget, setPendingAction)} />} />)}</BusinessList> : <EmptyState compact title={enterpriseCoreT(locale, "requests.no.requests")} description={collection.error || (deepLinkedRequestId ? enterpriseCoreT(locale, "requests.this.request.is.unavailable.or.no.longer.accessible") : enterpriseCoreT(locale, "requests.no.request.matches.the.current.filters"))} />}
      <div className="mt-3 flex items-center justify-between border-t border-dtsc-border pt-3 text-sm text-dtsc-muted"><span>{enterpriseCoreT(locale, "common.page", { current: collection.pagination.page, total: collection.pagination.pageCount })}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{enterpriseCoreT(locale, "common.previous")}</Button><Button variant="outline" disabled={page >= collection.pagination.pageCount} onClick={() => setPage((value) => value + 1)}>{enterpriseCoreT(locale, "common.next")}</Button></div></div>
    </ErpDesign2RegisterSection>
    {legacyRecords.length ? <ModuleSection title={enterpriseCoreT(locale, "requests.historical.requests")} description={enterpriseCoreT(locale, "requests.legacy.requests.remain.readable.and.read.only")}><BusinessList ariaLabel={enterpriseCoreT(locale, "requests.legacy.aria")}>{legacyRecords.map((record) => <BusinessListItem key={record.id} title={record.title} status={<StatusBadge>{enterpriseCoreT(locale, "tasks.historyBadge")}</StatusBadge>} meta={`${statusLabel(locale, record.status)} · ${priorityLabel(locale, record.priority)}`} description={record.description || formatEnterpriseDate(record.updatedAt, locale)} />)}</BusinessList></ModuleSection> : null}
    <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title={enterpriseCoreT(locale, "requests.new.internal.request")} presentation="editor" className="max-w-4xl"><EnterpriseRequestForm locale={locale} members={members} departments={departments} onSubmit={submitCreate} /></Dialog>
    <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={enterpriseCoreT(locale, "requests.edit.request")} presentation="editor" className="max-w-4xl">{edit ? <EnterpriseRequestForm locale={locale} members={members} departments={departments} value={edit} onSubmit={submitEdit} /> : null}</Dialog>
    <Dialog open={Boolean(activeDetail)} onClose={closeDetail} title={activeDetail?.title || ""} presentation="editor" className="max-w-5xl">{activeDetail ? <div className="grid gap-5 text-sm"><div className="grid gap-3"><div className="flex flex-wrap gap-2"><StatusBadge tone={statusTone(activeDetail.status)}>{statusLabel(locale, activeDetail.status)}</StatusBadge><StatusBadge>{priorityLabel(locale, activeDetail.priority)}</StatusBadge><StatusBadge>{requestTypeLabel(locale, activeDetail.requestType)}</StatusBadge></div><p className="leading-6 text-dtsc-muted">{activeDetail.description}</p><p>{enterpriseCoreT(locale, "tasks.due")} : {formatEnterpriseDate(activeDetail.dueAt, locale)}</p><p>{enterpriseCoreT(locale, "tasks.revision")} : {activeDetail.revision}</p>{activeDetail.sourceEntityType ? <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "tasks.linkedSource")} : {activeDetail.sourceModule} · {activeDetail.sourceEntityType}</p> : null}</div><RequestCoordinationPanel organizationId={organizationId} requestId={activeDetail.id} locale={locale} onChanged={() => setRefreshKey((value) => value + 1)} /></div> : null}</Dialog>
    <Dialog open={Boolean(approvalTarget)} onClose={() => setApprovalTarget(null)} title={enterpriseCoreT(locale, "requests.request.approval")} description={approvalTarget?.title} presentation="editor"><form onSubmit={createApproval} className="grid gap-4"><label className="grid gap-1 text-xs font-black text-dtsc-muted">{enterpriseCoreT(locale, "requests.designated.approver")}<EnterpriseApproverSelect organizationId={organizationId} moduleCode="INTERNAL_REQUESTS" locale={locale} /></label><Button className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{enterpriseCoreT(locale, "requests.request.approval.2")}</Button></form></Dialog>
    <Dialog open={Boolean(pendingAction)} onClose={closeAction} title={enterpriseCoreT(locale, "tasks.confirmAction")} presentation={actionRequiresReason ? "editor" : "default"}>{pendingAction ? <div className="grid gap-4"><p className="text-sm text-dtsc-muted">{requestActionLabel(locale, pendingAction.action)} · {pendingAction.request.title}</p>{actionRequiresReason ? <label className="grid gap-1 text-sm font-semibold text-dtsc-ink"><span>{enterpriseCoreT(locale, "requests.coordination.professional.response.or.reason")}</span><textarea value={actionReason} onChange={(event) => { setActionReason(event.target.value); if (actionError) setActionError(""); }} required minLength={3} maxLength={3000} aria-invalid={Boolean(actionError)} aria-describedby={actionError ? "request-action-reason-error" : undefined} className="min-h-32 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm" />{actionError ? <span id="request-action-reason-error" className="text-xs text-red-700 dark:text-red-300" role="alert">{actionError}</span> : null}</label> : null}<Button disabled={actionSubmitting} onClick={() => void runAction()} className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{enterpriseCoreT(locale, "common.confirm")}</Button></div> : null}</Dialog>
  </div>;
}

function requestActionLabel(locale: string | null | undefined, action: string) {
  if (action === "SUBMIT") return enterpriseCoreT(locale, "requests.submit");
  if (action === "TAKE") return enterpriseCoreT(locale, "requests.take.ownership");
  if (action === "FULFILL") return enterpriseCoreT(locale, "requests.mark.fulfilled");
  if (action === "CANCEL") return enterpriseCoreT(locale, "common.cancel");
  if (action === "ARCHIVE") return enterpriseCoreT(locale, "common.archive");
  return action;
}

function actionsFor(requestRecord: RequestItem, canManage: boolean, locale: string | null | undefined, detail: (item: RequestItem) => void, edit: (item: RequestItem) => void, approval: (item: RequestItem) => void, action: (value: PendingRequestAction) => void): BusinessContextAction[] {
  const items: BusinessContextAction[] = [{ id: "open", label: enterpriseCoreT(locale, "common.open"), icon: Eye, onSelect: () => detail(requestRecord) }];
  if (requestRecord.status === "DRAFT" || canManage) items.push({ id: "edit", label: enterpriseCoreT(locale, "common.edit"), icon: Pencil, onSelect: () => edit(requestRecord) });
  if (requestRecord.status === "DRAFT") items.push({ id: "submit", label: enterpriseCoreT(locale, "requests.submit"), icon: Send, onSelect: () => action({ request: requestRecord, action: "SUBMIT" }) });
  if (requestRecord.status === "SUBMITTED") items.push({ id: "take", label: enterpriseCoreT(locale, "requests.take.ownership"), icon: UserCheck, onSelect: () => action({ request: requestRecord, action: "TAKE" }) });
  if (["SUBMITTED", "IN_REVIEW"].includes(requestRecord.status)) items.push({ id: "approval", label: enterpriseCoreT(locale, "requests.request.approval.3"), icon: ShieldCheck, onSelect: () => approval(requestRecord) });
  if (["IN_REVIEW", "APPROVED"].includes(requestRecord.status)) items.push({ id: "fulfill", label: enterpriseCoreT(locale, "requests.mark.fulfilled"), icon: CheckCircle2, onSelect: () => action({ request: requestRecord, action: "FULFILL" }) });
  if (["DRAFT", "SUBMITTED", "IN_REVIEW"].includes(requestRecord.status)) items.push({ id: "cancel", label: enterpriseCoreT(locale, "common.cancel"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => action({ request: requestRecord, action: "CANCEL" }) });
  if (canManage) items.push({ id: "archive", label: enterpriseCoreT(locale, "common.archive"), icon: Archive, separatorBefore: true, onSelect: () => action({ request: requestRecord, action: "ARCHIVE" }) });
  return items;
}

"use client";

import { activityFetch } from "./activity-fetch";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateActivities } from "@/lib/i18n";

import { useState, type FormEvent } from "react";
import { CircleAlert, FileText, Send, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import type { ActivityAttachment, ActivityItem, CollaboratorOption } from "./activity-types";

type DoneHandler = (message: string) => void;

export function RequestDialog({
  open,
  onClose,
  collaborators,
  relatedItem,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  collaborators: CollaboratorOption[];
  relatedItem?: ActivityItem | null;
  onDone: DoneHandler;
}) {
  const locale = useAppLocale();
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setSubmitting(true);
    try {
      const attachments = await uploadRequestAttachments(formData.getAll("attachments__file"));
      const payload = Object.fromEntries(Array.from(formData.entries()).filter(([key]) => key !== "attachments__file"));
      const response = await activityFetch("/api/activities/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, attachments }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        onDone((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotSendTheRequest"));
        return;
      }
      form.reset();
      onDone(translateActivities(locale,"activityForm.requestSent"));
      onClose();
    } catch (error) {
      onDone(error instanceof Error ? error.message : translateActivities(locale,"activityForm.couldNotUploadTheAttachments"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} title={translateActivities(locale,"activityForm.newRequest")} description={translateActivities(locale,"activityForm.sendARequestToADTSC")} onClose={onClose} className="h-[92dvh] max-w-4xl">
      <form onSubmit={submit} className="min-w-0 space-y-4">
        <input type="hidden" name="relatedEntityType" value={relatedItem?.entityType || ""} />
        <input type="hidden" name="relatedEntityId" value={relatedItem?.id || ""} />
        {relatedItem ? (
          <div className="border-l-2 border-cyan-400 pl-3 text-sm text-dtsc-muted">
            {translateActivities(locale,"activityForm.requestLinkedTo")} <strong className="text-dtsc-ink">{relatedItem.title}</strong>
          </div>
        ) : null}
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <FormField label={translateActivities(locale,"activityForm.subject")} hint={translateActivities(locale,"activityForm.describeWhatYouNeedFromYour")}>
            <Input name="title" placeholder={relatedItem ? translateActivities(locale,"activityForm.requestLinkedTo")+" "+relatedItem.title : translateActivities(locale,"activityForm.requestTitle")} required className="rounded-xl bg-dtsc-page" />
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.recipient")} hint={translateActivities(locale,"activityForm.chooseTheColleagueWhoWillHandle")}>
            <select name="targetEmployeeId" required className="w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
              <option value="">{translateActivities(locale,"activityForm.chooseAColleague")}</option>
              {collaborators.map((collaborator) => <option key={collaborator.id} value={collaborator.id}>{collaborator.label}</option>)}
            </select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.requestType")} hint={translateActivities(locale,"activityForm.chooseACategoryToHelpTrack")}>
            <select name="requestType" defaultValue="INFORMATION" className="w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
              {REQUEST_TYPES.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}
            </select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.priority")} hint={translateActivities(locale,"activityForm.howUrgentIsTheRequest")}>
            <select name="priority" defaultValue="NORMAL" className="w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
              {PRIORITIES.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}
            </select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.preferredDueDate")} hint={translateActivities(locale,"activityForm.setADeadlineIfNeeded")}>
            <Input name="dueDate" type="date" className="rounded-xl bg-dtsc-page" />
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.attachments")} hint={translateActivities(locale,"activityForm.addUpToEightFiles")}>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-dtsc-border bg-dtsc-page px-3 py-2 text-sm font-bold text-dtsc-blue">
              <UploadCloud className="h-4 w-4" />
              {translateActivities(locale,"activityForm.addFiles")}
              <input name="attachments__file" type="file" multiple className="sr-only" />
            </label>
          </FormField>
        </div>
        <FormField label={translateActivities(locale,"activityForm.message")} hint={translateActivities(locale,"activityForm.includeTheContextAndExpectedOutcome")}>
          <textarea name="message" required className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" placeholder={translateActivities(locale,"activityForm.describeYourRequest")} />
        </FormField>
        <div className="flex justify-end">
          <Button disabled={submitting} className="rounded-xl bg-[#002b5b] text-white"><Send className="h-4 w-4" />{submitting ? translateActivities(locale,"activityForm.sending") : translateActivities(locale,"activityForm.sendRequest")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function BlockerDialog({ open, onClose, operations, onDone }: { open: boolean; onClose: () => void; operations: CollaboratorOption[]; onDone: DoneHandler }) {
  const locale = useAppLocale();
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmitting(true);
    const response = await activityFetch("/api/activities/blockers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setSubmitting(false);
    if (!response.ok) {
      onDone((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotReportTheBlocker"));
      return;
    }
    form.reset();
    onDone(translateActivities(locale,"activityForm.blockerReportedToTheCOO"));
    onClose();
  }
  return (
    <Dialog open={open} onClose={onClose} title={translateActivities(locale,"activityForm.reportABlocker")} description={translateActivities(locale,"activityForm.describeTheObstacleItsImpactAnd")} className="h-[92dvh] max-w-3xl">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <FormField label={translateActivities(locale,"activityForm.blockerTitle")}><Input name="title" required className="rounded-xl bg-dtsc-page" /></FormField>
          <FormField label={translateActivities(locale,"activityForm.severity")}>
            <select name="severity" defaultValue="MEDIUM" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
              {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}
            </select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.sourceOfTheBlocker")}>
            <select name="sourceType" defaultValue="TASK" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
              {["TASK", "OPERATION", "DEPARTMENT_REQUEST", "HR", "FINANCE", "TECHNICAL", "INFORMATION", "VALIDATION_DELAY", "OTHER"].map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}
            </select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.relatedOperation")}>
            <select name="operationId" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink"><option value="">{translateActivities(locale,"activityForm.none")}</option>{operations.map((operation) => <option key={operation.id} value={operation.id}>{operation.label}</option>)}</select>
          </FormField>
        </div>
        <FormField label={translateActivities(locale,"activityForm.description")}><textarea name="description" required className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
        <FormField label={translateActivities(locale,"activityForm.observedImpact")}><textarea name="impact" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
        <FormField label={translateActivities(locale,"activityForm.actionNeeded")}><textarea name="correctiveAction" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
        <div className="flex justify-end"><Button disabled={submitting} className="rounded-xl bg-[#002b5b] text-white"><CircleAlert className="h-4 w-4" />{submitting ? translateActivities(locale,"activityForm.sendingReport") : translateActivities(locale,"activityForm.report")}</Button></div>
      </form>
    </Dialog>
  );
}

export function ReportDialog({ open, onClose, collaborators, operations, onDone }: { open: boolean; onClose: () => void; collaborators: CollaboratorOption[]; operations: CollaboratorOption[]; onDone: DoneHandler }) {
  const locale = useAppLocale();
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmitting(true);
    const response = await activityFetch("/api/activities/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setSubmitting(false);
    if (!response.ok) {
      onDone((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotSendTheReport"));
      return;
    }
    form.reset();
    onDone(translateActivities(locale,"activityForm.reportSent"));
    onClose();
  }
  return (
    <Dialog open={open} onClose={onClose} title={translateActivities(locale,"activityForm.newOperationsReport")} description={translateActivities(locale,"activityForm.shareAnOperationsReportWithA")} className="h-[92dvh] max-w-4xl">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <FormField label={translateActivities(locale,"activityForm.title")}><Input name="title" required className="rounded-xl bg-dtsc-page" /></FormField>
          <FormField label={translateActivities(locale,"activityForm.reportRecipient")}>
            <select name="recipientEmployeeId" required className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink"><option value="">{translateActivities(locale,"activityForm.select")}</option>{collaborators.map((collaborator) => <option key={collaborator.id} value={collaborator.id}>{collaborator.label}</option>)}</select>
          </FormField>
          <FormField label={translateActivities(locale,"activityForm.reportType")}><select name="reportType" defaultValue="DAILY" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{["DAILY", "WEEKLY", "MONTHLY", "ACTIVITY", "INCIDENT", "BLOCKER", "MEETING", "MISSION", "OTHER"].map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField>
          <FormField label={translateActivities(locale,"activityForm.priority")}><select name="priority" defaultValue="NORMAL" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{PRIORITIES.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField>
          <FormField label={translateActivities(locale,"activityForm.periodStart")}><Input name="periodStart" type="date" className="rounded-xl bg-dtsc-page" /></FormField>
          <FormField label={translateActivities(locale,"activityForm.periodEnd")}><Input name="periodEnd" type="date" className="rounded-xl bg-dtsc-page" /></FormField>
          <FormField label={translateActivities(locale,"activityForm.relatedOperation")}><select name="operationId" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink"><option value="">{translateActivities(locale,"activityForm.none")}</option>{operations.map((operation) => <option key={operation.id} value={operation.id}>{operation.label}</option>)}</select></FormField>
        </div>
        <FormField label={translateActivities(locale,"activityForm.content")}><textarea name="content" required className="min-h-40 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
        <div className="flex justify-end"><Button disabled={submitting} className="rounded-xl bg-[#002b5b] text-white"><FileText className="h-4 w-4" />{submitting ? translateActivities(locale,"activityForm.sendingReport") : translateActivities(locale,"activityForm.sendReport")}</Button></div>
      </form>
    </Dialog>
  );
}

export function WorkflowDialog({ open, onClose, collaborators, operations, onDone }: { open: boolean; onClose: () => void; collaborators: CollaboratorOption[]; operations: CollaboratorOption[]; onDone: DoneHandler }) {
  const locale = useAppLocale();
  const [workflowType, setWorkflowType] = useState("COO_MEETING");
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmitting(true);
    try {
      const payload = await buildWorkflowPayload(new FormData(form), workflowType);
      const response = await activityFetch("/api/activities/collaborator-workflows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        onDone((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotSendTheForm"));
        return;
      }
      form.reset();
      onDone((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.formSent"));
      onClose();
    } catch (error) {
      onDone(error instanceof Error ? error.message : translateActivities(locale,"activityForm.couldNotUploadTheDocument"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={translateActivities(locale,"activityForm.businessForm")} description={translateActivities(locale,"activityForm.scheduleACOOMeetingOrSubmit")} className="h-[94dvh] max-w-5xl">
      <form onSubmit={submit} className="space-y-4">
        <FormField label={translateActivities(locale,"activityForm.form")}>
          <select value={workflowType} onChange={(event) => setWorkflowType(event.target.value)} className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">
            <option value="COO_MEETING">{translateActivities(locale,"activityForm.myMeetingsAndMinutes")}</option>
            <option value="LEGAL_CASE">{translateActivities(locale,"activityForm.submitALegalCase")}</option>
            <option value="LEGAL_CONTRACT">{translateActivities(locale,"activityForm.submitAContractOrAgreement")}</option>
            <option value="LEGAL_RISK">{translateActivities(locale,"activityForm.reportALegalRisk")}</option>
            <option value="LEGAL_DISPUTE">{translateActivities(locale,"activityForm.submitADisputeOrComplaint")}</option>
            <option value="LEGAL_REQUEST">{translateActivities(locale,"activityForm.requestLegalAssistance")}</option>
          </select>
        </FormField>
        {workflowType === "COO_MEETING" ? <MeetingFields collaborators={collaborators} operations={operations} /> : <LegalFields workflowType={workflowType} operations={operations} />}
        <div className="flex justify-end"><Button disabled={submitting} className="rounded-xl bg-[#002b5b] text-white"><Send className="h-4 w-4" />{submitting ? translateActivities(locale,"activityForm.sendingReport") : translateActivities(locale,"activityForm.sendReport")}</Button></div>
      </form>
    </Dialog>
  );
}

function MeetingFields({ collaborators, operations }: { collaborators: CollaboratorOption[]; operations: CollaboratorOption[] }) {
  const locale = useAppLocale();
  return <div className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2">
      <FormField label={translateActivities(locale,"activityForm.meetingTitle")}><Input name="title" required className="rounded-xl bg-dtsc-page" /></FormField>
      <FormField label={translateActivities(locale,"activityForm.meetingType")}><select name="meetingType" defaultValue="COORDINATION" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{["COORDINATION", "STRATEGIC", "OPERATIONAL", "FOLLOW_UP", "TECHNICAL", "FINANCIAL", "HR", "CLIENT", "OTHER"].map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField>
      <FormField label={translateActivities(locale,"activityForm.date")}><Input name="meetingDate" type="date" className="rounded-xl bg-dtsc-page" /></FormField>
      <FormField label={translateActivities(locale,"activityForm.time")}><Input name="meetingTime" className="rounded-xl bg-dtsc-page" /></FormField>
      <FormField label={translateActivities(locale,"activityForm.plannedDuration")}><Input name="duration" className="rounded-xl bg-dtsc-page" /></FormField>
      <FormField label={translateActivities(locale,"activityForm.confidentiality")}><select name="confidentialityLevel" defaultValue="INTERNAL" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{["INTERNAL", "CONFIDENTIAL", "STRATEGIC"].map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField>
      <FormField label={translateActivities(locale,"activityForm.relatedOperation")}><select name="operationId" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink"><option value="">{translateActivities(locale,"activityForm.none")}</option>{operations.map((operation) => <option key={operation.id} value={operation.id}>{operation.label}</option>)}</select></FormField>
      <FormField label={translateActivities(locale,"activityForm.participants")} className="md:col-span-2"><div className="max-h-48 overflow-y-auto border-y border-dtsc-border py-2">{collaborators.length ? <div className="grid gap-2 sm:grid-cols-2">{collaborators.map((collaborator) => <label key={collaborator.id} className="flex min-w-0 items-start gap-2 px-2 py-1 text-sm font-semibold text-dtsc-ink"><input name="participantIds" value={collaborator.id} type="checkbox" className="mt-1 h-4 w-4" /><span className="min-w-0 break-words">{collaborator.label}</span></label>)}</div> : <p className="text-sm text-dtsc-muted">{translateActivities(locale,"activityForm.noColleaguesAvailable")}</p>}</div></FormField>
    </div>
    <FormField label={translateActivities(locale,"activityForm.agenda")}><textarea name="agenda" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
    <FormField label={translateActivities(locale,"activityForm.minutes")}><textarea name="minutes" className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
    <FormField label={translateActivities(locale,"activityForm.decisions")}><textarea name="decisions" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
    <FormField label={translateActivities(locale,"activityForm.actionItems")}><textarea name="generatedTasks" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
    <FormField label={translateActivities(locale,"activityForm.initialComment")}><textarea name="comments" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
  </div>;
}

function LegalFields({ workflowType, operations }: { workflowType: string; operations: CollaboratorOption[] }) {
  const locale = useAppLocale();
  const titleName = workflowType === "LEGAL_REQUEST" ? "subject" : "title";
  const typeConfig = LEGAL_TYPES[workflowType] || { name: "type", values: ["OTHER"] };
  const supportsOperationLink = ["LEGAL_CASE", "LEGAL_RISK", "LEGAL_REQUEST"].includes(workflowType);
  return <div className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2">
      <FormField label={workflowType === "LEGAL_REQUEST" ? translateActivities(locale,"activityForm.subject") : translateActivities(locale,"activityForm.title")}><Input name={titleName} required className="rounded-xl bg-dtsc-page" /></FormField>
      <FormField label={translateActivities(locale,"activityForm.legalCategory")}><select name={typeConfig.name} className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{typeConfig.values.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField>
      {(workflowType === "LEGAL_CONTRACT" || workflowType === "LEGAL_DISPUTE") ? <FormField label={translateActivities(locale,"activityForm.partyInvolved")}><Input name="counterparty" className="rounded-xl bg-dtsc-page" /></FormField> : null}
      {workflowType === "LEGAL_CONTRACT" ? <FormField label={translateActivities(locale,"activityForm.requestedApprovalDate")}><Input name="desiredValidationDate" type="date" className="rounded-xl bg-dtsc-page" /></FormField> : null}
      {workflowType === "LEGAL_REQUEST" ? <FormField label={translateActivities(locale,"activityForm.preferredDeadline")}><Input name="desiredDueDate" type="date" className="rounded-xl bg-dtsc-page" /></FormField> : null}
      {workflowType === "LEGAL_DISPUTE" ? <FormField label={translateActivities(locale,"activityForm.dateOfIncident")}><Input name="occurredAt" type="date" className="rounded-xl bg-dtsc-page" /></FormField> : null}
      {(workflowType === "LEGAL_CASE" || workflowType === "LEGAL_REQUEST") ? <FormField label={translateActivities(locale,"activityForm.priority")}><select name="priority" defaultValue="NORMAL" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{PRIORITIES.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField> : null}
      {workflowType === "LEGAL_RISK" ? <FormField label={translateActivities(locale,"activityForm.urgency")}><select name="urgency" defaultValue="NORMAL" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink">{PRIORITIES.map((value) => <option key={value} value={value}>{formatEnumLabelForLocale(value,locale)}</option>)}</select></FormField> : null}
      <FormField label={translateActivities(locale,"activityForm.attachedDocument")}><label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-dtsc-border bg-dtsc-page px-3 py-2 text-sm font-bold text-dtsc-blue"><UploadCloud className="h-4 w-4" />{translateActivities(locale,"activityForm.addAFile")}<input name={`${fileTargetName(workflowType)}__file`} type="file" className="sr-only" /></label></FormField>
      {supportsOperationLink ? <FormField label={translateActivities(locale,"activityForm.relatedOperation")} hint={translateActivities(locale,"activityForm.selectAnOperationVisibleInActivities")}><select name="linkedOperationId" className="w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink"><option value="">{translateActivities(locale,"activityForm.none")}</option>{operations.map((operation) => <option key={operation.id} value={operation.id}>{operation.label}</option>)}</select></FormField> : null}
    </div>
    {workflowType === "LEGAL_CONTRACT" ? <FormField label={translateActivities(locale,"activityForm.subjectOfTheContract")}><textarea name="subject" required className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField> : <FormField label={translateActivities(locale,"activityForm.legalDescription")}><textarea name="description" required className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>}
    {workflowType === "LEGAL_CASE" ? <FormField label={translateActivities(locale,"activityForm.reasonForTheRequest")}><textarea name="reason" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField> : null}
    {(workflowType === "LEGAL_RISK" || workflowType === "LEGAL_DISPUTE") ? <FormField label={translateActivities(locale,"activityForm.actualOrExpectedImpact")}><textarea name="potentialImpact" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField> : null}
    {workflowType === "LEGAL_CONTRACT" ? <label className="flex items-center gap-2 text-sm font-bold text-dtsc-muted"><input name="strategic" type="checkbox" className="h-4 w-4" />{translateActivities(locale,"activityForm.strategicContractOrCEOSignatureRequired")}</label> : null}
    <FormField label={translateActivities(locale,"activityForm.initialComment")}><textarea name="comments" className="min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink" /></FormField>
  </div>;
}

async function uploadRequestAttachments(values: FormDataEntryValue[]): Promise<ActivityAttachment[]> {
  const files = values.filter((value): value is File => value instanceof File && value.size > 0).slice(0, 8);
  const attachments: ActivityAttachment[] = [];
  for (const file of files) {
    const url = await uploadActivityFile(file);
    attachments.push({ name: file.name, url, type: file.type, size: file.size, uploadedAt: new Date().toISOString() });
  }
  return attachments;
}

async function buildWorkflowPayload(formData: FormData, workflowType: string) {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (key.endsWith("__file") || key === "participantIds" || key === "linkedOperationId") continue;
    payload[key] = String(value);
  }
  payload.workflowType = workflowType;
  payload.participantIds = formData.getAll("participantIds").map(String);
  payload.strategic = formData.get("strategic") === "on";
  const linkedOperationId = String(formData.get("linkedOperationId") || "").trim();
  if (linkedOperationId) {
    payload.linkedEntityType = "OPERATION";
    payload.linkedEntityId = linkedOperationId;
  }
  for (const [key, value] of formData.entries()) {
    if (!key.endsWith("__file") || !(value instanceof File) || value.size === 0) continue;
    payload[key.replace(/__file$/, "")] = await uploadActivityFile(value);
  }
  return payload;
}

async function uploadActivityFile(file: File) {
  const data = new FormData();
  data.set("file", file);
  const response = await activityFetch("/api/activities/files", { method: "POST", body: data });
  const body = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!response.ok || !body?.url) throw new Error(body?.error || `Import impossible pour ${file.name}.`);
  return body.url;
}

function fileTargetName(workflowType: string) {
  return ["LEGAL_CONTRACT", "LEGAL_DISPUTE", "LEGAL_REQUEST"].includes(workflowType) ? "documentUrl" : "attachmentUrl";
}

const REQUEST_TYPES = ["INFORMATION", "DOCUMENT", "VALIDATION", "SUPPORT", "ACTION", "MEETING", "FOLLOW_UP", "OTHER"] as const;
const PRIORITIES = ["LOW", "NORMAL", "HIGH", "CRITICAL"] as const;
const LEGAL_TYPES: Record<string, { name: string; values: string[] }> = {
  LEGAL_CASE: { name: "caseType", values: ["CLIENT_CONTRACT", "SUPPLIER_CONTRACT", "ADMINISTRATIVE_DOCUMENT", "DISPUTE", "COMPLIANCE", "SENSITIVE_DATA", "PARTNERSHIP", "EMPLOYMENT_CONTRACT", "OTHER"] },
  LEGAL_CONTRACT: { name: "contractType", values: ["CLIENT_CONTRACT", "SUPPLIER_CONTRACT", "CONSULTING_CONTRACT", "SERVICE_CONTRACT", "PARTNERSHIP_AGREEMENT", "NDA", "MOU", "TECHNICAL_CONTRACT", "OTHER"] },
  LEGAL_RISK: { name: "source", values: ["CONTRACT", "CLIENT", "SUPPLIER", "EMPLOYEE", "PROJECT", "SENSITIVE_DATA", "MEDICAL_DATA", "FINANCE", "OPERATION", "TECHNICAL", "OTHER"] },
  LEGAL_DISPUTE: { name: "disputeType", values: ["CLIENT", "SUPPLIER", "EMPLOYEE", "PARTNER", "ADMINISTRATION", "TECHNICAL", "FINANCIAL", "OPERATIONAL", "PROJECT", "OTHER"] },
  LEGAL_REQUEST: { name: "requestType", values: ["HR_CONTRACT", "PROJECT_CONTRACT", "SUPPLIER_CONTRACT", "CLIENT_CONTRACT", "OFFICIAL_NOTE", "NDA", "IP_DATA", "DISPUTE", "CONFIDENTIALITY", "SENSITIVE_DATA", "OTHER"] },
};
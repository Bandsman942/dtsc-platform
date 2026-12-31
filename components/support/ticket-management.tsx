"use client";

import { Archive, Hand, Pencil, RefreshCw, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { SupportDataset } from "@/lib/console/console-support";
import { isCompleted } from "@/lib/support-sla";
import { control, errorCopy, label, priorities, supportText, type SupportLocale, type SupportText } from "./support-copy";

type Detail = NonNullable<SupportDataset["detail"]>;

/** What DTSC decides about a ticket. Answering the customer happens in the conversation. */
export function TicketManagement({ ticket, assignees, currentUserId, locale }: { ticket: Detail; assignees: SupportDataset["assignees"]; currentUserId: string; locale: SupportLocale }) {
  const text = supportText(locale);
  const router = useRouter();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState<"edit" | "close" | null>(null);
  const [error, setError] = useState("");
  const [priority, setPriority] = useState<string>(ticket.priority);
  const [reason, setReason] = useState("");
  const finished = isCompleted(ticket.status);

  async function save(change: Record<string, unknown>, done: SupportText) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError("");
    // `pauseSla` travels with every change: a missing value would start the deadlines again.
    const body = { status: ticket.status, pauseSla: Boolean(ticket.slaPausedAt), version: new Date(ticket.updatedAt).toISOString(), ...change };
    const response = await fetch(`/api/support/tickets/${ticket.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    running.current = false;
    setPending(false);
    if (response?.ok) {
      setOpen(null);
      toastSuccess(text(done));
      router.refresh();
      return;
    }
    const message = errorCopy(response?.status ?? 0, locale === "en", (await response?.json().catch(() => null))?.reasonCode);
    if (open) setError(message);
    else toastError(message);
  }
  function edit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save({ priority, assignedToDtscUserId: form.get("owner"), escalationReason: form.get("escalation"), pauseSla: form.has("hold") }, "saved");
  }
  const alert = error ? <p role="alert" className="text-sm text-dtsc-danger">{error}</p> : null;
  const show = (dialog: "edit" | "close") => { setError(""); setOpen(dialog); };

  return (
    <>
      {finished
        ? <Button type="button" variant="outline" disabled={pending} onClick={() => void save({ status: "IN_PROGRESS", pauseSla: false }, "reopened")}><RotateCcw aria-hidden="true" />{text("reopen")}</Button>
        : ticket.assignedToDtscUserId === currentUserId ? null
          : <Button type="button" disabled={pending} onClick={() => void save({ assignedToDtscUserId: currentUserId }, "taken")}><Hand aria-hidden="true" />{text("take")}</Button>}
      {finished ? null : <Button type="button" variant="outline" onClick={() => show("edit")}><Pencil aria-hidden="true" />{text("manage")}</Button>}
      <ActionMenu label={text("more")} orientation="horizontal" items={[
        { key: "refresh", label: text("refresh"), icon: RefreshCw, onSelect: () => router.refresh() },
        { key: "close", label: text("close"), icon: Archive, disabled: finished, separatorBefore: true, onSelect: () => show("close") },
      ]} />

      <Dialog open={open === "edit"} title={text("manageTitle")} onClose={() => setOpen(null)} footer={<>
        <Button type="button" variant="outline" onClick={() => setOpen(null)}>{text("cancel")}</Button>
        <Button type="submit" form="ticket-management" disabled={pending}>{pending ? text("saving") : text("save")}</Button>
      </>}>
        <form id="ticket-management" onSubmit={edit} className="grid min-w-0 gap-5">
          {alert}
          <fieldset className="min-w-0"><legend className="mb-2 text-meta font-medium text-dtsc-ink">{text("priorityField")}</legend><div className="flex flex-wrap gap-2">{priorities.map((value) => <ChoiceChip key={value} name="priority" checked={priority === value} onChange={() => setPriority(value)}>{label(value, locale)}</ChoiceChip>)}</div></fieldset>
          <FormField label={text("owner")}>
            <select name="owner" className={`min-h-11 ${control}`} defaultValue={ticket.assignedToDtscUserId ?? ""}>
              <option value="">{text("nobody")}</option>
              {ticket.assignedToDtscUserId && !assignees.some(({ id }) => id === ticket.assignedToDtscUserId) ? <option value={ticket.assignedToDtscUserId}>{ticket.assignedName ?? "—"}</option> : null}
              {assignees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </FormField>
          <label className="flex min-h-11 min-w-0 items-start gap-3">
            <input type="checkbox" name="hold" defaultChecked={Boolean(ticket.slaPausedAt)} className="mt-1 size-5 shrink-0 accent-dtsc-action" />
            <span className="min-w-0"><span className="block text-sm font-medium text-dtsc-ink">{text("hold")}</span><span className="block text-sm text-dtsc-muted">{text("holdHint")}</span></span>
          </label>
          <FormField label={text("escalation")} hint={text("escalationHint")}><Input multiline rows={3} name="escalation" maxLength={1000} defaultValue={ticket.escalationReason ?? ""} /></FormField>
        </form>
      </Dialog>

      <Dialog open={open === "close"} title={text("close")} description={text("closeText")} onClose={() => setOpen(null)} footer={<>
        <Button type="button" variant="outline" onClick={() => setOpen(null)}>{text("cancel")}</Button>
        <Button type="submit" form="ticket-closing" disabled={pending || !reason.trim()}>{pending ? text("saving") : text("closeAction")}</Button>
      </>}>
        <form id="ticket-closing" onSubmit={(event) => { event.preventDefault(); void save({ status: "CLOSED", resolution: reason.trim() }, "closed"); }} className="grid min-w-0 gap-4">
          {alert}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setReason(text("duplicateText"))}>{text("duplicate")}</Button>
            <Button type="button" variant="outline" onClick={() => setReason(text("noRequestText"))}>{text("noRequest")}</Button>
          </div>
          <FormField label={text("closeReason")} required><Input multiline rows={3} name="closeReason" required maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} /></FormField>
        </form>
      </Dialog>
    </>
  );
}

"use client";

import { NotebookPen, Paperclip, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChoiceChip, ViewSwitch } from "@/components/workspace/view-switch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { SupportDataset } from "@/lib/console/console-support";
import { SUPPORT_FILE_LIMIT } from "@/lib/support-sla";
import { cn } from "@/lib/utils";
import { SupportAssistant } from "./support-assistant";
import { errorCopy, supportText, type SupportLocale } from "./support-copy";

const AFTER = ["WAIT", "KEEP", "RESOLVE"] as const;
export type TicketDraft = { content: string; internal: boolean; mentions: string[]; after: (typeof AFTER)[number] };
const LIMIT = 2000;
const OPEN_MENTION = /@([\p{L}\p{N}\s._-]{0,40})$/u;

/** One field for the customer and for the team. The colour and the button always say who will read it. */
export function TicketComposer({ ticketId, files, staff, mayAnswer, reopens, assignees, currentUserId, locale, pending, onSend }: {
  ticketId: string;
  files: number;
  staff: boolean;
  /** False on a finished ticket: DTSC may still write a note. */
  mayAnswer: boolean;
  reopens: boolean;
  assignees: SupportDataset["assignees"];
  currentUserId: string;
  locale: SupportLocale;
  pending: boolean;
  onSend: (draft: TicketDraft) => Promise<boolean>;
}) {
  const text = supportText(locale);
  const router = useRouter();
  const hintId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState("");
  const [wantsNote, setWantsNote] = useState(false);
  const [after, setAfter] = useState<TicketDraft["after"]>("WAIT");
  const [uploading, setUploading] = useState(false);
  const internal = staff && (wantsNote || !mayAnswer);
  const content = internal ? note : answer;
  const setContent = internal ? setNote : setAnswer;
  const query = internal ? content.match(OPEN_MENTION)?.[1].trim().toLocaleLowerCase() : undefined;
  const colleagues = query === undefined ? [] : assignees.filter(({ id, name }) => id !== currentUserId && name.toLocaleLowerCase().includes(query)).slice(0, 5);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!content.trim() || pending) return;
    const mentions = internal ? assignees.filter(({ name }) => content.toLocaleLowerCase().includes(`@${name.toLocaleLowerCase()}`)).map(({ id }) => id).slice(0, 10) : [];
    if (await onSend({ content: content.trim(), internal, mentions, after })) { setContent(""); setAfter("WAIT"); }
  }
  async function upload(chosen: FileList | null) {
    if (!chosen?.length || uploading) return;
    if (files + chosen.length > SUPPORT_FILE_LIMIT) { toastError(text("attachLimit", SUPPORT_FILE_LIMIT)); return; }
    setUploading(true);
    let sent = 0;
    for (const file of chosen) {
      const body = new FormData();
      body.append("photo", file);
      const response = await fetch(`/api/support/tickets/${ticketId}/attachments`, { method: "POST", body }).catch(() => null);
      if (!response?.ok) { toastError(`${file.name} · ${errorCopy(response?.status ?? 0, locale === "en", (await response?.json().catch(() => null))?.reasonCode)}`); break; }
      sent += 1;
    }
    setUploading(false);
    if (picker.current) picker.current.value = "";
    if (sent) { toastSuccess(text("attached")); router.refresh(); }
  }

  return (
    <form data-ticket-composer onSubmit={submit} className={cn("grid min-w-0 gap-3 rounded-group border p-3 sm:p-4", internal ? "border-dashed border-dtsc-warning/40 bg-dtsc-warning-soft" : "border-dtsc-border bg-dtsc-surface")}>
      {staff && mayAnswer ? <ViewSwitch label={text("answerTo")} items={[
        { label: text("toCustomer"), active: !internal, onSelect: () => setWantsNote(false) },
        { label: text("internal"), active: internal, onSelect: () => setWantsNote(true) },
      ]} /> : null}
      {staff && !internal ? <SupportAssistant ticketId={ticketId} en={locale === "en"} apply={(draft) => setAnswer((current) => `${current}\n${draft}`.trim().slice(0, LIMIT))} /> : null}
      <Input multiline rows={4} name="ticketAnswer" aria-label={text(internal ? "note" : "answer")} aria-describedby={internal ? hintId : undefined} placeholder={text(internal ? "note" : "answer")} required disabled={pending} maxLength={LIMIT} value={content} onChange={(event) => setContent(event.target.value)} />
      {internal ? <p id={hintId} className="text-sm text-dtsc-muted">{text("internalHint")}</p> : null}
      {colleagues.length ? <div className="flex min-w-0 flex-wrap gap-2">{colleagues.map(({ id, name }) => <Button key={id} type="button" variant="outline" onClick={() => setNote((current) => current.replace(OPEN_MENTION, `@${name} `))}>@{name}</Button>)}</div> : null}
      {staff && !internal ? (
        <fieldset className="min-w-0"><legend className="mb-2 text-meta font-medium text-dtsc-ink">{text("after")}</legend><div className="flex flex-wrap gap-2">{AFTER.map((value) => <ChoiceChip key={value} name="after" checked={after === value} onChange={() => setAfter(value)}>{text(`after_${value}`)}</ChoiceChip>)}</div></fieldset>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !content.trim()}>{internal ? <NotebookPen aria-hidden="true" /> : <Send aria-hidden="true" />}{pending ? text("sending") : text(internal ? "addNote" : reopens ? "sendReopen" : staff && after === "RESOLVE" ? "sendResolve" : "send")}</Button>
        {mayAnswer && !reopens && !internal && files < SUPPORT_FILE_LIMIT ? <>
          <input ref={picker} type="file" name="ticketFiles" multiple hidden accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => void upload(event.target.files)} />
          <Button type="button" variant="outline" disabled={uploading} title={text("attachLimit", SUPPORT_FILE_LIMIT)} onClick={() => picker.current?.click()}><Paperclip aria-hidden="true" />{uploading ? text("sending") : text("attach")}</Button>
        </> : null}
        {content.length > LIMIT * 0.8 ? <span className="ml-auto text-meta tabular-nums text-dtsc-muted">{content.length}/{LIMIT}</span> : null}
      </div>
    </form>
  );
}

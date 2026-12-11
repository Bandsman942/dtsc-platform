"use client";
import { useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";

type Note = { note: { content: string; revision: number; updatedAt: string | null }; canEdit: boolean };
export function MeetingPrivateNotePanel({ organizationId, meetingId, groupId, locale }: { organizationId: string; meetingId: string; groupId?: string; locale?: string | null }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Note | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "error" | "conflict" | null>(null);
  const active = useRef<AbortController | null>(null);
  const endpoint = `/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(meetingId)}/coordination?privateNote=1${groupId ? `&groupId=${encodeURIComponent(groupId)}` : ""}`;
  const t = (key: "title" | "help" | "open" | "close" | "field" | "saved" | "error" | "conflict" | "reload") => enterpriseCoreT(locale, `meetings.privateNote.${key}`);
  useEffect(() => () => active.current?.abort(), []);
  async function request(save = false) {
    if (busy) return;
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal, ...(save && data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: draft, revision: data.note.revision }) } : {}) });
      const body = await response.json().catch(() => null) as (Note & { error?: string }) | null;
      if (controller.signal.aborted) return;
      if (!response.ok || !body?.note) {
        if (response.status === 403 || response.status === 401 || response.status === 404) { setData(null); setDraft(""); }
        setNotice(body?.error === "MEETING_NOTE_CONFLICT" ? "conflict" : "error"); return;
      }
      setData(body); setDraft(body.note.content); if (save) setNotice("saved");
    } catch { if (!controller.signal.aborted) setNotice("error"); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  function toggle() {
    if (open) { active.current?.abort(); setData(null); setDraft(""); setBusy(false); setNotice(null); setOpen(false); }
    else { setOpen(true); void request(); }
  }
  return <section data-meeting-private-note className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
    <h4 className="flex items-center gap-2 font-semibold text-dtsc-ink"><LockKeyhole className="h-4 w-4 text-dtsc-blue" />{t("title")}</h4>
    <p className="text-xs text-dtsc-muted">{t("help")}</p>
    <Button type="button" variant="outline" className="w-fit" aria-expanded={open} onClick={toggle}>{t(open ? "close" : "open")}</Button>
    {open ? <div className="grid min-w-0 gap-2">
      {busy ? <p role="status" className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "common.loading")}</p> : null}
      {data ? <label className="grid gap-1 text-sm"><span>{t("field")}</span><textarea value={draft} onChange={e => setDraft(e.target.value)} maxLength={20000} disabled={!data.canEdit || busy} className="min-h-32 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm" /></label> : null}
      <div className="flex flex-wrap gap-2" data-responsive-actions>{data?.canEdit ? <Button type="button" disabled={busy || notice === "conflict" || draft === data.note.content} onClick={() => void request(true)}>{enterpriseCoreT(locale, "common.save")}</Button> : null}{notice === "conflict" || notice === "error" ? <Button type="button" variant="outline" disabled={busy} onClick={() => void request()}>{t("reload")}</Button> : null}</div>
      {notice ? <p role={notice === "saved" ? "status" : "alert"} className={notice === "saved" ? "text-sm text-emerald-700 dark:text-emerald-400" : "text-sm text-amber-700 dark:text-amber-400"}>{t(notice)}</p> : null}
    </div> : null}
  </section>;
}

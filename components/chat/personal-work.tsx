"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, FilePenLine, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { calendarFile, durations, plannerPath, proposedSlots, type DraftSlot, type Review, type Slot, type Week } from "@/lib/ai/personal-agenda";

type Doc = { id: string; title: string; versionNumber: number };
type Tab = "week" | "create" | "drafts";
type Result = { documents?: Doc[]; review?: Review; ok?: boolean; error?: string } & Partial<Week>;
const templates = ["plan", "report", "quote", "letter", "strategy", "analyze"] as const;
async function request(data: object, signal?: AbortSignal): Promise<Result> {
  const response = await fetch(plannerPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "error");
  return body;
}

export function PersonalDocumentPicker({ locale, value, onChange, disabled }: {
  locale: string; value: string | null; onChange: (value: string | null) => void; disabled: boolean;
}) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [query, setQuery] = useState("");
  const [state, setState] = useState("loading");
  const t = (key: string) => translate(locale, "personalWork." + key);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState("loading");
      void request({ action: "documents", query, current: value }, controller.signal).then(r => {
        if (!controller.signal.aborted) { setDocs(r.documents || []); setState(""); }
      }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    }, 280);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value, query]);
  return <div className="my-3 grid min-w-0 gap-2">
    <Input type="search" aria-label={t("find")} placeholder={t("find")} value={query} disabled={disabled}
      maxLength={100} onChange={e => setQuery(e.target.value)} />
    <div className="grid min-w-0 gap-1 font-medium">
      <span>{t("focus")}</span>
      <Select value={value || "__all__"} disabled={disabled} onValueChange={v => onChange(v === "__all__" ? null : v)}>
        <SelectTrigger aria-label={t("focus")} className="min-h-11 w-full min-w-0 max-w-full"><SelectValue /></SelectTrigger>
        <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
          <SelectItem value="__all__">{t("all")}</SelectItem>
          {value && !docs.some(d => d.id === value) && <SelectItem value={value}>{t(state || "missingDocument")}</SelectItem>}
          {docs.map(doc => <SelectItem key={doc.id} value={doc.id}>{doc.title} · v{doc.versionNumber}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
    <p role="status" className="text-xs">{t(state || "documentHelp")}</p>
  </div>;
}

export function PersonalWork({ locale, conversationId, onPrompt, onMemory, canDraft, answer, showIdeas }: {
  locale: string; conversationId: string; onPrompt: (text: string) => void; onMemory: () => void;
  canDraft: boolean; answer: string; showIdeas: boolean;
}) {
  const [tab, setTab] = useState<Tab | null>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState<DraftSlot>({ title: "", minutes: 60, local: "" });
  const [review, setReview] = useState<Review | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const t = (key: string) => translate(locale, "personalWork." + key);
  useEffect(() => () => controller.current?.abort(), []);
  const run = useCallback(async (data: object, success: (r: Result) => void) => {
    if (controller.current) return;
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError("");
    try {
      const result = await request(data, c.signal);
      if (!c.signal.aborted) success(result);
    } catch (e) {
      if (!c.signal.aborted) {
        const code = e instanceof Error ? e.message : "";
        setError(["expired", "invalid", "forbidden", "busy", "missing", "zone", "limited"].includes(code) ? code : "error");
      }
    } finally {
      if (controller.current === c) { controller.current = null; setBusy(false); }
    }
  }, []);
  const refresh = (n: number) => void run({ action: "week", offset: n, conversationId: conversationId || null }, result => {
    setOffset(n);
    setWeek(result as Week);
  });
  const close = () => {
    controller.current?.abort();
    controller.current = null;
    setTab(null); setReview(null); setNotice(""); setError(""); setBusy(false); setWeek(null);
    setDraft({ title: "", minutes: 60, local: "" });
  };
  const choose = (item: DraftSlot) => {
    setDraft(item); setNotice(""); setError(""); setTab("create");
  };
  const preview = (data: object) => void run(data, result => {
    setNotice(""); setReview(result.review || null);
  });
  const confirm = async () => {
    if (!review) return;
    let saved = false;
    await run({ action: "confirm", review, confirmed: true }, result => {
      if (!result.ok) return;
      saved = true;
      setNotice(review.action === "create" ? "added" : "removed");
      setReview(null); setWeek(null); setTab("week");
      setDraft({ title: "", minutes: 60, local: "" });
    });
    if (saved) refresh(Math.max(0, Math.floor((Date.parse(review.startsAt) - Date.now()) / 604800000)));
  };
  const when = (s: Slot) => {
    const format = new Intl.DateTimeFormat(locale, { timeZone: week?.timeZone, dateStyle: "medium", timeStyle: "short" });
    return format.format(new Date(s.startsAt)) + " – " + format.format(new Date(s.endsAt));
  };
  const ideas = (slots: DraftSlot[], label: string) => slots.length ? <section className="grid min-w-0 gap-1">
    <h3 className="text-sm font-semibold">{t(label)}</h3>
    {slots.map(s => <Button key={s.title + s.local} disabled={busy} variant="outline" className="justify-start text-left" onClick={() => choose(s)}>
      <Plus aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{s.title}<span className="block text-xs text-dtsc-muted">{s.local.replace("T", " ")} · {s.minutes} min</span></span>
    </Button>)}
  </section> : null;
  const download = () => {
    if (!week?.entries.length) return;
    const url = URL.createObjectURL(new Blob([calendarFile(week.entries)], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "DTSC-" + week.today + ".ics"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  return <>
    <Button type="button" variant="ghost" aria-haspopup="dialog" aria-label={t("work")} title={t("work")}
      className="shrink-0 px-2" onClick={() => { setTab("week"); setOffset(0); refresh(0); }}>
      <CalendarDays aria-hidden="true" /><span className="hidden md:inline">{t("work")}</span>
    </Button>
    {tab && <Dialog open title={t("work")} onClose={() => { if (!busy || !review) close(); }}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 text-sm text-dtsc-ink [overflow-wrap:anywhere]">
        {review ? <>
          <h3 className="font-semibold">{t(review.action === "create" ? "approve" : "remove")}</h3>
          <p className="font-semibold">{review.title}</p>
          <p>{when(review)} · {week?.timeZone}</p>
          <p className="text-dtsc-muted">{t("expiry")}</p>
          <div data-responsive-actions className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => { setReview(null); setError(""); }}>{t("back")}</Button>
            <Button variant={review.action === "cancel" ? "destructive" : "default"} disabled={busy || error === "expired"} onClick={() => void confirm()}>{t(review.action === "create" ? "approve" : "remove")}</Button>
          </div>
        </> : <>
          <div data-responsive-actions className="flex flex-wrap gap-1 border-b border-dtsc-border pb-2">
            {(["week", "create", "drafts"] as const).map(key => <Button key={key} variant={tab === key ? "secondary" : "ghost"} size="sm"
              aria-pressed={tab === key} disabled={busy || (key === "create" && !week)}
              onClick={() => { setTab(key); setError(""); setNotice(""); if (key === "week" && !week) refresh(offset); }}>{t(key === "week" ? "agenda" : key)}</Button>)}
          </div>
          {notice && <p role="status" className="font-medium">{t(notice)}</p>}
          {tab === "drafts" ? <>
            <p>{t("draftHelp")}</p>
            {!canDraft && <p role="status">{t("occupied")}</p>}
            <div className="grid gap-2 sm:grid-cols-2">{templates.map(key => <Button key={key} variant="outline" disabled={!canDraft}
              onClick={() => { close(); onPrompt(t(key + "Prompt") + "\n" + t("guard")); }}><FilePenLine aria-hidden="true" />{t(key)}</Button>)}</div>
          </> : tab === "create" && week ? <>
            <label>{t("title")}<Input value={draft.title} maxLength={120} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
            <label>{t("start")} · {week.timeZone}<Input className="min-w-0 max-w-full" type="datetime-local" value={draft.local} onChange={e => setDraft({ ...draft, local: e.target.value })} /></label>
            <fieldset className="min-w-0">
              <legend>{t("duration")}</legend>
              <div className="mt-1 grid grid-cols-3 gap-1 sm:grid-cols-6">{durations.map(minutes =>
                <Button key={minutes} variant={draft.minutes === minutes ? "default" : "outline"} aria-pressed={draft.minutes === minutes}
                  onClick={() => setDraft({ ...draft, minutes })}>{minutes}</Button>)}</div>
            </fieldset>
            <Button disabled={busy || !draft.title.trim() || !draft.local} onClick={() => preview({ action: "preview", ...draft, timeZone: week.timeZone })}>{t("review")}</Button>
          </> : week && <>
            <p className="text-xs text-dtsc-muted">{t("private")}</p>
            <div className="flex items-center justify-between gap-2">
              <Button variant="outline" size="icon" disabled={busy || offset === 0} aria-label={t("previous")} onClick={() => refresh(offset - 1)}><ChevronLeft /></Button>
              <span className="text-center font-medium">{t("week")} · {week.today}<br />{week.timeZone}</span>
              <Button variant="outline" size="icon" disabled={busy || offset >= 51} aria-label={t("next")} onClick={() => refresh(offset + 1)}><ChevronRight /></Button>
            </div>
            {!week.entries.length && <p>{t("empty")}</p>}
            {week.entries.map(e => <div key={e.id} data-agenda-entry className="flex flex-wrap items-center gap-1 border-b border-dtsc-border py-1">
              <div className="min-w-0 flex-1"><strong>{e.title}</strong><p className="text-xs text-dtsc-muted">{when(e)}</p></div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => preview({ action: "remove", id: e.id })}>{t("cancel")}</Button>
            </div>)}
            {week.hasMore && <p>{t("more")}</p>}
            {!!week.entries.length && <div><Button variant="outline" onClick={download}>{t("export")}</Button><p className="mt-1 text-xs text-dtsc-muted">{t("exportNote")}</p></div>}
            {week.goal && <p><strong>{t("goal")}</strong> · {week.goal}</p>}
            {ideas(week.suggestions, "suggestions")}
            {!showIdeas && <p className="text-xs text-dtsc-muted">{t("suggestHelp")}</p>}
            {offset === 0 && ideas(proposedSlots(answer), "offer")}
          </>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} variant="outline" onClick={() => { close(); onMemory(); }}>{t("editMemory")}</Button>
            {tab === "week" && <Button disabled={busy} variant="ghost" onClick={() => refresh(offset)}>{t("reload")}</Button>}
          </div>
        </>}
        {busy && <span role="status">{t("loading")}</span>}
        {error && <p role="alert" className="text-dtsc-danger">{t(error)}</p>}
      </div>
    </Dialog>}
  </>;
}

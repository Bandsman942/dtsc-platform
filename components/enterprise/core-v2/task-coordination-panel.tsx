"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Link2, Plus, X } from "lucide-react";
import { statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { professionalErpDate, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalSearch, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import type { ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { workError, workStatus, workText, type TaskRecord, type TaskRow } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";

/** What a task is made of: the points to tick, what blocks it, and the tasks it waits for. */
export function TaskCoordinationPanel({ endpoint, task, locale, onChanged, onOpenTask, start }: { endpoint: string; task: TaskRecord; locale: ProfessionalErpLocale; onChanged: () => void; onOpenTask: (id: string, title: string) => void; start: (act: ProjectAct) => void }) {
  const t = workText(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [linking, setLinking] = useState(false);
  // A tick shows at once; the answer of the server replaces it.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  useEffect(() => { setTicked({}); }, [task.points]);
  const isDone = (point: TaskRecord["points"][number]) => ticked[point.id] ?? point.isCompleted;
  const tick = async (point: TaskRecord["points"][number], completed: boolean) => { setTicked((held) => ({ ...held, [point.id]: completed })); if (!await send({ action: "TOGGLE_CHECKLIST", checklistItemId: point.id, completed })) setTicked((held) => ({ ...held, [point.id]: point.isCompleted })); };
  const url = `${endpoint}/${task.id}/coordination`;

  async function send(body: Record<string, unknown>) {
    if (busy) return false;
    setBusy(true); setError("");
    try { await professionalMutation(url, body); onChanged(); return true; }
    catch (issue) { setError(workError(locale, issue).message); return false; }
    finally { setBusy(false); }
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    if (await send({ action: "ADD_CHECKLIST", title: title.trim(), position: Math.max(0, ...task.points.map((point) => point.position + 1)) })) setTitle("");
  }
  const solve = (blocker: TaskRecord["blockers"][number]) => () => start({
    about: blocker.reason, title: t("t.solveTitle"), consequence: t("t.solveTold"), confirmLabel: t("t.solve"), reason: "required", done: t("t.done.other"),
    write: async (form) => { try { await professionalMutation(url, { action: "RESOLVE_BLOCKER", blockerId: blocker.id, resolutionComment: String(form.get("reason") || "").trim() }); } catch (issue) { throw workError(locale, issue); } },
  });
  const done = task.points.filter(isDone).length;
  const ordered = [...task.links].sort((left, right) => Number(right.waitsFor) - Number(left.waitsFor));

  return <>
    {error ? <ProfessionalError message={error} notify={false} /> : null}
    {task.blockers.length ? <RecordSection title={t("t.blockers")} count={task.blockers.filter((blocker) => blocker.status === "OPEN").length}>
      <BusinessList ariaLabel={t("t.blockers")}>{task.blockers.map((blocker) => {
        const open = blocker.status === "OPEN";
        return <BusinessListItem key={blocker.id} title={blocker.reason} status={<StatusBadge tone={open ? "danger" : "success"}>{open ? t("t.blockedBecause") : statusLabel(locale, blocker.status)}</StatusBadge>}
          meta={[blocker.createdByName ? t("t.blockedSince", { date: professionalErpDate(blocker.createdAt, locale), name: blocker.createdByName }) : professionalErpDate(blocker.createdAt, locale), open && blocker.responsibleName ? t("t.blockerFor", { name: blocker.responsibleName }) : ""].filter(Boolean).join(" · ")}
          description={blocker.resolutionComment ? t("solvedBy", { reason: blocker.resolutionComment }) : undefined}
          actions={open && task.canEdit ? <Button type="button" variant="outline" disabled={busy} onClick={solve(blocker)}><CheckCircle2 aria-hidden="true" />{t("t.solve")}</Button> : undefined} />;
      })}</BusinessList>
    </RecordSection> : null}

    {task.points.length || task.canEdit ? <RecordSection title={t("t.checklist")}>
      {task.points.length ? <p className="text-meta text-dtsc-muted">{t("t.points", { done, total: task.points.length })}</p> : <p className="text-meta text-dtsc-muted">{t("t.checklistNone")}</p>}
      {task.points.length ? <ul className="grid min-w-0 divide-y divide-dtsc-border" data-task-checklist>{task.points.map((point) => <li key={point.id} className="flex min-w-0 items-center gap-2">
        <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 text-body text-dtsc-ink">
          <input type="checkbox" checked={isDone(point)} disabled={busy || !task.canEdit} onChange={(event) => void tick(point, event.target.checked)} className="size-5 shrink-0" />
          <span className={`min-w-0 [overflow-wrap:anywhere]${isDone(point) ? " text-dtsc-muted line-through" : ""}`}>{point.title}</span>
        </label>
        {task.canEdit ? <Button type="button" variant="ghost" className="min-w-11 px-0 text-dtsc-muted" aria-label={t("t.removePoint", { name: point.title })} disabled={busy} onClick={() => void send({ action: "DELETE_CHECKLIST", checklistItemId: point.id })}><X aria-hidden="true" /></Button> : null}
      </li>)}</ul> : null}
      {task.canEdit ? <form onSubmit={(event) => void add(event)} className="flex min-w-0 items-center gap-2">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} aria-label={t("t.newPoint")} placeholder={t("t.newPoint")} maxLength={240} autoComplete="off" className="min-w-0 flex-1" />
        <Button type="submit" variant="outline" disabled={busy || !title.trim()}><Plus aria-hidden="true" />{t("add")}</Button>
      </form> : null}
    </RecordSection> : null}

    {task.links.length || task.canEdit ? <RecordSection title={t("t.links")} count={task.links.length} open={task.links.length > 0}>
      {ordered.length ? <BusinessList ariaLabel={t("t.links")}>{ordered.map((link) => <BusinessListItem key={link.id} title={link.task?.title || t("t.hiddenTask")} meta={t(link.waitsFor ? "t.waitsFor" : "t.awaitedBy")}
        status={link.task ? <StatusBadge tone={link.task.status === "DONE" ? "success" : "neutral"}>{workStatus(locale, link.task.status)}</StatusBadge> : undefined}
        onOpen={link.task ? () => onOpenTask(link.task!.id, link.task!.title) : undefined} openLabel={link.task ? t("open", { name: link.task.title }) : undefined}
        actions={task.canEdit && link.waitsFor ? <ContextActions label={t("actionsFor", { name: link.task?.title || t("t.hiddenTask") })} actions={[{ id: "remove", label: t("remove"), icon: X, destructive: true, disabled: busy, onSelect: () => void send({ action: "REMOVE_DEPENDENCY", dependencyId: link.id }) }]} /> : undefined} />)}</BusinessList>
        : <p className="text-meta text-dtsc-muted">{t("t.linksNone")}</p>}
      {!task.canEdit ? null : linking ? <TaskFinder endpoint={endpoint} locale={locale} excluded={[task.id, ...task.links.flatMap((link) => link.task ? [link.task.id] : [])]} busy={busy} onClose={() => setLinking(false)}
        onPick={async (id) => { if (await send({ action: "ADD_DEPENDENCY", predecessorTaskId: id })) setLinking(false); }} />
        : <Button type="button" variant="outline" className="w-fit" onClick={() => setLinking(true)}><Link2 aria-hidden="true" />{t("t.addLink")}</Button>}
    </RecordSection> : null}
  </>;
}

/** The task to wait for is found by its name, among the ones this person can read. */
function TaskFinder({ endpoint, locale, excluded, busy, onPick, onClose }: { endpoint: string; locale: ProfessionalErpLocale; excluded: string[]; busy: boolean; onPick: (id: string) => Promise<void>; onClose: () => void }) {
  const t = workText(locale);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<TaskRow[] | null>(null);
  useEffect(() => {
    const words = search.trim();
    if (words.length < 2) { setFound(null); return; }
    let active = true;
    const timer = window.setTimeout(() => {
      professionalRequest<{ items: TaskRow[] }>(`${endpoint}?${new URLSearchParams({ search: words, page: "1", pageSize: "20" })}`)
        .then((body) => { if (active) setFound(body.items); }).catch(() => { if (active) setFound([]); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [endpoint, search]);
  const items = found?.filter((task) => !excluded.includes(task.id) && task.status !== "CANCELLED").slice(0, 8);
  return <div className="grid min-w-0 gap-2" data-task-finder>
    <p className="text-meta text-dtsc-muted">{t("t.addLinkHelp")}</p>
    <div className="flex min-w-0 items-center gap-2"><div className="min-w-0 flex-1"><ProfessionalSearch value={search} onChange={setSearch} label={t("t.findTask")} placeholder={t("t.findTask")} /></div><Button type="button" variant="ghost" className="min-w-11 px-0" aria-label={t("closeSearch")} onClick={onClose}><X aria-hidden="true" /></Button></div>
    {items?.length ? <BusinessList ariaLabel={t("t.findTask")}>{items.map((task) => <BusinessListItem key={task.id} title={task.title} meta={[workStatus(locale, task.status), task.assigneeName].filter(Boolean).join(" · ")} actions={<Button type="button" variant="outline" disabled={busy} aria-label={`${t("add")} ${task.title}`} onClick={() => void onPick(task.id)}>{t("add")}</Button>} />)}</BusinessList>
      : items ? <p className="text-meta text-dtsc-muted" role="status">{t("t.noTaskFound")}</p> : null}
  </div>;
}

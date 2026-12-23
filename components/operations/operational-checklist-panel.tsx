"use client";

import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateActivities } from "@/lib/i18n";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, Circle, ListChecks, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { OperationalObjectType } from "@/lib/operational-access";

async function safeFetch(input:string, init:RequestInit) {
  try{return await fetch(input,init)}catch{return new Response(null,{status:503})}
}

type ChecklistItem = {
  id: string;
  label: string;
  position: number;
  completed: boolean;
  completedAt: string | null;
  completedById: string | null;
};

type ChecklistState = {
  items: ChecklistItem[];
  completed: number;
  total: number;
  progress: number;
  canManage: boolean;
  derivedTotal?: number;
  derivedCompleted?: number;
  openLinkedTasks?: number;
};

export function OperationalChecklistPanel({
  objectType,
  objectId,
  title,
  onProgressChange,onSaved,
}: {
  objectType: OperationalObjectType;
  objectId: string;
  title?: string;
  onSaved?:()=>void;
  onProgressChange?: (progress: number) => void;
}) {
  const locale = useAppLocale();
  const [state, setState] = useState<ChecklistState>({ items: [], completed: 0, total: 0, progress: 0, canManage: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useToastMessage(message);

  const load = useCallback(async () => {
    setLoading(true);
    const query = new URLSearchParams({ objectType, objectId });
    const response = await safeFetch(`/api/operations/checklists?${query.toString()}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as ChecklistState & { message?: string } | null;
    if (response.ok && body) {
      setState(body);
      onProgressChange?.(body.progress);
    } else {
      setMessage((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotLoadTheChecklist"));
    }
    setLoading(false);
  }, [objectId, objectType, onProgressChange,locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedItems = useMemo(() => [...state.items].sort((a, b) => a.position - b.position), [state.items]);

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement=event.currentTarget;
    const form = new FormData(event.currentTarget);
    const label = String(form.get("label") || "").trim();
    if (!label) return;
    setSaving(true);
    const response = await safeFetch("/api/operations/checklists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objectType, objectId, label }),
    });
    const body = (await response.json().catch(() => null)) as ChecklistState & { message?: string } | null;
    if (response.ok && body) {
      setState((current) => ({ ...body, canManage: current.canManage }));
      onProgressChange?.(body.progress);
      onSaved?.();
      formElement.reset();
      setMessage(translateActivities(locale,"activityForm.itemAdded"));
    } else {
      setMessage((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotAddTheItem"));
    }
    setSaving(false);
  }

  async function toggle(item: ChecklistItem) {
    if (!state.canManage) return;
    setSaving(true);
    const response = await safeFetch("/api/operations/checklists", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, completed: !item.completed }),
    });
    const body = (await response.json().catch(() => null)) as ChecklistState & { message?: string } | null;
    if (response.ok && body) {
      setState((current) => ({ ...body, canManage: current.canManage }));
      onProgressChange?.(body.progress);
      onSaved?.();
    } else {
      setMessage((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.updateFailed"));
    }
    setSaving(false);
  }

  async function remove(item: ChecklistItem) {
    if (!state.canManage) return;
    setSaving(true);
    const response = await safeFetch("/api/operations/checklists", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id }),
    });
    const body = (await response.json().catch(() => null)) as ChecklistState & { message?: string } | null;
    if (response.ok && body) {
      setState((current) => ({ ...body, canManage: current.canManage }));
      onProgressChange?.(body.progress);
      onSaved?.();
      setMessage(translateActivities(locale,"activityForm.itemRemoved"));
    } else {
      setMessage((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotRemoveTheItem"));
    }
    setSaving(false);
  }

  return (
    <section className="min-w-0 rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-cyan-600" />
            <h4 className="font-black text-dtsc-ink">{title ?? translateActivities(locale,"desk.checklist")}</h4>
          </div>
          <p className="mt-1 text-xs leading-5 text-dtsc-muted">
            {translateActivities(locale,"activityForm.calculatedProgress")} {state.derivedCompleted ?? state.completed}/{state.derivedTotal ?? state.total} {translateActivities(locale,"activityForm.tasksOrResultsCompleted")}
            {state.openLinkedTasks ? ` ${state.openLinkedTasks} ${locale==="en"?"linked tasks still open.":"tâche(s) liée(s) encore ouverte(s)."}` : ""}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-dtsc-surface px-3 py-1.5 text-sm font-bold text-dtsc-ink">{state.progress}%</span>
      </div>

      <div className="mt-4 h-2 overflow-hidden rounded-full bg-dtsc-surface" role="progressbar" aria-valuenow={state.progress} aria-valuemin={0} aria-valuemax={100} aria-label={translateActivities(locale,"desk.progress")}>
        <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${state.progress}%` }} />
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-dtsc-muted">{translateActivities(locale,"activityForm.loadingChecklist")}</p>
      ) : (
        <div className="mt-4 space-y-2">
          {sortedItems.map((item) => (
            <div key={item.id} className="flex min-w-0 items-start gap-3 rounded-xl border border-dtsc-border bg-dtsc-surface p-3">
              <button
                type="button"
                onClick={() => void toggle(item)}
                disabled={!state.canManage || saving}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-dtsc-blue disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={locale==="en" ? `Mark ${item.label} as ${item.completed?"incomplete":"complete"}` : item.completed ? `Marquer ${item.label} comme non réalisé` : `Marquer ${item.label} comme réalisé`}
              >
                {item.completed ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={`break-words text-sm font-bold ${item.completed ? "text-dtsc-muted line-through" : "text-dtsc-ink"}`}>{item.label}</p>
                {item.completedAt ? <p className="mt-1 text-xs text-dtsc-muted">{translateActivities(locale,"activityForm.completedOn")} {new Date(item.completedAt).toLocaleString(locale==="en"?"en-US":"fr-FR")}</p> : null}
              </div>
              {state.canManage ? (
                <Button type="button" variant="ghost" size="icon" onClick={() => void remove(item)} disabled={saving} className="shrink-0 rounded-xl text-red-700 dark:text-red-300" aria-label={`${translateActivities(locale,"activityForm.delete")} ${item.label}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          ))}
          {!sortedItems.length ? <p className="rounded-xl border border-dashed border-dtsc-border p-4 text-center text-sm text-dtsc-muted">{translateActivities(locale,"activityForm.noResultsYetAddAnItem")}</p> : null}
        </div>
      )}

      {state.canManage ? (
        <form onSubmit={addItem} className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row">
          <Input name="label" required minLength={2} maxLength={300} placeholder={translateActivities(locale,"activityForm.addAnExpectedResult")} className="h-11 min-w-0 rounded-xl bg-dtsc-surface" />
          <Button type="submit" disabled={saving} className="h-11 shrink-0 rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">
            <Plus className="h-4 w-4" /> {translateActivities(locale,"activityForm.add")}
          </Button>
        </form>
      ) : (
        <p className="mt-4 text-xs font-bold text-dtsc-muted">{translateActivities(locale,"activityForm.readOnlyYouCannotEditThis")}</p>
      )}
    </section>
  );
}

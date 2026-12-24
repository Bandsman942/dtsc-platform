"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useRef } from "react";
import { PlaceFields, type DashboardCopyTexts, type DashboardPlace } from "@/components/dashboard/dashboard-indicators";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { dashboardPeriods, type DashboardPreferences, type DashboardWidgetId, type DashboardZone } from "@/lib/dashboard/registry";

function moveTo<T,>(items: T[], from: number, to: number) {
  if (from < 0 || to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  const [selected] = next.splice(from, 1);
  next.splice(to, 0, selected);
  return next;
}

function toggle<T,>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function DashboardLayoutDialog({ draft, setDraft, copy, availableZones, hasWidgets, sites, departments, warehouses, saving, message, onSave, onRestore }: {
  draft: DashboardPreferences | null;
  setDraft: (next: DashboardPreferences | null) => void;
  copy: DashboardCopyTexts;
  availableZones: DashboardZone[];
  hasWidgets: boolean;
  sites: DashboardPlace[];
  departments: DashboardPlace[];
  warehouses: DashboardPlace[];
  saving: boolean;
  message: string;
  onSave: () => void;
  onRestore: () => void;
}) {
  const dragged = useRef<DashboardWidgetId | null>(null);
  const zones = draft?.zones.filter((zone) => availableZones.includes(zone)) ?? [];
  const row = "flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2";

  return (
    <Dialog open={draft !== null} onClose={() => { if (!saving) setDraft(null); }} title={copy.customize} footer={<>
      <Button type="button" variant="outline" disabled={saving} onClick={onRestore}>{copy.restore}</Button>
      <Button type="button" disabled={saving} onClick={onSave}>{saving ? copy.saving : copy.save}</Button>
    </>}>
      {draft ? <div className="grid min-w-0 gap-6">
        {hasWidgets ? <fieldset className="min-w-0">
          <legend className="mb-2 text-heading text-dtsc-ink">{copy.period}</legend>
          <div className="flex min-w-0 flex-wrap gap-2">
            {dashboardPeriods.filter((period) => period !== "date" && period !== "custom").map((period) => <ChoiceChip key={period} name="default-period" checked={draft.period === period} onChange={() => setDraft({ ...draft, period })}>{copy[period]}</ChoiceChip>)}
          </div>
        </fieldset> : null}
        <PlaceFields copy={copy} sites={sites} departments={departments} warehouses={warehouses} value={draft} onChange={(next) => setDraft({ ...draft, ...Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value || undefined])) })} />
        <fieldset className="min-w-0">
          <legend className="text-heading text-dtsc-ink">{copy.zones}</legend>
          <div className="divide-y divide-dtsc-border">
            {zones.map((zone, index) => <div key={zone} className={row}>
              <span className="min-w-0 flex-1 break-words text-body text-dtsc-ink">{copy[zone]}</span>
              <MoveButtons label={copy[zone]} copy={copy}
                up={index ? () => setDraft({ ...draft, zones: moveTo(draft.zones, draft.zones.indexOf(zone), draft.zones.indexOf(zones[index - 1])) }) : undefined}
                down={index < zones.length - 1 ? () => setDraft({ ...draft, zones: moveTo(draft.zones, draft.zones.indexOf(zone), draft.zones.indexOf(zones[index + 1])) }) : undefined} />
            </div>)}
          </div>
        </fieldset>
        {hasWidgets ? <fieldset className="min-w-0">
          <legend className="text-heading text-dtsc-ink">{copy.widgets}</legend>
          <div className="divide-y divide-dtsc-border">
            {draft.order.map((id, index) => <div key={id} draggable className={row}
              onDragStart={(event) => { dragged.current = id; event.dataTransfer.setData("text/plain", id); }}
              onDragEnd={() => { dragged.current = null; }}
              onDragOver={(event) => { if (dragged.current) event.preventDefault(); }}
              onDrop={(event) => { event.preventDefault(); if (dragged.current) setDraft({ ...draft, order: moveTo(draft.order, draft.order.indexOf(dragged.current), index) }); dragged.current = null; }}>
              <span className={"min-w-0 flex-1 basis-40 break-words text-body font-medium " + (draft.hidden.includes(id) ? "text-dtsc-muted" : "text-dtsc-ink")}>{copy[id]}</span>
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                <label className="flex min-h-11 items-center gap-2 px-2 text-meta text-dtsc-ink"><input type="checkbox" className="size-5 accent-dtsc-accent" checked={draft.wide.includes(id)} onChange={() => setDraft({ ...draft, wide: toggle(draft.wide, id) })} />{copy.resize}</label>
                <Button type="button" variant="ghost" className="px-2 text-dtsc-blue" aria-label={`${draft.hidden.includes(id) ? copy.show : copy.hide} ${copy[id]}`} onClick={() => setDraft({ ...draft, hidden: toggle(draft.hidden, id) })}>{draft.hidden.includes(id) ? copy.show : copy.hide}</Button>
                <MoveButtons copy={copy} label={copy[id]} up={index ? () => setDraft({ ...draft, order: moveTo(draft.order, index, index - 1) }) : undefined} down={index < draft.order.length - 1 ? () => setDraft({ ...draft, order: moveTo(draft.order, index, index + 1) }) : undefined} />
              </div>
            </div>)}
          </div>
        </fieldset> : null}
        <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" className="size-5 accent-dtsc-accent" checked={draft.density === "compact"} onChange={(event) => setDraft({ ...draft, density: event.target.checked ? "compact" : "comfortable" })} />{copy.density}</label>
        {message ? <p role="status" className="text-body text-dtsc-ink">{message}</p> : null}
      </div> : null}
    </Dialog>
  );
}

function MoveButtons({ up, down, label, copy }: { up?: () => void; down?: () => void; label: string; copy: DashboardCopyTexts }) {
  return <div className="flex shrink-0">
    <Button type="button" variant="ghost" size="icon" disabled={!up} onClick={up} aria-label={`${copy.reorder} ${label}`}><ArrowUp aria-hidden="true" /></Button>
    <Button type="button" variant="ghost" size="icon" disabled={!down} onClick={down} aria-label={`${copy.down} ${label}`}><ArrowDown aria-hidden="true" /></Button>
  </div>;
}

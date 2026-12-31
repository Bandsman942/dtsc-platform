"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { healthClinicalDateTime, healthClinicalT, type HealthClinicalKey, type HealthClinicalLocale } from "@/components/enterprise/health-clinical-i18n";
import { BED_FILTERS, STAY_FILTERS, type BED_STATES, type WARD_PAGE_SIZE } from "@/lib/health-ward-contract";
import type { ADMISSION_TYPES, ADMISSION_TERMINAL_STATES } from "@/lib/health-admission-contract";

type T = (key: HealthClinicalKey, values?: Record<string, string | number>) => string;
type Page = { page: number; pageSize: typeof WARD_PAGE_SIZE; total: number };
type Department = { id: string; labelFr: string; labelEn: string; departmentCode: string; isActive: boolean };
export type WardBed = { id: string; code: string; status: typeof BED_STATES[number]; revision: number; department: Department; occupied: boolean };
export type Placement = { id: string; startedAt: string; releasedAt: string | null; releaseReason: "TRANSFERRED" | typeof ADMISSION_TERMINAL_STATES[number] | null; unitLabelFr: string; unitLabelEn: string; bed: { id: string; code: string } };
type Stay = { id: string; admissionType: typeof ADMISSION_TYPES[number]; status: "OPEN" | typeof ADMISSION_TERMINAL_STATES[number]; admittedAt: string; closedAt: string | null; patient: { id: string; patientNumber: string; fullName: string }; bedAssignments: Placement[] };
type WardPage = Page & { beds?: WardBed[]; stays?: Stay[]; units?: Department[]; canManage: boolean; occupancy?: { available: number; occupied: number; unavailable: number } };
type IdentityPage = Page & { patientNumber: string; candidates: Array<{ id: string; patientNumber: string; fullName: string; status: string; birthMatch: boolean; phoneMatch: boolean }> };
const base = (org: string) => `/api/enterprise/${encodeURIComponent(org)}/healthcare/patients`;
const label = (unit: Department, locale: HealthClinicalLocale) => locale === "en" ? unit.labelEn : unit.labelFr;
const placementUnit = (placement: Placement, locale: HealthClinicalLocale) => locale === "en" ? placement.unitLabelEn : placement.unitLabelFr;

function usePrivatePage<TData>(url: string, revision: number) {
  const key = `${url}|${revision}`;
  const [result, setResult] = useState<{ key: string; data?: TData; error?: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("WARD_READ_FAILED");
        const data: TData = await response.json();
        if (!controller.signal.aborted) setResult({ key, data });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, error: true }); });
    return () => controller.abort();
  }, [key, url]);
  return { data: result?.key === key ? result.data : undefined, error: result?.key === key && result.error, loading: result?.key !== key };
}

function PageControls({ data, onPage, t }: { data: Page; onPage: (page: number) => void; t: T }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (pages === 1 && data.page === 1) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm" data-responsive-actions>
    <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>{t("admission.previous")}</Button>
    <span>{data.page} / {pages}</span>
    <Button size="sm" variant="outline" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>{t("admission.next")}</Button>
  </div>;
}
function ReadStatus({ loading, error, onRetry, t }: { loading: boolean; error?: boolean; onRetry: () => void; t: T }) {
  return loading ? <p role="status" className="text-sm text-dtsc-muted">{t("ward.loading")}</p> : error ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-dtsc-danger">{t("ward.loadFailed")}<Button size="sm" variant="outline" onClick={onRetry}>{t("admission.retry")}</Button></div> : null;
}
function Search({ value, onChange, t }: { value: string; onChange: (value: string) => void; t: T }) {
  const [draft, setDraft] = useState(value);
  return <form className="flex min-w-0 flex-wrap gap-2" onSubmit={event => { event.preventDefault(); onChange(draft.trim()); }}>
    <Input className="min-w-0 max-w-full flex-1" value={draft} maxLength={100} onChange={event => setDraft(event.target.value)} placeholder={t("ward.search")} aria-label={t("ward.search")} />
    <Button type="submit" variant="outline">{t("ward.search")}</Button>
  </form>;
}

function UnitPicker({ organizationId, locale, onSelect, selected }: { organizationId: string; locale: HealthClinicalLocale; onSelect: (unit: Department) => void; selected: Department | null }) {
  const t: T = (key, values) => healthClinicalT(locale, key, values);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [revision, setRevision] = useState(0);
  const query = new URLSearchParams({ sihOperation: "ward", view: "units", q, page: String(page) });
  const { data, error, loading } = usePrivatePage<WardPage>(`${base(organizationId)}?${query}`, revision);
  return <div className="min-w-0 space-y-2">
    <p className="text-sm font-medium">{t("ward.unit")}</p>
    <p className="text-xs text-dtsc-muted">{t("ward.unitHelp")}</p>
    {selected && <p role="status" className="break-words text-sm text-dtsc-ink">{t("ward.selected")}: {label(selected, locale)} ({selected.departmentCode})</p>}
    <Search value={q} onChange={value => { setQ(value); setPage(1); }} t={t} />
    <ReadStatus loading={loading} error={error} onRetry={() => setRevision(v => v + 1)} t={t} />
    {data && <><ul className="divide-y divide-dtsc-border">{(data.units ?? []).map(unit => <li key={unit.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 break-words text-sm">{label(unit, locale)} · {unit.departmentCode}</span>
      <Button type="button" size="sm" variant={selected?.id === unit.id ? "default" : "outline"} aria-pressed={selected?.id === unit.id} onClick={() => onSelect(unit)}>{t("ward.select")}</Button>
    </li>)}</ul>{data.total === 0 && <p className="text-sm text-dtsc-muted">{t("ward.noUnits")}</p>}<PageControls data={data} onPage={setPage} t={t} /></>}
  </div>;
}

export function HealthWardWorkspace({ organizationId, locale, openPatient }: { organizationId: string; locale: HealthClinicalLocale; openPatient: (id: string) => void }) {
  const t: T = (key, values) => healthClinicalT(locale, key, values);
  const [view, setView] = useState<"stays" | "beds">("stays");
  const [filter, setFilter] = useState("OPEN");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [unit, setUnit] = useState<Department | null>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<{ bed: WardBed; status: typeof BED_STATES[number] } | null>(null);
  const [notice, setNotice] = useState<"saved" | "conflict" | "failed" | null>(null);
  const [saving, setSaving] = useState(false);
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => () => mutation.current?.abort(), []);
  const params = new URLSearchParams({ sihOperation: "ward", view, filter, q, page: String(page) });
  const { data, error, loading } = usePrivatePage<WardPage>(`${base(organizationId)}?${params}`, revision);
  function switchView(value: typeof view) {
    setView(value); setFilter(value === "stays" ? "OPEN" : "ALL"); setQ(""); setPage(1); setPending(null); setFormOpen(false); setNotice(null);
  }
  async function save(command: object) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller; setSaving(true); setNotice(null);
    try {
      const response = await fetch(`${base(organizationId)}?sihOperation=ward`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command), signal: controller.signal });
      if (!controller.signal.aborted) {
        setNotice(response.ok ? "saved" : response.status === 409 ? "conflict" : "failed");
        if (response.ok) { setCode(""); setUnit(null); setFormOpen(false); }
      }
    } catch { if (!controller.signal.aborted) setNotice("failed"); }
    finally { if (!controller.signal.aborted) { mutation.current = null; setSaving(false); setPending(null); setRevision(v => v + 1); } }
  }
  function create(event: FormEvent) { event.preventDefault(); if (unit && code.trim()) void save({ operation: "createBed", departmentId: unit.id, code }); }
  return <section aria-label={t("ward.title")} className="min-w-0 max-w-full space-y-4">
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("ward.title")} data-responsive-actions>
      <Button size="sm" disabled={saving} variant={view === "stays" ? "default" : "outline"} aria-pressed={view === "stays"} onClick={() => switchView("stays")}>{t("ward.stays")}</Button>
      <Button size="sm" disabled={saving} variant={view === "beds" ? "default" : "outline"} aria-pressed={view === "beds"} onClick={() => switchView("beds")}>{t("ward.beds")}</Button>
    </div>
    {notice && <p role="status" className={`text-sm ${notice === "saved" ? "text-dtsc-success" : "text-dtsc-danger"}`}>{t(`admission.notice.${notice}`)}</p>}
    {data?.occupancy && <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3" aria-label={t("ward.occupation")}>
      {(["available", "occupied", "unavailable"] as const).map(key => <div key={key} className="min-w-0 rounded-lg bg-dtsc-page p-3"><p className="text-xs text-dtsc-muted">{t(`ward.count.${key}`)}</p><p className="text-xl font-semibold tabular-nums">{data.occupancy![key]}</p></div>)}
    </div>}
    {view === "beds" && data?.canManage && <Button size="sm" variant="outline" disabled={saving} onClick={() => { setFormOpen(v => !v); setPending(null); }}>{t(formOpen ? "admission.back" : "ward.newBed")}</Button>}
    {view === "beds" && formOpen && data?.canManage && <div className="min-w-0 space-y-3 rounded-lg border border-dtsc-border p-3">
      <UnitPicker organizationId={organizationId} locale={locale} selected={unit} onSelect={setUnit} />
      <form onSubmit={create} className="min-w-0 space-y-2">
        <label className="grid min-w-0 gap-1 text-sm">{t("ward.code")}<Input value={code} maxLength={40} required onChange={event => setCode(event.target.value)} aria-describedby="ward-code-help" /></label>
        <p id="ward-code-help" className="text-xs text-dtsc-muted">{t("ward.codeHelp")}</p>
        <Button type="submit" disabled={saving || !unit || !code.trim()}>{t("ward.createBed")}</Button>
      </form>
    </div>}
    <Search key={view} value={q} onChange={value => { setQ(value); setPage(1); setPending(null); }} t={t} />
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("ward.filter")} data-responsive-actions>
      {(view === "beds" ? BED_FILTERS : STAY_FILTERS).map(value => <Button key={value} size="sm" variant={filter === value ? "default" : "outline"} aria-pressed={filter === value} disabled={saving} onClick={() => { setFilter(value); setPage(1); setPending(null); }}>{t(`ward.filter.${value}`)}</Button>)}
    </div>
    <ReadStatus loading={loading} error={error} onRetry={() => setRevision(v => v + 1)} t={t} />
    {data && <div className="min-w-0 space-y-2">
      {data.total === 0 && <p className="text-sm text-dtsc-muted">{t("ward.empty")}</p>}
      <ul className="divide-y divide-dtsc-border">
        {data.stays?.map(stay => <li key={stay.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3">
          <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{stay.patient.fullName} · {stay.patient.patientNumber}</p>
            <p className="text-xs text-dtsc-muted">{t(`admission.type.${stay.admissionType}`)} · {t(`admission.status.${stay.status}`)} · {healthClinicalDateTime(stay.admittedAt, locale)}{stay.closedAt && ` → ${healthClinicalDateTime(stay.closedAt, locale)}`}</p>
            {stay.bedAssignments[0] && <p className="break-words text-sm text-dtsc-info">{stay.bedAssignments[0].bed.code} · {placementUnit(stay.bedAssignments[0], locale)}</p>}
          </div>
          <Button size="sm" variant="outline" onClick={() => openPatient(stay.patient.id)}>{t("patient.action.viewDetail")}</Button>
        </li>)}
        {data.beds?.map(bed => {
          const status = bed.status === "ARCHIVED" ? "ARCHIVED" : bed.occupied ? "OCCUPIED" : bed.status === "OUT_OF_SERVICE" || !bed.department.isActive ? "OUT_OF_SERVICE" : "AVAILABLE";
          return <li key={bed.id} className="min-w-0 space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="break-words text-sm font-semibold">{bed.code} · {label(bed.department, locale)}</p><p className="text-xs text-dtsc-muted">{t(`ward.filter.${status}`)}{!bed.department.isActive && ` · ${t("ward.inactiveUnit")}`}</p></div>
              {data.canManage && !bed.occupied && bed.status !== "ARCHIVED" && <div className="flex flex-wrap gap-2" data-responsive-actions>
                {bed.status === "ACTIVE" || bed.department.isActive ? <Button size="sm" variant="outline" disabled={saving} onClick={() => setPending({ bed, status: bed.status === "ACTIVE" ? "OUT_OF_SERVICE" : "ACTIVE" })}>{t(bed.status === "ACTIVE" ? "ward.outOfService" : "ward.reactivate")}</Button> : null}
                <Button size="sm" variant="outline" disabled={saving} onClick={() => setPending({ bed, status: "ARCHIVED" })}>{t("ward.archive")}</Button>
              </div>}
            </div>
            {pending?.bed.id === bed.id && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-dtsc-page p-2"><span className="text-sm">{t("ward.confirmBed", { code: bed.code, action: t(pending.status === "ARCHIVED" ? "ward.archive" : pending.status === "ACTIVE" ? "ward.reactivate" : "ward.outOfService") })}</span><Button size="sm" disabled={saving} onClick={() => void save({ operation: "setBedState", bedId: pending.bed.id, revision: pending.bed.revision, status: pending.status })}>{t("admission.confirm")}</Button><Button size="sm" variant="outline" disabled={saving} onClick={() => setPending(null)}>{t("admission.back")}</Button></div>}
          </li>;
        })}
      </ul>
      <PageControls data={data} onPage={value => { setPage(value); setPending(null); }} t={t} />
    </div>}
  </section>;
}

export function HealthBedPicker({ organizationId, locale, saving, onConfirm }: { organizationId: string; locale: HealthClinicalLocale; saving: boolean; onConfirm: (bed: WardBed) => void }) {
  const t: T = (key, values) => healthClinicalT(locale, key, values);
  const [q, setQ] = useState(""); const [page, setPage] = useState(1); const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<WardBed | null>(null);
  const params = new URLSearchParams({ sihOperation: "ward", view: "beds", filter: "AVAILABLE", q, page: String(page) });
  const { data, loading, error } = usePrivatePage<WardPage>(`${base(organizationId)}?${params}`, revision);
  return <div className="min-w-0 space-y-2 rounded-lg border border-dtsc-border p-3">
    <h4 className="text-sm font-medium">{t("ward.availableBeds")}</h4>
    <Search value={q} onChange={value => { setQ(value); setPage(1); setSelected(null); }} t={t} />
    <ReadStatus loading={loading} error={error} onRetry={() => setRevision(v => v + 1)} t={t} />
    {data && <><ul className="divide-y divide-dtsc-border">{data.beds?.map(bed => <li key={bed.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
      <p className="min-w-0 break-words text-sm">{bed.code} · {label(bed.department, locale)}</p><Button size="sm" variant={selected?.id === bed.id ? "default" : "outline"} aria-pressed={selected?.id === bed.id} disabled={saving} onClick={() => setSelected(bed)}>{t("ward.select")}</Button>
    </li>)}</ul>{data.total === 0 && <p className="text-sm text-dtsc-muted">{t("ward.noAvailable")}</p>}
      <PageControls data={data} onPage={value => { setPage(value); setSelected(null); }} t={t} />
      {selected && <div className="flex flex-wrap items-center gap-2"><span className="break-words text-sm">{t("ward.confirmPlacement", { code: selected.code })}</span><Button disabled={saving} onClick={() => onConfirm(selected)}>{t("admission.confirm")}</Button></div>}
    </>}
  </div>;
}

export function HealthPlacementHistory({ organizationId, patientId, admissionId, locale }: { organizationId: string; patientId: string; admissionId: string; locale: HealthClinicalLocale }) {
  const t: T = (key, values) => healthClinicalT(locale, key, values);
  const [page, setPage] = useState(1); const [revision, setRevision] = useState(0);
  const query = new URLSearchParams({ sihOperation: "admissions", placementAdmissionId: admissionId, page: String(page) });
  const { data, error, loading } = usePrivatePage<Page & { placements: Placement[] }>(`${base(organizationId)}/${encodeURIComponent(patientId)}?${query}`, revision);
  return <div className="min-w-0 space-y-2 rounded-lg bg-dtsc-page p-3">
    <ReadStatus loading={loading} error={error} onRetry={() => setRevision(v => v + 1)} t={t} />
    {data && <>{data.total === 0 && <p className="text-sm text-dtsc-muted">{t("ward.noPlacements")}</p>}
      <ul className="divide-y divide-dtsc-border">{data.placements.map(p => <li key={p.id} className="min-w-0 py-2"><p className="break-words text-sm font-medium">{p.bed.code} · {placementUnit(p, locale)}</p>
        <p className="text-xs text-dtsc-muted">{healthClinicalDateTime(p.startedAt, locale)} {p.releasedAt ? `→ ${healthClinicalDateTime(p.releasedAt, locale)}` : t("ward.currentBed")}{p.releaseReason && ` · ${t(`ward.release.${p.releaseReason}`)}`}</p></li>)}</ul>
      <PageControls data={data} onPage={setPage} t={t} /></>}
  </div>;
}

export function HealthIdentityReview({ organizationId, patientId, locale }: { organizationId: string; patientId: string; locale: HealthClinicalLocale }) {
  const t: T = (key, values) => healthClinicalT(locale, key, values);
  const [page, setPage] = useState(1); const [revision, setRevision] = useState(0);
  const query = new URLSearchParams({ sihOperation: "identity", page: String(page) });
  const { data, error, loading } = usePrivatePage<IdentityPage>(`${base(organizationId)}/${encodeURIComponent(patientId)}?${query}`, revision);
  return <div className="min-w-0 space-y-2 rounded-lg border border-dtsc-border p-3">
    <p className="text-sm text-dtsc-muted">{t("ward.identityHelp")}</p>
    <ReadStatus loading={loading} error={error} onRetry={() => setRevision(v => v + 1)} t={t} />
    {data && <><p className="break-words text-sm font-medium">{t("ward.localNumber")}: {data.patientNumber}</p>{!data.total && <p className="text-sm text-dtsc-muted">{t("ward.noCandidates")}</p>}
      <ul className="divide-y divide-dtsc-border">{data.candidates.map(candidate => <li className="min-w-0 py-2" key={candidate.id}><p className="break-words text-sm font-medium">{candidate.patientNumber} · {candidate.fullName}</p><p className="text-xs text-dtsc-muted">{[candidate.phoneMatch && t("ward.phoneMatch"), candidate.birthMatch && t("ward.birthMatch")].filter(Boolean).join(" · ")}</p></li>)}</ul>
      <PageControls data={data} onPage={setPage} t={t} /></>}
  </div>;
}

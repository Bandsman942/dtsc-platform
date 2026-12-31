"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { HealthBedPicker, HealthPlacementHistory, HealthIdentityReview, type Placement, type WardBed } from "@/components/enterprise/health-ward-workspace";
import { canAssignBed } from "@/lib/health-ward-contract";
import { ADMISSION_TYPES, ADMISSION_TERMINAL_STATES } from "@/lib/health-admission-contract";
import { healthClinicalDateTime, healthClinicalT, type HealthClinicalLocale } from "@/components/enterprise/health-clinical-i18n";

type Admission = { id: string; admissionType: typeof ADMISSION_TYPES[number]; status: "OPEN" | typeof ADMISSION_TERMINAL_STATES[number]; revision: number; admittedAt: string; closedAt: string | null; bedAssignments: Placement[] };
type Snapshot = { active: Admission | null; history: Admission[]; total: number; page: number; permissions: { canAdmit: boolean; canClose: boolean } };

export function HealthAdmissionsPanel({ organizationId, patientId, locale, onChanged }: { organizationId: string; patientId: string; locale: HealthClinicalLocale; onChanged: () => void }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "failed" | "conflict" | null>(null);
  const [type, setType] = useState<typeof ADMISSION_TYPES[number]>("AMBULATORY");
  const [closing, setClosing] = useState<typeof ADMISSION_TERMINAL_STATES[number] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [identityOpen, setIdentityOpen] = useState(false);
  const bedRequestKey = useRef<{ admissionId: string; bedId: string; revision: number; key: string } | null>(null);
  const requestKey = useRef<string | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const url = `/api/enterprise/${encodeURIComponent(organizationId)}/healthcare/patients/${encodeURIComponent(patientId)}?sihOperation=admissions`;
  const t = (key: Parameters<typeof healthClinicalT>[1]) => healthClinicalT(locale, key);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setSnapshot(null);
    void fetch(`${url}&page=${page}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("ADMISSION_READ_FAILED");
        const result: Snapshot = await response.json();
        if (!controller.signal.aborted) setSnapshot(result);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [url, page, reload]);
  useEffect(() => () => mutation.current?.abort(), []);
  async function save(data: object) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal: controller.signal });
      if (!controller.signal.aborted) {
        if (response.ok) {
          requestKey.current = null;
          bedRequestKey.current = null;
          setNotice("saved");
        } else {
          setNotice(response.status === 409 ? "conflict" : "failed");
        }
      }
    } catch {
      if (!controller.signal.aborted) setNotice("failed");
    } finally {
      if (!controller.signal.aborted) {
        mutation.current = null;
        setSaving(false);
        setClosing(null);
        setPickerOpen(false);
        setHistoryId(null);
        setSnapshot(null);
        setLoading(true);
        setReload((value) => value + 1);
        onChanged();
      }
    }
  }
  function admit() {
    requestKey.current ??= crypto.randomUUID();
    void save({ operation: "admit", requestKey: requestKey.current, admissionType: type });
  }
  function assignBed(admission: Admission, bed: WardBed) {
    const previous = bedRequestKey.current;
    if (!previous || previous.admissionId !== admission.id || previous.bedId !== bed.id || previous.revision !== admission.revision) {
      bedRequestKey.current = { admissionId: admission.id, bedId: bed.id, revision: admission.revision, key: crypto.randomUUID() };
    }
    void save({ operation: "assignBed", admissionId: admission.id, bedId: bed.id, revision: admission.revision, requestKey: bedRequestKey.current!.key });
  }
  function changePage(next: number) {
    setSnapshot(null);
    setLoading(true);
    setPage(next);
  }
  function admissionRow(admission: Admission) {
    const bed = admission.bedAssignments[0];
    return <div className="min-w-0 space-y-2 py-2"><div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="font-medium">{t(`admission.type.${admission.admissionType}`)}</p>
        <p className="text-xs text-dtsc-muted">{healthClinicalDateTime(admission.admittedAt, locale)}{admission.closedAt ? ` · ${healthClinicalDateTime(admission.closedAt, locale)}` : ""}</p>
        {bed ? <p className="break-words text-sm text-dtsc-info">{t("ward.currentBed")}: {bed.bed.code} · {locale === "en" ? bed.unitLabelEn : bed.unitLabelFr}</p> : canAssignBed(admission.admissionType, admission.status) && <p className="text-xs text-dtsc-muted">{t("ward.noBed")}</p>}
      </div>
      <span className={`rounded-md px-2 py-1 text-xs font-medium ${admission.status === "OPEN" ? "bg-dtsc-info-soft text-dtsc-info" : "bg-dtsc-soft text-dtsc-muted"}`}>{t(`admission.status.${admission.status}`)}</span>
    </div>
      <Button size="sm" variant="outline" aria-expanded={historyId === admission.id} onClick={() => setHistoryId(v => v === admission.id ? null : admission.id)}>{t("ward.placementHistory")}</Button>
      {historyId === admission.id && <HealthPlacementHistory key={admission.id} organizationId={organizationId} patientId={patientId} admissionId={admission.id} locale={locale} />}
    </div>;
  }
  return <section aria-label={t("admission.title")} className="min-w-0 border-y border-dtsc-border py-4">
    <h3 className="text-base font-semibold text-dtsc-ink">{t("admission.title")}</h3>
    <p className="mt-1 text-sm text-dtsc-muted">{t("admission.localOnly")}</p>
    <Button className="mt-2" size="sm" variant="outline" aria-expanded={identityOpen} onClick={() => setIdentityOpen(v => !v)}>{t("ward.identityReview")}</Button>
    {identityOpen && <HealthIdentityReview organizationId={organizationId} patientId={patientId} locale={locale} />}
    {notice && <p role="status" className={`mt-2 text-sm ${notice === "saved" ? "text-dtsc-success" : "text-dtsc-danger"}`}>{t(`admission.notice.${notice}`)}</p>}
    {loading && <p role="status" className="mt-3 text-sm text-dtsc-muted">{t("admission.loading")}</p>}
    {error && <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-dtsc-danger">{t("admission.error")}<Button variant="outline" size="sm" onClick={() => setReload((v) => v + 1)}>{t("admission.retry")}</Button></div>}
    {snapshot && <div className="mt-3 space-y-3">
      {snapshot.active ? <div>
        {admissionRow(snapshot.active)}
        {snapshot.permissions.canClose && canAssignBed(snapshot.active.admissionType, snapshot.active.status) && !closing && <div className="mb-2 space-y-2">
          <Button size="sm" variant="outline" disabled={saving} aria-expanded={pickerOpen} onClick={() => setPickerOpen(v => !v)}>{t(pickerOpen ? "admission.back" : snapshot.active!.bedAssignments.length ? "ward.transferBed" : "ward.assignBed")}</Button>
          {pickerOpen && <HealthBedPicker organizationId={organizationId} locale={locale} saving={saving} onConfirm={bed => assignBed(snapshot.active!, bed)} />}
        </div>}
        {snapshot.permissions.canClose && <div className="flex flex-wrap gap-2">
          {closing ? <><span className="self-center text-sm">{t(`admission.confirm.${closing}`)}</span><Button disabled={saving} size="sm" onClick={() => void save({ operation: "close", admissionId: snapshot.active!.id, revision: snapshot.active!.revision, status: closing })}>{t("admission.confirm")}</Button><Button variant="outline" size="sm" disabled={saving} onClick={() => setClosing(null)}>{t("admission.back")}</Button></> : ADMISSION_TERMINAL_STATES.map((status) => <Button key={status} variant="outline" size="sm" disabled={saving} onClick={() => { setPickerOpen(false); setClosing(status); }}>{t(`admission.action.${status}`)}</Button>)}
        </div>}
      </div> : <div>
        <p className="text-sm text-dtsc-muted">{t("admission.noActive")}</p>
        {snapshot.permissions.canAdmit && <div className="mt-2 flex flex-wrap items-end gap-2">
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm">{t("admission.type")}</legend>
            <div className="flex flex-wrap gap-1">
              {ADMISSION_TYPES.map((value) => <Button type="button" key={value} size="sm" variant={type === value ? "default" : "outline"} aria-pressed={type === value} disabled={saving} onClick={() => { if (value !== type) { setType(value); requestKey.current = null; } }}>{t(`admission.type.${value}`)}</Button>)}
            </div>
          </fieldset>
          <Button disabled={saving} onClick={admit}>{t("admission.create")}</Button>
        </div>}
      </div>}
      <div className="border-t border-dtsc-border pt-2">
        <h4 className="text-sm font-medium">{t("admission.history")}</h4>
        {snapshot.history.length === 0 && <p className="py-2 text-sm text-dtsc-muted">{t("admission.empty")}</p>}
        <ul className="divide-y divide-dtsc-border">{snapshot.history.map((admission) => <li key={admission.id}>{admissionRow(admission)}</li>)}</ul>
        {snapshot.total > 10 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={saving || page <= 1} onClick={() => changePage(page - 1)}>{t("admission.previous")}</Button>
          <span>{page} / {Math.ceil(snapshot.total / 10)}</span>
          <Button size="sm" variant="outline" disabled={saving || page * 10 >= snapshot.total} onClick={() => changePage(page + 1)}>{t("admission.next")}</Button>
        </div>}
      </div>
    </div>}
  </section>;
}

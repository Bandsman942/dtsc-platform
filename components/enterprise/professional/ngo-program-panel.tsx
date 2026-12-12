"use client";

import { useState, useMemo, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProfessionalSearch, ProfessionalError, ProfessionalLoading, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProfessionalPager } from "@/components/enterprise/professional/professional-pager";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { toastSuccess, toastError } from "@/lib/client-toast";

export type NgoProgramOption = { id: string; reference: string; name: string };
type Program = NgoProgramOption & { description: string | null; _count: { projects: number } };
type Props = { organizationId: string; locale: "fr" | "en" };
function usePrograms(organizationId: string, search: string, page: number, refreshKey = 0) {
  const params = useMemo(() => new URLSearchParams({ ngoOperation: "programs", search: search.trim(), page: String(page), pageSize: "20" }), [search, page]);
  return useProfessionalCollection<Program>({ endpoint: `/api/enterprise/${organizationId}/projects`, params, refreshKey });
}
const label = (program: NgoProgramOption) => `${program.reference} · ${program.name}`;

export function NgoProgramPicker({ organizationId, locale, value, onChange }: Props & { value: NgoProgramOption | null; onChange: (value: NgoProgramOption | null) => void }) {
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const programs = usePrograms(organizationId, search, page);
  return <div className="grid min-w-0 gap-2">
    <p className="text-sm font-semibold">{tr("Programme associé", "Linked program")}</p>
    <div className="flex flex-wrap items-center gap-2"><span className="break-words text-sm">{value ? label(value) : tr("Aucun programme", "No program")}</span>{value ? <Button type="button" variant="outline" onClick={() => onChange(null)}>{tr("Retirer", "Clear")}</Button> : null}</div>
    <ProfessionalSearch value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder={tr("Rechercher un programme", "Search programs")} />
    {programs.error ? <ProfessionalError message={programs.error} /> : programs.loading ? <ProfessionalLoading /> : <div className="grid gap-1 max-h-48 overflow-y-auto">{programs.items.map(program => <button key={program.id} type="button" aria-pressed={value?.id === program.id} onClick={() => onChange(program)} className="min-h-11 rounded-xl border border-dtsc-border px-3 py-2 text-left text-sm hover:bg-dtsc-page aria-pressed:border-dtsc-blue">{label(program)}</button>)}{!programs.items.length ? <p className="text-sm text-dtsc-muted">{tr("Aucun résultat", "No results")}</p> : null}</div>}
    <ProfessionalPager pagination={programs.pagination} onPageChange={setPage} locale={locale} />
  </div>;
}

export function NgoProgramPanel({ organizationId, locale, onFilter, onChanged }: Props & { onFilter: (program: NgoProgramOption | null) => void; onChanged?: () => void }) {
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const programs = usePrograms(organizationId, search, page, refreshKey);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/projects?ngoOperation=programs`, { name: String(form.get("name") || ""), description: String(form.get("description") || "") || null });
      setCreating(false); setRefreshKey(v => v + 1); setPage(1); setSearch(""); onChanged?.(); toastSuccess(tr("Programme créé.", "Program created."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Création impossible.", "Unable to create.")); }
    finally { setSaving(false); }
  }
  return <ModuleSection title={tr("Programmes", "Programs")} count={programs.pagination.total} description={tr("Regroupez les projets existants sans dupliquer leur budget ni leurs opérations.", "Group existing projects without duplicating budgets or operations.")}>
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2"><div className="min-w-0 flex-1"><ProfessionalSearch value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder={tr("Rechercher un programme", "Search programs")} /></div>{programs.canWrite ? <Button type="button" onClick={() => setCreating(v => !v)}>{tr("Nouveau programme", "New program")}</Button> : null}<Button type="button" variant="outline" onClick={() => onFilter(null)}>{tr("Tous les projets", "All projects")}</Button></div>
      {creating ? <form className="grid gap-2 rounded-xl border border-dtsc-border p-3" onSubmit={submit}><label className="grid gap-1 text-sm">{tr("Nom du programme (obligatoire)", "Program name (required)")}<Input name="name" required minLength={2} maxLength={240} /></label><label className="grid gap-1 text-sm">{tr("Description", "Description")}<textarea name="description" maxLength={4000} rows={3} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2" /></label><div><Button type="submit" disabled={saving}>{saving ? tr("Enregistrement…", "Saving…") : tr("Créer", "Create")}</Button></div></form> : null}
      {programs.error ? <ProfessionalError message={programs.error} /> : programs.loading ? <ProfessionalLoading /> : <div className="grid gap-2">{programs.items.map(program => <div key={program.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dtsc-border p-3"><div className="min-w-0"><p className="break-words font-semibold">{label(program)}</p><p className="text-xs text-dtsc-muted">{program._count.projects} {tr("projets non archivés", "non-archived projects")}</p></div><Button type="button" variant="outline" onClick={() => onFilter(program)}>{tr("Voir les projets", "View projects")}</Button></div>)}{!programs.items.length ? <p className="text-sm text-dtsc-muted">{tr("Aucun programme.", "No programs.")}</p> : null}</div>}
      <ProfessionalPager pagination={programs.pagination} onPageChange={setPage} locale={locale} />
    </div>
  </ModuleSection>;
}

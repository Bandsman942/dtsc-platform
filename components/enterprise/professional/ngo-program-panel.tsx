"use client";

import { useState, useMemo, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProfessionalSearch, ProfessionalError, ProfessionalLoading, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { ProfessionalPager } from "@/components/enterprise/professional/professional-pager";
import {NgoProgramPortfolioPanel} from "@/components/enterprise/professional/ngo-project-zones-panel";
import {NgoProgramOutputPanel} from "@/components/enterprise/professional/ngo-program-output-panel";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { toastSuccess, toastError } from "@/lib/client-toast";

export type NgoProgramOption = { id: string; reference: string; name: string };
type Program = NgoProgramOption & { description: string | null; status:"ACTIVE"|"CLOSED";revision:number; _count: { projects: number } };
type Props = { organizationId: string; locale: "fr" | "en" };
function usePrograms(organizationId: string, search: string, page: number, refreshKey = 0,status="") {
  const params = useMemo(() => new URLSearchParams({ ngoOperation: "programs", search: search.trim(), page: String(page), pageSize: "20",status }), [search, page,status]);
  return useProfessionalCollection<Program>({ endpoint: `/api/enterprise/${organizationId}/projects`, params, refreshKey });
}
const label = (program: NgoProgramOption) => `${program.reference} · ${program.name}`;

export function NgoProgramPicker({ organizationId, locale, value, onChange }: Props & { value: NgoProgramOption | null; onChange: (value: NgoProgramOption | null) => void }) {
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const programs = usePrograms(organizationId, search, page,0,"ACTIVE");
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
  const [status,setStatus]=useState("");
  const [editing,setEditing]=useState<Program|null>(null);
  const [readinessId,setReadinessId]=useState<string|null>(null);
  const [outputId,setOutputId]=useState<string|null>(null);
  const [portfolioId,setPortfolioId]=useState<string|null>(null);
  const programs = usePrograms(organizationId, search, page, refreshKey,status);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/projects?ngoOperation=programs`, { ...(editing?{action:"UPDATE_PROGRAM",programId:editing.id,revision:editing.revision,status:String(form.get("status"))}:{}),name: String(form.get("name") || ""), description: String(form.get("description") || "") || null });
      setCreating(false);setEditing(null); setRefreshKey(v => v + 1); setPage(1); setSearch(""); onChanged?.(); toastSuccess(editing?tr("Programme actualisé.","Program updated."):tr("Programme créé.", "Program created."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Création impossible.", "Unable to create.")); }
    finally { setSaving(false); }
  }
  return <ModuleSection title={tr("Programmes", "Programs")} count={programs.pagination.total} description={tr("Regroupez les projets existants sans dupliquer leur budget ni leurs opérations.", "Group existing projects without duplicating budgets or operations.")}>
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2"><div className="min-w-0 flex-1"><ProfessionalSearch value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder={tr("Rechercher un programme", "Search programs")} /></div>{programs.canWrite ? <Button type="button" onClick={() => {setEditing(null);setCreating(v => !v);}}>{tr("Nouveau programme", "New program")}</Button> : null}<select aria-label={tr("Statut","Status")} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">{tr("Tous","All")}</option><option value="ACTIVE">{tr("Actifs","Active")}</option><option value="CLOSED">{tr("Clôturés","Closed")}</option></select><Button type="button" variant="outline" onClick={() => onFilter(null)}>{tr("Tous les projets", "All projects")}</Button></div>
      {creating ? <form key={editing?.id??"new"} className="grid gap-2 rounded-xl border border-dtsc-border p-3" onSubmit={submit}><label className="grid gap-1 text-sm">{tr("Nom du programme (obligatoire)", "Program name (required)")}<Input name="name" required minLength={2} maxLength={240} defaultValue={editing?.name??""}/></label><label className="grid gap-1 text-sm">{tr("Description", "Description")}<textarea name="description" defaultValue={editing?.description??""} maxLength={4000} rows={3} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-2" /></label>{editing?<label className="grid gap-1 text-sm">{tr("Statut","Status")}<select name="status" defaultValue={editing.status} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-2"><option value="ACTIVE">{tr("Actif","Active")}</option><option value="CLOSED">{tr("Clôturé","Closed")}</option></select><span className="text-xs text-dtsc-muted">{tr("Traitez les dépendances des projets, les inscriptions, offres, demandes, interventions, distributions et missions bénévoles avant de clôturer.","Resolve project dependencies, enrollments, offers, requests, interventions, distributions and volunteer assignments before closing.")}</span></label>:null}<div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? tr("Enregistrement…", "Saving…") : editing?tr("Enregistrer","Save"):tr("Créer", "Create")}</Button><Button type="button" variant="outline" disabled={saving} onClick={()=>{setCreating(false);setEditing(null);}}>{tr("Retour","Back")}</Button></div></form> : null}
      {programs.error ? <ProfessionalError message={programs.error} /> : programs.loading ? <ProfessionalLoading /> : <div className="grid gap-2">{programs.items.map(program => <div key={program.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dtsc-border p-3"><div className="min-w-0"><p className="break-words font-semibold">{label(program)}</p><p className="text-xs text-dtsc-muted">{program._count.projects} {tr("projets non archivés", "non-archived projects")} · {program.status==="ACTIVE"?tr("Actif","Active"):tr("Clôturé","Closed")}</p></div><Button type="button" variant="outline" onClick={() => onFilter(program)}>{tr("Voir les projets", "View projects")}</Button>{programs.canManage?<Button type="button" variant="outline" disabled={saving} onClick={()=>{setEditing(program);setCreating(true);}}>{tr("Modifier / clôturer","Edit / close")}</Button>:null}{programs.canManage?<Button type="button" variant="outline" aria-expanded={readinessId===program.id} onClick={()=>setReadinessId(v=>v===program.id?null:program.id)}>{tr("Prérequis de clôture","Closure checks")}</Button>:null}<Button type="button" variant="outline" aria-expanded={outputId===program.id} onClick={()=>setOutputId(v=>v===program.id?null:program.id)}>{tr("Bilan MEAL","MEAL summary")}</Button><Button type="button" variant="outline" aria-expanded={portfolioId===program.id} onClick={()=>setPortfolioId(v=>v===program.id?null:program.id)}>{tr("Portefeuille opérationnel","Operational portfolio")}</Button>{portfolioId===program.id?<div className="w-full min-w-0"><NgoProgramPortfolioPanel key={program.id} organizationId={organizationId} programId={program.id} locale={locale}/></div>:null}{outputId===program.id?<div className="w-full min-w-0"><NgoProgramOutputPanel key={program.id} organizationId={organizationId} programId={program.id} locale={locale} refreshKey={refreshKey}/></div>:null}{readinessId===program.id?<div className="w-full min-w-0"><ProgramReadiness key={program.id} organizationId={organizationId} programId={program.id} locale={locale} refreshKey={refreshKey}/></div>:null}</div>)}{!programs.items.length ? <p className="text-sm text-dtsc-muted">{tr("Aucun programme.", "No programs.")}</p> : null}</div>}
      <ProfessionalPager pagination={programs.pagination} onPageChange={setPage} locale={locale} />
    </div>
  </ModuleSection>;
}

function ProgramReadiness({organizationId,programId,locale,refreshKey}:Props&{programId:string;refreshKey:number}){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const [refresh,setRefresh]=useState(0);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"programs",view:"closure-readiness",programId}),[programId]);
 const result=useProfessionalCollection<{projects:number;enrollments:number;offers:number;pending:number;projectEnrollments:number;interventions:number;distributions:number|null;volunteerAssignments:number|null;outstandingReview:{clear:boolean;openReceivables:number|null;openPayables:number|null;receivableIntegrityIssues:number|null;payableIntegrityIssues:number|null;openDirectExpenses:number|null};financialReview:{remainingCommitmentLines:number;inconsistentCommitmentLines:number;budgetCommitmentsClear:boolean}|null;clear:boolean;status:string;revision:number}>({endpoint:`/api/enterprise/${organizationId}/projects`,params,refreshKey:refreshKey+refresh});
 const data=result.items[0];
 return <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{tr("Contrôles avant clôture","Pre-closure checks")}</p><Button type="button" variant="outline" disabled={result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button></div>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:data?<><p className="text-sm font-medium">{data.clear?tr("Aucune dépendance bloquante détectée","No blocking dependencies detected"):tr("Dépendances à traiter","Dependencies to resolve")}</p><div className="grid min-w-0 grid-cols-2 gap-2">{[[tr("Projets non terminaux","Non-terminal projects"),data.projects],[tr("Inscriptions directes actives","Active direct enrollments"),data.enrollments],[tr("Offres ouvertes","Open offers"),data.offers],[tr("Demandes en attente","Pending requests"),data.pending],[tr("Inscriptions projets actives","Active project enrollments"),data.projectEnrollments],[tr("Interventions à vérifier","Interventions awaiting review"),data.interventions],[tr("Distributions à décider","Pending distributions"),data.distributions],[tr("Missions bénévoles actives","Active volunteer assignments"),data.volunteerAssignments],[tr("Lignes avec engagements résiduels","Lines with remaining commitments"),data.financialReview?.remainingCommitmentLines??null],[tr("Lignes avec engagements incohérents","Lines with inconsistent commitments"),data.financialReview?.inconsistentCommitmentLines??null],[tr("Créances avec solde non nul","Receivables with nonzero balance"),data.outstandingReview.openReceivables],[tr("Dettes avec solde non nul","Payables with nonzero balance"),data.outstandingReview.openPayables],[tr("Créances : intégrité à vérifier","Receivable integrity issues"),data.outstandingReview.receivableIntegrityIssues],[tr("Dettes : intégrité à vérifier","Payable integrity issues"),data.outstandingReview.payableIntegrityIssues],[tr("Dépenses directes à régulariser","Direct expenses requiring settlement"),data.outstandingReview.openDirectExpenses]].map(([label,count])=><div key={label} className="min-w-0 rounded-xl border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className={`font-semibold tabular-nums ${typeof count==="number"&&count>0?"text-amber-600 dark:text-amber-400":""}`}>{count===null?tr("Accès restreint","Restricted"):count}</p></div>)}</div><p className="text-xs text-dtsc-muted">{tr("Vérification opérationnelle, des engagements budgétaires et des soldes des créances/dettes rattachées, y compris les dossiers non résolus des projets terminaux ou archivés. Les factures rattachées par une ligne sont contrôlées dans leur ensemble, sans ventilation arbitraire. Les sous-ledgers manquants ou incohérents bloquent la clôture. Les compteurs restreints ne dispensent pas du contrôle : sollicitez le gestionnaire concerné. La clôture recontrôle toutes les dépendances à la sauvegarde et ne certifie pas la clôture financière.","Operational, budget commitment and linked subledger balance checks, including unresolved records of terminal or archived projects. Invoices linked by a line are checked in full, without arbitrary allocation. Missing or inconsistent subledgers block closure. Restricted counts do not bypass checks: contact the responsible manager. Closure rechecks every dependency at save time and does not certify financial closure.")}</p></>:null}</section>;
}

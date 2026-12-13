"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {ProfessionalError,ProfessionalLoading,useProfessionalCollection} from "@/components/enterprise/professional/professional-erp-ui";
type Props={organizationId:string;projectId:string;locale:"fr"|"en";revision:number};
type Readiness={clear:boolean;status:string;revision:number;offers:number|null;pending:number|null;enrollments:number|null;interventions:number|null;distributions:number|null;volunteers:number|null};
export function NgoProjectClosurePanel(props:Props){
 const [open,setOpen]=useState(false);
 const tr=(fr:string,en:string)=>props.locale==="fr"?fr:en;
 return <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tr("Prérequis de fin de projet ONG","NGO project completion checks")}</h3><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Consulter","View")}</Button></div>{open?<Checks {...props}/>:null}</section>;
}
function Checks({organizationId,projectId,locale,revision}:Props){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [refresh,setRefresh]=useState(0);
 const params=useMemo(()=>new URLSearchParams({ngoOperation:"closure-readiness"}),[]);
 const result=useProfessionalCollection<Readiness>({endpoint:`/api/enterprise/${organizationId}/projects/${projectId}/overview`,params,refreshKey:revision+refresh});
 const data=result.items[0];
 const rows:[string,number|null][]=data?[[tr("Offres d’admission ouvertes","Open admission offers"),data.offers],[tr("Demandes en attente","Pending applications"),data.pending],[tr("Inscriptions actives","Active enrollments"),data.enrollments],[tr("Interventions à vérifier","Interventions awaiting review"),data.interventions],[tr("Distributions à décider","Pending distributions"),data.distributions],[tr("Missions bénévoles actives","Active volunteer assignments"),data.volunteers]]:[];
 return <div className="grid gap-2"><Button type="button" variant="outline" disabled={result.loading} onClick={()=>setRefresh(v=>v+1)}>{tr("Actualiser","Refresh")}</Button>{result.error?<ProfessionalError message={result.error}/>:result.loading?<ProfessionalLoading/>:data?<><p className="text-sm font-medium" role="status">{data.clear?tr("Aucune dépendance ONG bloquante détectée.","No blocking NGO dependencies detected."):tr("Dépendances ONG à résoudre avant de terminer, clôturer ou annuler.","Resolve NGO dependencies before completing, closing or cancelling.")}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{rows.map(([label,value])=><div key={label} className="min-w-0 rounded-lg border border-dtsc-border p-2"><p className="break-words text-xs text-dtsc-muted">{label}</p><p className={`font-semibold tabular-nums ${value!==null&&value>0?"text-amber-600 dark:text-amber-400":""}`}>{value===null?tr("Accès restreint","Restricted"):value}</p></div>)}</div><p className="text-xs text-dtsc-muted">{tr("Contrôle complémentaire aux jalons, livrables, risques et incidents du moteur commun. Les compteurs masqués restent contrôlés à la décision. Ce diagnostic ne certifie pas les finances ni les résultats du projet.","Additional to common milestone, deliverable, risk and issue checks. Hidden counts are still enforced at decision time. This diagnostic does not certify finances or project outcomes.")}</p></>:null}</div>;
}

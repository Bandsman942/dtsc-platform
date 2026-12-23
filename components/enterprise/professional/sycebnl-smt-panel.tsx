"use client";

import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {assessSycebnlSmt,SYCEBNL_SMT_RESOURCE_CATEGORIES as categories} from "@/lib/enterprise/accounting/sycebnl-smt-assessment";

type Category = typeof categories[number];
type Amounts = Record<Category,string>;
const emptyAmounts = (): Amounts => ({
 GRANTS:"",MEMBERSHIP_AND_OTHER_INCOME:"",DONATIONS_AND_LEGACIES:"",
 DEVELOPMENT_PROJECT_RESOURCES:"",OTHER_RESOURCES:"",
});
const labels: Record<Category,readonly [string,string]> = {
 GRANTS:["Subventions","Grants"],
 MEMBERSHIP_AND_OTHER_INCOME:["Cotisations et autres revenus","Membership dues and other income"],
 DONATIONS_AND_LEGACIES:["Dons et legs","Donations and legacies"],
 DEVELOPMENT_PROJECT_RESOURCES:["Ressources des projets de développement","Development project resources"],
 OTHER_RESOURCES:["Autres ressources","Other resources"],
};
type Assessment = ReturnType<typeof assessSycebnlSmt>;
export function SycebnlSmtPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [open,setOpen]=useState(false);
 const [year,setYear]=useState("");
 const [current,setCurrent]=useState<Amounts>(emptyAmounts);
 const [previous,setPrevious]=useState<Amounts>(emptyAmounts);
 const [hasPrevious,setHasPrevious]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 const [normalOption,setNormalOption]=useState(false);
 const [result,setResult]=useState<Assessment|null>(null);
 const [error,setError]=useState(false);
 const clearResult=()=>{setResult(null);setError(false);};
 const changeAmount=(key:Category,value:string,prior:boolean)=>{
  (prior?setPrevious:setCurrent)(values=>({...values,[key]:value}));clearResult();
 };
 const calculate=()=>{
  clearResult();
  if(!/^\d{4}$/.test(year)||Number(year)<2||Number(year)>9999||categories.some(key=>!current[key].trim()||(hasPrevious&&!previous[key].trim()))){setError(true);return;}
  const normalize=(amounts:Amounts):Amounts=>({
   GRANTS:amounts.GRANTS.trim().replace(",","."),
   MEMBERSHIP_AND_OTHER_INCOME:amounts.MEMBERSHIP_AND_OTHER_INCOME.trim().replace(",","."),
   DONATIONS_AND_LEGACIES:amounts.DONATIONS_AND_LEGACIES.trim().replace(",","."),
   DEVELOPMENT_PROJECT_RESOURCES:amounts.DEVELOPMENT_PROJECT_RESOURCES.trim().replace(",","."),
   OTHER_RESOURCES:amounts.OTHER_RESOURCES.trim().replace(",","."),
  });
  setResult(assessSycebnlSmt({current:{fiscalYear:Number(year),resourcesCfaEquivalent:normalize(current)},
   previous:hasPrevious?{fiscalYear:Number(year)-1,resourcesCfaEquivalent:normalize(previous)}:null,
   currencyEvidenceConfirmed:confirmed,normalSystemOption:normalOption}));
 };
 const reasonText=(reason:Assessment["reason"])=>{
  switch(reason){
   case "CURRENCY_EVIDENCE_REQUIRED": return tr("Équivalence monétaire à documenter.","Currency equivalence evidence required.");
   case "INVALID_OR_NONCONSECUTIVE_PERIOD":return tr("Vérifiez les exercices et les montants positifs ou nuls, avec deux décimales au maximum.","Check periods and nonnegative amounts with at most two decimals.");
   case "ENTITY_OPTION":return tr("Option déclarée pour le système normal.","Normal system option declared.");
   case "ANNUAL_CATEGORY_THRESHOLD":return tr("Au moins une catégorie dépasse le seuil annuel.","At least one category exceeds the annual threshold.");
   case "PREVIOUS_PERIOD_REQUIRED":return tr("L'exercice précédent est nécessaire pour vérifier le cumul.","The preceding year is required to assess the cumulative threshold.");
   case "TWO_PERIOD_CUMULATIVE_THRESHOLD":return tr("Le cumul sur deux exercices dépasse le seuil retenu.","The two-year cumulative amount exceeds the assessed threshold.");
   case "THRESHOLDS_NOT_EXCEEDED":return tr("Les seuils analysés ne sont pas dépassés.","The assessed thresholds are not exceeded.");
  }
 };
 return <section className="mb-4 grid gap-3 rounded-xl border border-dtsc-border p-3">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-semibold">{tr("Diagnostic indicatif — système minimal de trésorerie","Advisory assessment — minimal cash system")}</h3>
   <Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?tr("Fermer","Close"):tr("Évaluer","Assess")}</Button>
  </div>
  <p className="text-xs text-dtsc-muted">{tr("Article 6, p. 17. Seuil de 30 000 000 FCFA ou équivalent légal. Simulation locale, sans sauvegarde ni activation du régime.","Article 6, p. 17. Threshold of CFA 30,000,000 or legal equivalent. Local simulation only; no saving or regime activation.")}</p>
  {open?<div className="grid gap-3">
   <label className="grid gap-1 text-sm">{tr("Exercice analysé (obligatoire)","Fiscal year (required)")}<Input value={year} inputMode="numeric" maxLength={4} onChange={event=>{setYear(event.target.value);clearResult();}}/></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hasPrevious} onChange={event=>{setHasPrevious(event.target.checked);clearResult();}}/>{tr("Je dispose des ressources de l'exercice précédent","I have the preceding year's resource amounts")}</label>
   <p className="text-xs text-dtsc-muted">{tr("Saisissez tous les montants en équivalent FCFA documenté, zéro si absence confirmée. Ne saisissez pas directement des CDF ou USD.","Enter all amounts in documented CFA equivalent; use zero only for confirmed absence. Do not enter CDF or USD directly.")}</p>
   <div className="grid gap-2">{categories.map(key=><fieldset key={key} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2"><legend className="text-sm font-medium">{labels[key][locale==="fr"?0:1]}</legend><div className="grid min-w-0 gap-2 sm:grid-cols-2">
    <label className="grid min-w-0 gap-1 text-xs">{tr("Exercice analysé · FCFA","Current year · CFA")}<Input inputMode="decimal" maxLength={21} value={current[key]} onChange={event=>changeAmount(key,event.target.value,false)}/></label>
    {hasPrevious?<label className="grid min-w-0 gap-1 text-xs">{tr("Exercice précédent · FCFA","Prior year · CFA")}<Input inputMode="decimal" maxLength={21} value={previous[key]} onChange={event=>changeAmount(key,event.target.value,true)}/></label>:null}
   </div></fieldset>)}</div>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={event=>{setConfirmed(event.target.checked);clearResult();}}/>{tr("Je confirme disposer des justificatifs des équivalences monétaires légales.","I confirm that legal currency-equivalence evidence is available.")}</label>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={normalOption} onChange={event=>{setNormalOption(event.target.checked);clearResult();}}/>{tr("L'entité a opté pour le système normal.","The entity has opted for the normal system.")}</label>
   <div className="flex flex-wrap gap-2"><Button type="button" onClick={calculate}>{tr("Calculer le diagnostic","Calculate assessment")}</Button><Button type="button" variant="outline" onClick={()=>{setYear("");setCurrent(emptyAmounts());setPrevious(emptyAmounts());setHasPrevious(false);setConfirmed(false);setNormalOption(false);clearResult();}}>{tr("Réinitialiser","Reset")}</Button></div>
   {error?<p role="alert" className="text-sm text-amber-700 dark:text-amber-400">{tr("Renseignez un exercice valide et tous les montants requis.","Enter a valid year and all required amounts.")}</p>:null}
   {result?<div role="status" className="grid gap-1 rounded-lg border border-dtsc-border p-3"><p className="font-medium">{result.status==="SMT_ELIGIBILITY_INDICATED"?tr("Éligibilité SMT indicative","Indicative SMT eligibility"):result.status==="REVIEW_REQUIRED"?tr("Revue nécessaire","Review required"):tr("Système normal indiqué","Normal system indicated")}</p><p className="text-sm">{reasonText(result.reason)}</p>{"exceededCategories" in result&&result.exceededCategories?<p className="text-xs">{result.exceededCategories.map(key=>labels[key][locale==="fr"?0:1]).join(" · ")}</p>:null}<p className="text-xs text-amber-700 dark:text-amber-400">{tr("Résultat non contraignant. Revue comptable nécessaire; aucune activation.","Nonbinding result. Accounting review required; no activation.")}</p></div>:null}
  </div>:null}
 </section>;
}

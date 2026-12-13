"use client";
import {useState} from "react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {calculateSycebnlSmtWorksheet,SMT_INPUT_ROWS,SMT_BALANCE_ROWS,SMT_RESULT_ROWS,SMT_NOTES,type SmtAmounts,type SmtInputCode} from "@/lib/enterprise/accounting/sycebnl-smt-statements";
const blank=()=>Object.fromEntries(SMT_INPUT_ROWS.map(row=>[row.code,""])) as SmtAmounts;
const derived:Record<string,readonly [string,string]>={GZ:["Total actif","Total assets"],HZ:["Total passif","Total liabilities and equity"],HB:["Résultat net de l'exercice","Net result"],KX:["Total revenus encaissés","Total income received"],JX:["Total dépenses sur charges","Total expenditure"],KZ:["Excédent ou insuffisance de recettes","Cash surplus or shortfall"],KZC:["Résultat net de l'exercice","Net result"]};
export function SycebnlSmtStatementsPanel({locale}:{locale:"fr"|"en"}){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const [open,setOpen]=useState(false),[year,setYear]=useState(""),[currency,setCurrency]=useState("");
 const [current,setCurrent]=useState(blank),[previous,setPrevious]=useState(blank);
 const [result,setResult]=useState<ReturnType<typeof calculateSycebnlSmtWorksheet>|null>(null),[error,setError]=useState(false);
 const reset=()=>{setResult(null);setError(false);};
 const change=(code:SmtInputCode,value:string,prior:boolean)=>{(prior?setPrevious:setCurrent)(old=>({...old,[code]:value}));reset();};
 const calculate=()=>{
  reset();
  try {
   const normalize=(input:SmtAmounts)=>Object.fromEntries(Object.entries(input).map(([key,value])=>[key,value.trim().replace(",",".")])) as SmtAmounts;
   setResult(calculateSycebnlSmtWorksheet({currency:currency.trim().toUpperCase(),current:{year:Number(year),amounts:normalize(current)},previous:{year:Number(year)-1,amounts:normalize(previous)}}));
  }catch{setError(true);}
 };
 const rowName=(code:string)=>{const input=SMT_INPUT_ROWS.find(row=>row.code===code);return input?tr(input.fr,input.en):derived[code]?.[locale==="fr"?0:1]??code;};
 return <section className="mb-4 grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{tr("Feuille de travail SMT — bilan et résultat","SMT worksheet — balance and result")}</h3><Button type="button" variant="outline" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?tr("Fermer","Close"):tr("Ouvrir","Open")}</Button></div>
  <p className="text-xs text-dtsc-muted">{tr("Modèles des pages 434–435 du JO. Saisie manuelle de rubriques déjà classées, sans extraction du grand livre, sauvegarde, ni dépôt réglementaire.","Official Gazette forms pp. 434–435. Manual entry of preclassified lines, no ledger extraction, persistence or statutory filing.")}</p>
  {open?<div className="grid gap-3">
   <div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm">{tr("Exercice N (obligatoire)","Year N (required)")}<Input value={year} inputMode="numeric" maxLength={4} onChange={e=>{setYear(e.target.value);reset();}}/></label><label className="grid gap-1 text-sm">{tr("Devise unique (obligatoire)","Single currency (required)")}<Input value={currency} maxLength={3} onChange={e=>{setCurrency(e.target.value);reset();}}/></label></div>
   <p className="text-xs text-dtsc-muted">{tr("Renseignez tous les montants N et N-1. Zéro uniquement si confirmé. VA, VB et VC sont des variations signées, VC sera soustraite. JG est une charge positive. Aucun taux de change automatique.","Enter every N and N-1 amount. Zero only if confirmed. VA, VB and VC are signed changes; VC is subtracted. JG is a positive expense. No automatic exchange rate.")}</p>
   {SMT_INPUT_ROWS.map(row=><fieldset key={row.code} className="grid min-w-0 gap-1 rounded-lg border border-dtsc-border p-2"><legend className="break-words text-xs font-medium">{row.code} · {tr(row.fr,row.en)}</legend><div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-xs">N<Input value={current[row.code]} inputMode="decimal" maxLength={22} onChange={e=>change(row.code,e.target.value,false)}/></label><label className="grid gap-1 text-xs">N-1<Input value={previous[row.code]} inputMode="decimal" maxLength={22} onChange={e=>change(row.code,e.target.value,true)}/></label></div></fieldset>)}
   <div className="flex flex-wrap gap-2"><Button type="button" onClick={calculate}>{tr("Calculer","Calculate")}</Button><Button type="button" variant="outline" onClick={()=>{setCurrent(blank());setPrevious(blank());setYear("");setCurrency("");reset();}}>{tr("Réinitialiser","Reset")}</Button></div>
   {error?<p role="alert" className="text-sm text-amber-600 dark:text-amber-400">{tr("Vérifiez les exercices, la devise et chaque montant (deux décimales maximum, signe autorisé uniquement pour certaines rubriques).","Check years, currency and all amounts (up to two decimals; signs only on eligible lines).")}</p>:null}
   {result?<div role="status" className="grid gap-3">
    <p className="text-sm font-medium">{result.balanced?tr("Égalité arithmétique actif/passif sur les deux exercices","Assets and liabilities/equity arithmetically equal for both years"):tr("Écart de bilan à résoudre","Balance discrepancy to resolve")} · {result.currency}</p>
    <p className="break-words text-xs">N: {result.current.difference} · N-1: {result.previous.difference}</p>
    {([{title:tr("Bilan","Balance sheet"),codes:SMT_BALANCE_ROWS},{title:tr("Compte de résultat","Income statement"),codes:SMT_RESULT_ROWS}]).map(group=><div key={group.title} className="grid min-w-0 gap-1"><h4 className="font-medium">{group.title}</h4><div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1 text-xs font-medium"><span>{tr("Rubrique","Line")}</span><span>{result.current.year}</span><span>{result.previous.year}</span></div>{group.codes.map(code=><div key={code} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1 border-b border-dtsc-border py-1 text-xs"><span className="break-words">{code} · {rowName(code)}</span><span className="break-all tabular-nums">{result.current.rows[code]}</span><span className="break-all tabular-nums">{result.previous.rows[code]}</span></div>)}</div>)}
    <h4 className="font-medium">{tr("Notes à préparer séparément","Notes to prepare separately")}</h4>{SMT_NOTES.map(note=><p key={note.number} className="text-xs">{note.number} · {tr(note.fr,note.en)}</p>)}
    <p className="text-xs text-amber-600 dark:text-amber-400">{tr("L'égalité des totaux ne valide ni les imputations ni les notes. Document de travail non réglementaire.","Equal totals do not validate classification or notes. Nonstatutory worksheet.")}</p>
   </div>:null}
  </div>:null}
 </section>;
}

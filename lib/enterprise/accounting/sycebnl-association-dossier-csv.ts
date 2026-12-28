import type {getSycebnlAssociationDossier} from "@/lib/enterprise/accounting/sycebnl-association-dossier";
// Working export only: exact decimal strings, null remains blank. Do not
// disclose account identifiers, reviewers, supporting documents or notes text.
export function sycebnlAssociationDossierCsv(data:Awaited<ReturnType<typeof getSycebnlAssociationDossier>>,locale:"fr"|"en"){
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const rows:(string|null)[][]=[
  [tr("Dossier financier comparatif — document de travail non réglementaire","Comparative financial dossier — non-statutory working document")],
  [tr("Référence","Reference"),data.reference],
  [tr("Empreinte du dossier","Dossier fingerprint"),data.dossierFingerprint],
  [tr("Période courante","Current period"),data.current.dateFrom,data.current.dateTo],
  [tr("Période précédente","Prior period"),data.previous?.dateFrom??null,data.previous?.dateTo??null],
  [tr("Préparation complète (contrôle interne)","Preparation complete (internal check)"),String(data.preparationComplete)],
  [tr("Blocages de publication","Publication blockers"),...data.publicationBlockers],
  [tr("Ruptures de continuité","Continuity gaps"),data.comparison?String(data.comparison.continuityIssues):null],
  [tr("Changements de correspondance","Mapping changes"),data.comparison?String(data.comparison.mappingChanges):null],
 ];
 for(const period of [data.current,...(data.previous?[data.previous]:[])]){
  rows.push([tr("Contrôles de période","Period checks"),period.dateFrom,period.dateTo]);
  for(const [key,value] of Object.entries(period.checks))rows.push([key,String(value)]);
 }
 for(const group of data.statements){
  for(const kind of ["balance","result","cash"] as const){
   rows.push([group.currency,kind==="balance"?tr("Bilan net","Net balance"):kind==="result"?tr("Résultat","Income statement"):tr("Flux de trésorerie","Cash flows")]);
   rows.push([tr("Code","Code"),tr("Rubrique","Line"),tr("Courant","Current"),tr("Précédent","Prior")]);
   for(const row of group[kind])rows.push([row.code,locale==="fr"?row.fr:row.en,row.current,row.previous]);
  }
 }
 rows.push([tr("Aucune certification ni autorisation de publication. Les montants absents restent vides. Les annexes détaillées ne sont pas incluses.","No certification or publication authorization. Missing amounts remain blank. Detailed notes are not included.")]);
 const cell=(value:string|null)=>{const raw=value??"";const safe=/^-?\d+(?:\.\d+)?$/.test(raw)?raw:/^[\s]*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw;return '"'+safe.replace(/"/g,'""')+'"';};
 return "\uFEFF"+rows.map(row=>row.map(cell).join(";")).join("\r\n")+"\r\n";
}

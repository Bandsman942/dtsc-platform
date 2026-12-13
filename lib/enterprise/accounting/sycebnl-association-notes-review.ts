// Fiche récapitulative, Journal officiel fourni p.349.
// The checklist and note 2 structure are transcribed; the other individual
// note tables are not yet reproduced. No automatic declaration of conformity.
export const ASSOCIATION_NOTES=[
 ["1",1,"Dettes garanties par des sûretés réelles, engagements financiers et contributions volontaires en nature"],
 ["2",1,"Informations obligatoires"],
 ["3",1,"Événements postérieurs à la clôture de l'exercice"],
 ["4",1,"Changements de méthodes comptables, d'estimations et corrections d'erreurs"],
 ["5A",2,"Dons et legs d'immobilisations non reçus destinés à la vente et usufruit temporaire"],
 ["5B",2,"Immobilisations brutes"],
 ["5C",2,"Biens pris en location-acquisition"],
 ["5D",2,"Dons et legs d'immobilisations non reçus destinés à la vente et usufruit temporaire (amortissements et dépréciations)"],
 ["5E",2,"Immobilisations : amortissements"],
 ["5F",2,"Immobilisations : dépréciations"],
 ["5G",2,"Immobilisations : plus-values et moins-values de cession"],
 ["5H",2,"Informations sur les réévaluations effectuées par l'entité"],
 ["6",2,"Immobilisations financières"],
 ["7",2,"Actif circulant et dettes circulantes HAO"],
 ["8",2,"Stocks et encours"],
 ["9",2,"Adhérents, clients-usagers"],
 ["10",2,"Autres créances"],
 ["11",2,"Titres de placement"],
 ["12",2,"Valeurs à encaisser"],
 ["13",2,"Disponibilités"],
 ["14",2,"Écarts de conversion"],
 ["15",2,"Dotation"],
 ["16",2,"Réserves"],
 ["17A",2,"Subventions et provisions réglementées"],
 ["17B",2,"Fonds affectés et reportés"],
 ["18A",2,"Dettes financières et ressources assimilées"],
 ["18B",2,"Actifs et passifs éventuels"],
 ["19",2,"Fournisseurs d'exploitation"],
 ["20",2,"Dettes fiscales et sociales"],
 ["21",2,"Autres dettes et provisions pour risques et charges à court terme"],
 ["22",2,"Banques, crédit d'escompte et de trésorerie"],
 ["23",3,"Revenus et autres produits"],
 ["24",3,"Achats"],
 ["25",3,"Transports"],
 ["26",3,"Services extérieurs"],
 ["27",3,"Impôts et taxes"],
 ["28",3,"Autres charges"],
 ["29A",3,"Charges de personnel"],
 ["29B",3,"Effectifs, masse salariale et personnel extérieur"],
 ["30",3,"Dotations et charges pour provisions et dépréciations"],
 ["31",3,"Charges et revenus financiers"],
 ["32",3,"Autres charges et produits HAO"],
 ["33",4,"Fiche de synthèse des principaux indicateurs financiers"],
 ["34",4,"Liste des informations sociales, environnementales et sociétales"],
 ["35",4,"Tableau d'exécution budgétaire"],
] as const;
export const NOTE_TWO_SECTIONS=[
 ["A","Identité, organisation"],
 ["B","Déclaration de conformité et faits marquants de l'exercice — à qualifier, aucune déclaration automatique"],
 ["C","Règles, méthodes comptables et dérogation aux principes comptables"],
 ["D","Informations complémentaires relatives au bilan, au compte de résultat et au tableau des flux de trésorerie"],
] as const;
export type NoteChoice={code:string;applicability:"A"|"NA"|"PENDING";content:string;evidence:string};
export type NoteTwo={A:string;B:string;C:string;D:string};
export function buildAssociationNotesReview(choices:readonly NoteChoice[],noteTwo:NoteTwo){
 const selected=new Map(choices.map(row=>[row.code,row]));
 if(selected.size!==choices.length||choices.some(row=>!ASSOCIATION_NOTES.some(note=>note[0]===row.code)))throw Error("SYCEBNL_NOTE_INVALID");
 const rows=ASSOCIATION_NOTES.map(([code,part,title])=>{
  const row=selected.get(code)??{code,applicability:"PENDING" as const,content:"",evidence:""};
  if(code==="2"&&row.applicability==="NA")throw Error("SYCEBNL_NOTE_TWO_REQUIRED");
  const sectionsComplete=code!=="2"||NOTE_TWO_SECTIONS.every(([key])=>noteTwo[key].trim().length>=5);
  const documented=row.applicability!=="PENDING"&&row.content.trim().length>=5&&(row.applicability==="NA"||row.evidence.trim().length>=3)&&sectionsComplete;
  return {...row,part,title,documented};
 });
 return {kind:"ASSOCIATION_NOTES_WORKING_REVIEW" as const,sourcePages:[349,351],regulatory:false as const,postable:false as const,rows,noteTwo,
  documentedCount:rows.filter(row=>row.documented).length,applicableCount:rows.filter(row=>row.applicability==="A").length,notApplicableCount:rows.filter(row=>row.applicability==="NA").length,checklistComplete:rows.every(row=>row.documented)};
}

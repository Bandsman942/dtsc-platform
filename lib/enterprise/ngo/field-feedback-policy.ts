// Non-confidential operational feedback only; never a safeguarding case file.
export const NGO_FIELD_ISSUE_TYPES=[
 {id:"NGO_FIELD_SERVICE_QUALITY",fr:"Qualité des services",en:"Service quality"},
 {id:"NGO_FIELD_ACCESS_BARRIER",fr:"Obstacle d’accès",en:"Access barrier"},
 {id:"NGO_FIELD_DISTRIBUTION_LOGISTICS",fr:"Logistique des distributions",en:"Distribution logistics"},
 {id:"NGO_FIELD_COMMUNITY_SUGGESTION",fr:"Suggestion communautaire",en:"Community suggestion"},
 {id:"NGO_FIELD_OPERATIONAL_INCIDENT",fr:"Incident opérationnel non confidentiel",en:"Non-confidential operational incident"},
] as const;
export function isNgoFieldIssueType(value:string|null|undefined){
 return NGO_FIELD_ISSUE_TYPES.some(row=>row.id===value);
}
export function ngoFieldIssueLabel(value:string|null,locale:"fr"|"en"){
 const row=NGO_FIELD_ISSUE_TYPES.find(row=>row.id===value);
 return row?row[locale]:value??(locale==="fr"?"Autre":"Other");
}

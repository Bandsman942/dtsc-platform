import assert from "node:assert/strict";
import fs from "node:fs";

const read=(path)=>fs.readFileSync(path,"utf8");
const fr=JSON.parse(read("locales/health-medical-records.fr.json"));
const en=JSON.parse(read("locales/health-medical-records.en.json"));
const helper=read("components/enterprise/health-clinical-i18n.ts");
const workspace=read("components/enterprise/health-medical-records-workspace.tsx");
const frKeys=Object.keys(fr).sort(),enKeys=Object.keys(en).sort();
assert.deepEqual(frKeys,enKeys,"Health Medical Records #491: FR/EN keys must match exactly.");
assert.ok(frKeys.length>=120,`Health Medical Records #491: catalog too small (${frKeys.length} keys).`);
for(const key of frKeys){assert.ok(String(fr[key]).trim(),`Health Medical Records #491: empty FR value for ${key}.`);assert.ok(String(en[key]).trim(),`Health Medical Records #491: empty EN value for ${key}.`)}
assert.match(helper,/health-medical-records\.fr\.json/);
assert.match(helper,/health-medical-records\.en\.json/);
assert.match(helper,/\.\.\.medicalRecordsFr/);
assert.match(helper,/\.\.\.medicalRecordsEn/);
for(const marker of ["useHealthClinicalLocale","healthClinicalT","healthClinicalStatusLabel","healthClinicalDateTime","medicalRecords.confidentiality.","medicalRecords.category.","medicalRecords.allergyType.","medicalRecords.severity."]){assert.match(workspace,new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")),`Health Medical Records #491: missing i18n contract ${marker}.`)}
for(const forbidden of ["Dossiers médicaux","Nouveau dossier","Aucun dossier médical principal","Ajouter un élément médical","Antécédents","Résultats laboratoire liés",'toLocaleLowerCase("fr"','Intl.DateTimeFormat("fr-FR"']){assert.doesNotMatch(workspace,new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")),`Health Medical Records #491: residual local system copy ${forbidden}.`)}
const route=read("app/api/enterprise/[organizationId]/healthcare/medical-records/route.ts");
const timeline=read("lib/health-dpi-timeline.ts");
assert.match(route,/mode: "insensitive"/,"Case-insensitive canonical server search replaces client filtering.");
for(const field of ["chiefComplaint","finalDiagnosis","resultText","x.product.name","x.content"]) assert.ok(timeline.includes(field), "Canonical clinical field retained: "+field);
for(const raw of ["record.patient.fullName","detail[key]","item.title","item.description"]){
  assert.ok(workspace.includes(raw), "Clinical values remain verbatim: "+raw);
  const escaped=raw.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  assert.doesNotMatch(workspace,new RegExp(`\\bt\\(\\s*${escaped}(?:\\s*[,\\)])`));
}
assert.ok(workspace.includes("healthClinicalDateTime(item.date,locale)"));
assert.match(workspace,/h-\[94dvh\]/);
assert.match(workspace,/h-\[90dvh\]/);
assert.match(workspace,/min-w-0/);
assert.match(workspace,/overflow-x-hidden/);
console.log(`PASS Health Medical Records #491 — ${frKeys.length} FR/EN keys, centralized system copy, locale-aware search/date, raw clinical data preserved.`);

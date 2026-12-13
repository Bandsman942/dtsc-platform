import assert from "node:assert/strict";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
const load=workflowTestLoader({});
const {searchSycebnlReference,SYCEBNL_REFERENCE_METADATA,getSycebnlReferenceAccount}=load("@/lib/enterprise/accounting/sycebnl-reference");
assert.equal(SYCEBNL_REFERENCE_METADATA.postable,false);
assert.equal(SYCEBNL_REFERENCE_METADATA.count,1133);
assert.equal(searchSycebnlReference("7925","7",1).items[0].pdfPage,101);
assert.equal(searchSycebnlReference("reevaluation","1",1).items.some(row=>row.code==="106"),true);
assert.equal(searchSycebnlReference("914","8",1).total,0);
assert.equal(searchSycebnlReference("914","9",1).items[0].labelFr,"Bénévolat");
assert.equal(searchSycebnlReference("","",1).items.length,20);
assert.equal(searchSycebnlReference("","",99999).page,Math.ceil(SYCEBNL_REFERENCE_METADATA.count/20));
assert.equal(SYCEBNL_REFERENCE_METADATA.labeledCount,1133);
assert.equal(searchSycebnlReference("","",1,true).total,0);
for(const c of ["1","2","3","4","5","6","7","8","9"])assert.equal(searchSycebnlReference("",c,1,true).total,0);
assert.equal(searchSycebnlReference("5023","5",1).items[0].labelFr,"Actions non cotées");
assert.equal(searchSycebnlReference("5033","5",1).items[0].labelFr,"Obligations non cotées");
assert.equal(searchSycebnlReference("2011","2",1).items[0].labelFr,"Usufruit temporaire");
assert.equal(searchSycebnlReference("2341","2",1).items[0].pdfPage,80);
assert.equal(searchSycebnlReference("2011","2",1,true).total,0);
assert.equal(searchSycebnlReference("2978","2",1).items[0].pdfPage,84);
assert.equal(searchSycebnlReference("4011","4",1).items[0].labelFr,"Fournisseurs");
assert.equal(searchSycebnlReference("4998","4",1).items[0].pdfPage,91);
assert.equal(searchSycebnlReference("6317","6",1).items[0].labelFr,"Frais sur instruments de monnaie électronique");
assert.equal(searchSycebnlReference("6011","6",1,true).total,0);
assert.equal(searchSycebnlReference("6416","6",1).items[0].labelFr,"Patente ou contribution économique locale");
assert.equal(searchSycebnlReference("665","6",1).items[0].labelFr,"Habillement et équipement du personnel");
assert.equal(searchSycebnlReference("6745","6",1).items[0].pdfPage,98);
assert.equal(searchSycebnlReference("482","4",1).total,0);
assert.equal(searchSycebnlReference("4853","4",1).total,0);
assert.equal(searchSycebnlReference("4856","4",1).items[0].labelFr,"Créances, immobilisations financières");
assert.equal(searchSycebnlReference("4857","4",1).items[0].labelFr,"Créances, Retenues de garantie sur cession immobilisations");
assert.equal(searchSycebnlReference("4881","4",1).items[0].labelFr,"Créditeurs, dons en nature HAO non consommés");
assert.equal(SYCEBNL_REFERENCE_METADATA.hierarchyReviewCount,3);
assert.equal(searchSycebnlReference("","",1,false,true).total,3);
for(const code of ["8411","8412","8415"]){
 const row=searchSycebnlReference(code,"8",1).items.find(item=>item.code===code);
 assert.equal(row.parentCode,null);
 assert.equal(row.hierarchyStatus,"SOURCE_ANOMALY");
 assert.equal(row.postable,false);
}
const get=getSycebnlReferenceAccount;
assert.equal(get("4011").parentCode,"401");
assert.equal(get("4011").family,"BALANCE_SHEET");
assert.equal(get("6317").family,"ORDINARY_ACTIVITY");
assert.equal(get("914").family,"VOLUNTARY_IN_KIND");
assert.equal(get("92").family,"ANALYTICAL");
assert.equal(get("92").code,"92");
assert.equal(get("99999"),undefined);
assert.equal(searchSycebnlReference("92","9",1).items.some(row=>row.code==="92"),true);
for(let page=1;page<=Math.ceil(SYCEBNL_REFERENCE_METADATA.count/20);page++){
 for(const row of searchSycebnlReference("","",page).items){
  assert.equal(row.postable,false);
  assert.notEqual(row.family,"UNCLASSIFIED");
  if(row.parentCode)assert.equal(row.parentCode,row.code.slice(0,-1));
 }
}
console.log("SYCEBNL reference candidate browse and hierarchy: OK");

const {assessSycebnlSmt}=load("@/lib/enterprise/accounting/sycebnl-smt-assessment");
const resources=(amount="0")=>({GRANTS:amount,MEMBERSHIP_AND_OTHER_INCOME:"0",DONATIONS_AND_LEGACIES:"0",DEVELOPMENT_PROJECT_RESOURCES:"0",OTHER_RESOURCES:"0"});
const base={current:{fiscalYear:2026,resourcesCfaEquivalent:resources("15000000")},previous:{fiscalYear:2025,resourcesCfaEquivalent:resources("15000000")},currencyEvidenceConfirmed:true,normalSystemOption:false};
assert.equal(assessSycebnlSmt(base).status,"SMT_ELIGIBILITY_INDICATED");
assert.equal(assessSycebnlSmt(base).activationAllowed,false);
assert.equal(assessSycebnlSmt({...base,normalSystemOption:true}).status,"NORMAL_SYSTEM_OPTION");
assert.equal(assessSycebnlSmt({...base,previous:null}).reason,"PREVIOUS_PERIOD_REQUIRED");
assert.equal(assessSycebnlSmt({...base,currencyEvidenceConfirmed:false}).reason,"CURRENCY_EVIDENCE_REQUIRED");
assert.equal(assessSycebnlSmt({...base,current:{fiscalYear:2026,resourcesCfaEquivalent:resources("30000000.01")}}).reason,"ANNUAL_CATEGORY_THRESHOLD");
assert.equal(assessSycebnlSmt({...base,current:{fiscalYear:2026,resourcesCfaEquivalent:resources("15000000.01")}}).reason,"TWO_PERIOD_CUMULATIVE_THRESHOLD");
assert.equal(assessSycebnlSmt({...base,previous:{...base.previous,fiscalYear:2024}}).reason,"INVALID_OR_NONCONSECUTIVE_PERIOD");
assert.equal(assessSycebnlSmt({...base,current:{...base.current,resourcesCfaEquivalent:resources("-1")}}).reason,"INVALID_OR_NONCONSECUTIVE_PERIOD");
console.log("SYCEBNL SMT diagnostic: OK");

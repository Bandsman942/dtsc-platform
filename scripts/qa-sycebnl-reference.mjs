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
assert.equal(SYCEBNL_REFERENCE_METADATA.hierarchyReviewCount,0);
assert.equal(searchSycebnlReference("","",1,false,true).total,0);
const get=getSycebnlReferenceAccount;
const gazetteParents={8311:"832",8315:"832",8411:"842",8412:"842",8415:"842"};
for(const [code,heading] of Object.entries(gazetteParents)){
 const row=get(code);
 assert.equal(row.parentCode,heading);
 assert.equal(row.hierarchyStatus,"OFFICIAL_HEADING");
 assert.equal(row.postable,false);
 assert.ok(get(heading).hasCandidateChildren);
}
assert.equal(get("831").hasCandidateChildren,false);
assert.equal(get("841").hasCandidateChildren,false);
assert.equal(get("3771").labelFr,"Stock en consignation");
assert.equal(get("3772").labelFr,"Stock en dépôt");
assert.equal(get("3773"),undefined);
assert.equal(get("4525").labelFr,"Fondateurs, dirigeants, comptes courants");
assert.equal(get("4555").labelFr,"Adhérents, dirigeants, comptes courants");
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
  if(row.parentCode)assert.equal(row.parentCode,gazetteParents[row.code]??row.code.slice(0,-1));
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

const {calculateSycebnlSmtWorksheet,SMT_INPUT_ROWS,SMT_NOTES,NORMAL_STATEMENT_REQUIREMENTS}=load("@/lib/enterprise/accounting/sycebnl-smt-statements");
const zeroAmounts=Object.fromEntries(SMT_INPUT_ROWS.map(row=>[row.code,"0"]));
const worksheet={currency:"CDF",current:{year:2026,amounts:{...zeroAmounts,GD:"120",KA:"100",JA:"30",VA:"10",VB:"5",VC:"-5",JG:"10",HA:"40"}},previous:{year:2025,amounts:{...zeroAmounts,GE:"-5",HA:"10",JA:"15"}}};
const sheet=calculateSycebnlSmtWorksheet(worksheet);
assert.equal(sheet.current.rows.KX,"100.00");
assert.equal(sheet.current.rows.JX,"30.00");
assert.equal(sheet.current.rows.KZ,"70.00");
assert.equal(sheet.current.rows.KZC,"80.00");
assert.equal(sheet.current.rows.HB,"80.00");
assert.equal(sheet.current.rows.GZ,"120.00");
assert.equal(sheet.current.rows.HZ,"120.00");
assert.equal(sheet.previous.rows.KZC,"-15.00");
assert.equal(sheet.balanced,true);
assert.equal(sheet.postable,false);
assert.equal(sheet.regulatory,false);
assert.equal(sheet.noteStatus,"MANUAL_REVIEW_REQUIRED");
assert.equal(SMT_NOTES.length,5);
assert.equal(NORMAL_STATEMENT_REQUIREMENTS.ASSOCIATION.length,4);
assert.equal(NORMAL_STATEMENT_REQUIREMENTS.DEVELOPMENT_PROJECT.length,6);
assert.equal(calculateSycebnlSmtWorksheet({...worksheet,current:{...worksheet.current,amounts:{...worksheet.current.amounts,GD:"120.01"}}}).current.difference,"0.01");
assert.throws(()=>calculateSycebnlSmtWorksheet({...worksheet,previous:{...worksheet.previous,year:2024}}));
assert.throws(()=>calculateSycebnlSmtWorksheet({...worksheet,current:{...worksheet.current,amounts:{...worksheet.current.amounts,GA:""}}}));
assert.throws(()=>calculateSycebnlSmtWorksheet({...worksheet,current:{...worksheet.current,amounts:{...worksheet.current.amounts,GA:"-1"}}}));
const {listSycebnlGuideMappingReview}=load("@/lib/enterprise/accounting/sycebnl-mapping-review");
const review=listSycebnlGuideMappingReview();
assert.equal(new Set(review.flatMap(row=>row.scenarios)).size,6);
assert.equal(new Set(review.map(row=>row.semantic+"|"+row.accountCode)).size,review.length);
assert.ok(review.every(row=>!row.postable&&row.labelFr&&row.guidePages.length));
assert.equal(review.find(row=>row.accountCode==="52").requiresSubaccountReview,true);
assert.equal(review.find(row=>row.accountCode==="914").voluntary,true);
console.log("SYCEBNL comparative SMT worksheet and mapping review: OK");

const {getSycebnlMappingReviewSummary,buildSycebnlAccountReviewCsv,buildSycebnlSemanticReviewCsv}=load("@/lib/enterprise/accounting/sycebnl-core-mapping-candidates");
const coreReview=getSycebnlMappingReviewSummary();
assert.equal(coreReview.core.length,39);
assert.equal(coreReview.candidateRequiredCount,15);
assert.equal(coreReview.core.find(row=>row.key==="INVENTORY").scope,"CONTEXT_REQUIRED");
assert.equal(coreReview.core.find(row=>row.key==="OPERATING_EXPENSE").code,"6055");
assert.equal(coreReview.core.find(row=>row.key==="EMPLOYEE_PAYABLE").code,"4286");
assert.equal(coreReview.approvedCount,0);
assert.equal(coreReview.postable,false);
assert.equal(coreReview.candidateRequiredCount+coreReview.missingRequiredKeys.length,coreReview.requiredCount);
assert.equal(coreReview.core.find(row=>row.key==="BANK").code,"5211");
assert.equal(coreReview.core.find(row=>row.key==="MOBILE_MONEY").code,"552");
assert.equal(coreReview.core.find(row=>row.key==="ACCUMULATED_DEPRECIATION").normalBalance,"CREDIT");
assert.ok(coreReview.core.every(row=>row.reviewStatus==="PENDING"&&!row.postable));
assert.ok(coreReview.missingRequiredKeys.includes("COST_OF_SALES"));
assert.ok(!coreReview.core.some(row=>row.code==="701"||row.code==="7041"||row.code==="7542"));
const reviewCsv=buildSycebnlAccountReviewCsv();
assert.equal(reviewCsv.trimEnd().split("\r\n").length,1134);
assert.ok(reviewCsv.includes('"5211"')&&reviewCsv.includes('"BANK"')&&reviewCsv.includes('"PENDING","false"'));
assert.ok(reviewCsv.includes('"8411"')&&reviewCsv.includes('"OFFICIAL_HEADING"'));
console.log("SYCEBNL core mapping review and full worksheet: OK");

const {buildSycebnlPostingEventReviewCsv}=load("@/lib/enterprise/accounting/sycebnl-core-mapping-candidates");
const {SEMANTIC_ACCOUNT_REGISTRY}=load("@/lib/enterprise/accounting/semantic-account-registry");
const eventReview=coreReview.eventReview;
assert.equal(eventReview.length,new Set(SEMANTIC_ACCOUNT_REGISTRY.flatMap(row=>row.consumerEvents)).size);
for(const event of eventReview){
 assert.deepEqual(event.requiredKeys,SEMANTIC_ACCOUNT_REGISTRY.filter(row=>row.consumerEvents.includes(event.event)).map(row=>row.key).sort());
 assert.equal(event.qualified,false);assert.equal(event.postable,false);
 assert.equal(event.allListedKeysProposed,event.missingKeys.length===0);
}
assert.ok(eventReview.find(row=>row.event==="CASH_VARIANCE_POSTED").missingKeys.includes("CASH_VARIANCE_EXPENSE"));
assert.ok(eventReview.find(row=>row.event==="INVENTORY_ISSUE_VALUED").missingKeys.includes("COST_OF_SALES"));
const {POSTING_EVENTS}=load("@/lib/enterprise/accounting/constants");
assert.deepEqual(coreReview.eventsWithoutDeclaredKeys,POSTING_EVENTS.filter(event=>!eventReview.some(row=>row.event===event)));
assert.equal(new Set([...eventReview.map(row=>row.event),...coreReview.eventsWithoutDeclaredKeys]).size,new Set([...POSTING_EVENTS,...eventReview.map(row=>row.event)]).size);
assert.equal(buildSycebnlPostingEventReviewCsv().trimEnd().split("\r\n").length,eventReview.length+coreReview.eventsWithoutDeclaredKeys.length+1);
assert.ok(buildSycebnlPostingEventReviewCsv().includes('"NOT_ASSESSED",false')||buildSycebnlPostingEventReviewCsv().includes('"NOT_ASSESSED","false","false"'));
console.log("SYCEBNL canonical posting dependencies review: OK");

// Visually compared to the supplied Journal officiel, pp.90–91, 94–99, revision 9.
assert.equal(SYCEBNL_REFERENCE_METADATA.transcriptionRevision,10);
assert.equal(get("4733").labelFr,"Subventions d’équilibre à recevoir");
assert.equal(get("49").labelFr,"Dépréciations et provisions pour risques à court terme (tiers)");
assert.equal(get("6182"),undefined);assert.equal(get("6183").pdfPage,95);
assert.equal(get("6314"),undefined);assert.equal(get("6315").pdfPage,96);
assert.equal(get("6061").labelFr,"Billetteries");
assert.equal(get("6248").labelFr,"Autres entretiens et réparation");
assert.equal(get("6952").labelFr,"Dotations aux dépréciations d’immobilisations destinées à la vente provenant des dons et legs non encore reçus");
assert.equal(coreReview.pendingPolicies.length,17);
assert.deepEqual(coreReview.pendingPolicies.filter(row=>row.requiredForPosting).map(row=>row.key).sort(),coreReview.missingRequiredKeys.slice().sort());
assert.equal(coreReview.documentedKeyCount,SEMANTIC_ACCOUNT_REGISTRY.length);
assert.deepEqual(coreReview.missingDocumentationKeys,[]);
assert.ok(coreReview.pendingPolicies.every(row=>row.reviewStatus==="PENDING"&&!row.postable&&row.fr&&row.en));
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="VAT_DUE").codes,["444"]);
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="VAT_CREDIT_CARRYFORWARD").codes,["444"]);
assert.equal(coreReview.pendingPolicies.find(row=>row.key==="INCOME_TAX_PAYABLE").accounts.length,0);
assert.equal(coreReview.core.find(row=>row.key==="GOODS_STOCK_VARIATION").code,"6032");
const semanticCsv=buildSycebnlSemanticReviewCsv();
assert.equal(semanticCsv.trimEnd().split("\r\n").length,SEMANTIC_ACCOUNT_REGISTRY.length+1);
for(const definition of SEMANTIC_ACCOUNT_REGISTRY)assert.ok(semanticCsv.includes('\r\n"'+definition.key+'",'));
assert.ok(semanticCsv.includes('"INCOME_TAX_PAYABLE"')&&!semanticCsv.includes('"UNDOCUMENTED"'));
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="COST_OF_SALES").codes,["6032"]);
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="GOODS_RECEIVED_CLEARING").codes,["4081"]);
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="ASSET_CLEARING").codes,["4811","4812"]);
assert.deepEqual(coreReview.pendingPolicies.find(row=>row.key==="EXPENSE_CLEARING").codes,["4712"]);
const {getChartTemplate,isAccountingTemplateAllowedForSector,getSectorDefaultChartTemplateReference,getSectorAccountingGuidance}=load("@/lib/enterprise/accounting/chart-template-registry");
const commercial=getChartTemplate("OHADA_SYSCOHADA@0.1.0");
assert.equal(getSectorAccountingGuidance("NGO_ASBL").frameworkCode,"OHADA_SYCEBNL");
assert.match(getSectorAccountingGuidance("NGO_ASBL").titleFr,/recommandé par défaut/);
assert.equal(getSectorDefaultChartTemplateReference("NGO_ASBL"),"OHADA_SYCEBNL@1.0.0");
assert.equal(getSectorAccountingGuidance("COMMERCE_RETAIL"),null);
assert.equal(getSectorDefaultChartTemplateReference("COMMERCE_RETAIL"),"OHADA_SYSCOHADA@0.1.0");
const fake={...commercial,frameworkCode:"OHADA_SYCEBNL",entityTypes:["NON_PROFIT"],status:"PUBLISHED"};
assert.equal(isAccountingTemplateAllowedForSector("NGO_ASBL",fake),false);
assert.equal(isAccountingTemplateAllowedForSector("COMMERCE_RETAIL",fake),false);
assert.equal(isAccountingTemplateAllowedForSector("COMMERCE_RETAIL",commercial),true);

const {buildSycebnlReclassificationPreview}=load("@/lib/enterprise/accounting/sycebnl-reclassification-preview");
const ledgerRow=(accountId,currency,opening,debit,credit,closing)=>({accountId,code:"OLD",currency,opening,debit,credit,closing});
const sourceRows=[ledgerRow("a","USD","10.000000","20.000000","1.000000","29.000000"),ledgerRow("b","USD","-10.000000","1.000000","20.000000","-29.000000"),ledgerRow("a","CDF","0.000000","100.000001","0.000000","100.000001")];
const input={reference:SYCEBNL_REFERENCE_METADATA.reference,revision:SYCEBNL_REFERENCE_METADATA.transcriptionRevision,rows:sourceRows,choices:[]};
const preview=buildSycebnlReclassificationPreview(input);
assert.equal(preview.proposedCount,0);assert.equal(preview.remainingCount,3);assert.equal(preview.postable,false);
const choice=(accountId,currency,targetCode,reason="Documented review")=>({accountId,currency,targetCode,reason});
const proposed=buildSycebnlReclassificationPreview({...input,choices:[choice("a","USD","5211"),choice("b","USD","5211"),choice("a","CDF","5211")]});
assert.equal(proposed.proposedCount,3);assert.equal(proposed.approvedCount,0);assert.equal(proposed.allRowsProposed,true);
assert.equal(proposed.targets.length,2);assert.equal(proposed.targets.find(row=>row.currency==="USD").debit,"21.000000");
assert.equal(proposed.targets.find(row=>row.currency==="USD").closing,"0.000000");
assert.equal(proposed.targets.find(row=>row.currency==="CDF").closing,"100.000001");assert.ok(proposed.currencies.every(row=>row.conserved));
const rejected=buildSycebnlReclassificationPreview({...input,choices:[choice("a","USD","914"),choice("b","USD","842"),choice("a","CDF","5211","x")]});
assert.deepEqual(rejected.lines.map(row=>row.status),["INVALID_TARGET","INVALID_TARGET","REASON_REQUIRED"]);
assert.equal(rejected.remainingCount,3);
assert.equal(buildSycebnlReclassificationPreview({...input,choices:[choice("b","USD","8411")]}).proposedCount,1);
assert.equal(buildSycebnlReclassificationPreview({...input,choices:[choice("a","USD","52")]}).lines[0].status,"INVALID_TARGET");
assert.throws(()=>buildSycebnlReclassificationPreview({...input,revision:-1}));
assert.throws(()=>buildSycebnlReclassificationPreview({...input,choices:[choice("unknown","USD","5211")]}));
assert.throws(()=>buildSycebnlReclassificationPreview({...input,choices:[choice("a","USD","5211"),choice("a","USD","5211")]}));
assert.throws(()=>buildSycebnlReclassificationPreview({...input,rows:[{...sourceRows[0],closing:"30.000000"}]}));
console.log("SYCEBNL historical reclassification worksheet: OK");
const {buildAssociationResultReview,associationResultRowForCode,ASSOCIATION_RESULT_ROWS}=load("@/lib/enterprise/accounting/sycebnl-association-result-review");
assert.equal(ASSOCIATION_RESULT_ROWS.length,22);
assert.equal(associationResultRowForCode("6035").code,"TE");
assert.equal(associationResultRowForCode("7051").code,"RD");
assert.equal(associationResultRowForCode("7052").code,"RE");
assert.equal(associationResultRowForCode("7925").code,"RH");
assert.equal(associationResultRowForCode("999"),undefined);
const rr=(id,code,currency,d,c)=>({accountId:id,code,currency,opening:"0.000000",debit:d,credit:c,resultDebit:d,resultCredit:c,closing:(Number(d)-Number(c)).toFixed(6)});
const incomeRows=[rr("dues","OLD1","USD","0.000000","100.000000"),rr("grant","OLD2","USD","0.000000","50.000000"),rr("release","OLD3","USD","0.000000","20.000000"),rr("expense","OLD4","USD","40.000000","0.000000"),rr("cash","OLD5","USD","130.000000","0.000000"),rr("cdf","OLD6","CDF","0.000000","1.000001")];
const incomeChoices=[choice("dues","USD","701"),choice("grant","USD","711"),choice("release","USD","7925"),choice("expense","USD","6055"),choice("cash","USD","5211"),choice("cdf","CDF","701")];
const income=buildAssociationResultReview(buildSycebnlReclassificationPreview({...input,rows:incomeRows,choices:incomeChoices}));
assert.equal(income.postable,false);assert.equal(income.regulatory,false);assert.equal(income.sourceAmbiguity,"XA_RA_RG_EXCLUDES_RH");
const usdIncome=income.currencies.find(row=>row.currency==="USD");
assert.equal(usdIncome.totals.XA,"150.000000");assert.equal(usdIncome.totals.XB,"40.000000");assert.equal(usdIncome.totals.XE,"110.000000");assert.equal(usdIncome.totals.XEIncludingRH,"130.000000");assert.equal(usdIncome.formulaDivergence,true);
assert.equal(income.currencies.find(row=>row.currency==="CDF").totals.XE,"1.000001");
const partialIncome=buildAssociationResultReview(buildSycebnlReclassificationPreview({...input,rows:incomeRows,choices:incomeChoices.slice(1)}));
assert.equal(partialIncome.currencies.find(row=>row.currency==="USD").unassignedCredit,"100.000000");
assert.equal(partialIncome.currencies.find(row=>row.currency==="USD").mappingComplete,false);
assert.throws(()=>buildAssociationResultReview(preview));
console.log("SYCEBNL association result correspondence review: OK");
const {buildAssociationBalanceReview,associationBalanceDestination}=load("@/lib/enterprise/accounting/sycebnl-association-balance-review");
assert.deepEqual(associationBalanceDestination("5211",BigInt(10)),{row:"BW",kind:"GROSS"});
assert.deepEqual(associationBalanceDestination("5211",BigInt(-10)),{row:"DW",kind:"GROSS"});
assert.equal(associationBalanceDestination("4211",BigInt(10)).row,"BE");
assert.equal(associationBalanceDestination("422",BigInt(-10)).row,"DI");
assert.equal(associationBalanceDestination("2844",BigInt(-1)).row,"AL");
assert.equal(associationBalanceDestination("2949",BigInt(-1)),null);
assert.equal(associationBalanceDestination("4998",BigInt(-1)).row,"DF");
const balanceRows=[ledgerRow("equipment","USD","0.000000","100.000000","0.000000","100.000000"),ledgerRow("depreciation","USD","0.000000","0.000000","20.000000","-20.000000"),ledgerRow("fund","USD","0.000000","0.000000","80.000000","-80.000000"),ledgerRow("cash","CDF","0.000000","10.000001","0.000000","10.000001"),ledgerRow("income","CDF","0.000000","0.000000","10.000001","-10.000001")];
const balanceChoices=[choice("equipment","USD","2441"),choice("depreciation","USD","2844"),choice("fund","USD","165"),choice("cash","CDF","5211"),choice("income","CDF","701")];
const balanceReview=buildAssociationBalanceReview(buildSycebnlReclassificationPreview({...input,rows:balanceRows,choices:balanceChoices}));
assert.equal(balanceReview.postable,false);assert.equal(balanceReview.regulatory,false);
const usdBalance=balanceReview.currencies.find(row=>row.currency==="USD").closing;
assert.equal(usdBalance.totals.BZ,"80.000000");assert.equal(usdBalance.totals.DZ,"80.000000");assert.equal(usdBalance.balancedMapped,true);
assert.equal(usdBalance.rows.find(row=>row.code==="AL").deduction,"20.000000");
const cdfBalance=balanceReview.currencies.find(row=>row.currency==="CDF").closing;
assert.equal(cdfBalance.unclosedResult,"10.000001");assert.equal(cdfBalance.difference,"10.000001");assert.equal(cdfBalance.reconciliationDifference,"0.000000");assert.equal(cdfBalance.balancedMapped,false);
const partialBalance=buildAssociationBalanceReview(buildSycebnlReclassificationPreview({...input,rows:balanceRows,choices:balanceChoices.slice(1)})).currencies.find(row=>row.currency==="USD").closing;
assert.equal(partialBalance.unresolved.length,1);assert.equal(partialBalance.unresolvedBalance,"100.000000");assert.equal(partialBalance.reconciliationDifference,"0.000000");assert.equal(partialBalance.balancedMapped,false);
console.log("SYCEBNL association balance correspondence review: OK");

const {buildAssociationCashFlowReview,ASSOCIATION_CASH_FLOW_ROWS}=load("@/lib/enterprise/accounting/sycebnl-association-cash-flow-review");
assert.equal(ASSOCIATION_CASH_FLOW_ROWS.length,17);
const cashEvidence={reviewId:"fixture",sourceFingerprint:"fixture",dateFrom:"2026-01-01",dateTo:"2026-12-31",positions:[{currency:"USD",opening:"10.000000",debit:"105.000000",credit:"35.000000",closing:"80.000000"}],entries:[
 {id:"receipt",number:"1",date:"2026-01-02",currency:"USD",debit:"100.000000",credit:"0.000000",nonActivity:false,postingEvent:null,reversalOfEntryId:null},
 {id:"expense",number:"2",date:"2026-01-03",currency:"USD",debit:"0.000000",credit:"30.000000",nonActivity:false,postingEvent:null,reversalOfEntryId:null},
 {id:"transfer",number:"3",date:"2026-01-04",currency:"USD",debit:"5.000000",credit:"5.000000",nonActivity:false,postingEvent:null,reversalOfEntryId:null}
]};
const cashChoices=[{entryId:"receipt",code:"FB",reason:"Grant proof"},{entryId:"expense",code:"FF",reason:"Supplier proof"},{entryId:"transfer",code:"INTERNAL_TRANSFER",reason:"Transfer proof"}];
const completeCash=buildAssociationCashFlowReview(cashEvidence,cashChoices).currencies[0];
assert.equal(completeCash.totals.ZB,"70.000000");assert.equal(completeCash.totals.ZG,"80.000000");assert.equal(completeCash.reviewComplete,true);assert.equal(completeCash.transferGross,"5.000000");
const partialCash=buildAssociationCashFlowReview(cashEvidence,cashChoices.slice(0,2)).currencies[0];
assert.equal(partialCash.unresolvedCount,1);assert.equal(partialCash.reviewComplete,false);assert.equal(partialCash.reconciliationDifference,"0.000000");
assert.equal(buildAssociationCashFlowReview(cashEvidence,[{...cashChoices[0],code:"FF"}]).currencies[0].unresolvedCount,3);
const excludedCash=buildAssociationCashFlowReview({...cashEvidence,entries:cashEvidence.entries.map(row=>({...row,nonActivity:row.id==="receipt"}))},cashChoices).currencies[0];
assert.equal(excludedCash.nonActivityNet,"100.000000");assert.equal(excludedCash.reviewComplete,false);assert.equal(excludedCash.reconciliationDifference,"0.000000");
console.log("SYCEBNL association direct cash flow review: OK");

const {ASSOCIATION_NOTES,buildAssociationNotesReview}=load("@/lib/enterprise/accounting/sycebnl-association-notes-review");
assert.equal(ASSOCIATION_NOTES.length,45);
const noteTwo={A:"Identity fixture",B:"Compliance not established",C:"Methods fixture",D:"Complement fixture"};
const noteChoices=ASSOCIATION_NOTES.map(([code])=>({code,applicability:code==="2"?"A":"NA",content:"Documented fixture",evidence:code==="2"?"Ref 2":""}));
assert.equal(buildAssociationNotesReview(noteChoices,noteTwo).checklistComplete,true);
assert.equal(buildAssociationNotesReview(noteChoices,{...noteTwo,B:""}).documentedCount,44);
assert.throws(()=>buildAssociationNotesReview([{code:"2",applicability:"NA",content:"Not applicable",evidence:""}],noteTwo));
assert.throws(()=>buildAssociationNotesReview([{code:"99",applicability:"A",content:"Invalid",evidence:"Doc"}],noteTwo));
assert.equal(buildAssociationNotesReview([],noteTwo).documentedCount,0);
console.log("SYCEBNL notes preparation checklist: OK");

// Comparative continuity uses exact source balances, not current opening as a proxy for N-1.
const {compareSycebnlPeriods}=load("@/lib/enterprise/accounting/sycebnl-association-dossier");
const prev=buildSycebnlReclassificationPreview({...input,rows:[ledgerRow("a","USD","0.000000","10.000000","0.000000","10.000000")],choices:[choice("a","USD","5211")]});
const curr=buildSycebnlReclassificationPreview({...input,rows:[ledgerRow("a","USD","10.000000","0.000000","1.000000","9.000000")],choices:[choice("a","USD","5211")]});
assert.equal(compareSycebnlPeriods(curr,prev).continuityIssues,0);
assert.equal(compareSycebnlPeriods(curr,prev).mappingChanges,0);
const remapped=buildSycebnlReclassificationPreview({...input,rows:[ledgerRow("a","USD","11.000000","0.000000","1.000000","10.000000")],choices:[choice("a","USD","571")]});
assert.equal(compareSycebnlPeriods(remapped,prev).continuityIssues,1);
assert.equal(compareSycebnlPeriods(remapped,prev).mappingChanges,1);
console.log("SYCEBNL comparative dossier continuity: OK");

const {prepareSycebnlTemplateReview,buildReviewedSycebnlDraft}=load("@/lib/enterprise/accounting/sycebnl-template-review");
const packet=prepareSycebnlTemplateReview();
assert.equal(packet.accounts.length,1133);assert.equal(packet.mappings.length,SEMANTIC_ACCOUNT_REGISTRY.length);assert.equal(packet.events.length,POSTING_EVENTS.length);
assert.equal(packet.postable,false);assert.equal(packet.publicationAllowed,false);assert.ok(packet.accounts.every(row=>row.decision==="PENDING"&&row.classification===null));
assert.equal(packet.mappings.find(row=>row.key==="BANK").proposal,"5211");
assert.ok(packet.mappings.find(row=>row.key==="EQUITY_CAPITAL").reviewNotes.fr);
assert.equal(packet.mappings.find(row=>row.key==="CASH_VARIANCE_EXPENSE").accountCode,null);
assert.equal(packet.publishedBaseline.reference,"OHADA_SYCEBNL@1.0.0");
assert.equal(packet.templateVersion,"1.1.0");
assert.equal(packet.publishedBaseline.reviewDecisionRequired,true);
assert.equal(packet.publishedBaseline.coverage.referenceRows,1133);
assert.equal(packet.publishedBaseline.coverage.publishedAccounts,43);
assert.equal(packet.publishedBaseline.coverage.publishedDirectPostingAccounts,18);
assert.equal(packet.publishedBaseline.coverage.unpublishedReferenceRows,1090);
assert.equal(packet.publishedBaseline.coverage.publishedMappings,10);
assert.equal(packet.publishedBaseline.coverage.unmappedKeys,SEMANTIC_ACCOUNT_REGISTRY.length-10);
assert.equal(packet.publishedBaseline.coverage.statementMappings,0);
assert.equal(packet.accounts.filter(row=>row.publishedBaseline!==null).length,43);
assert.equal(packet.accounts.find(row=>row.code==="4011").publishedBaseline.allowDirectPosting,true);
assert.equal(packet.accounts.find(row=>row.code==="40").publishedBaseline.allowDirectPosting,false);
assert.equal(packet.accounts.find(row=>row.code==="914").publishedBaseline,null);
assert.equal(packet.mappings.find(row=>row.key==="CASH_VARIANCE_EXPENSE").publishedAccountCode,"658");
assert.equal(packet.mappings.find(row=>row.key==="BANK").publishedAccountCode,null);
assert.ok(packet.mappings.every(row=>row.decision==="PENDING"&&row.accountCode===null));

assert.throws(()=>buildReviewedSycebnlDraft(packet));
const reviewFixture={...packet,preparedBy:"Fixture preparer",reviewedBy:"Fixture reviewer",reviewedAt:"2026-12-13",reviewEvidence:"Synthetic structural test only",
 accounts:packet.accounts.map(row=>({...row,decision:row.code.startsWith("9")?"SEPARATE_REGISTER":"LEDGER",reviewEvidence:"Synthetic fixture classification",classification:row.code.startsWith("9")?null:{nameFr:row.sourceLabelFr,nameEn:"Fixture "+row.code,accountType:"ASSET",accountSubtype:null,parentCode:row.sourceHierarchyStatus==="OFFICIAL_HEADING"?row.parentCandidate:null,isControlAccount:false,isSystemAccount:false,allowDirectPosting:!row.hasCandidateChildren}})),
 mappings:packet.mappings.map(row=>({...row,decision:"NOT_APPLICABLE",reviewEvidence:"Synthetic fixture decision",contextPolicy:"Synthetic fixture only"})),
 events:packet.events.map(row=>({...row,decision:"NOT_APPLICABLE",reviewEvidence:"Synthetic fixture decision",testEvidence:"Synthetic fixture only"}))};
assert.throws(()=>buildReviewedSycebnlDraft({...reviewFixture,sourceSha256:"0".repeat(64)}),/SYCEBNL_REVIEW_SOURCE_MISMATCH/);
assert.throws(()=>buildReviewedSycebnlDraft({...reviewFixture,reviewedBy:reviewFixture.preparedBy}),/SYCEBNL_REVIEW_DISTINCT_ACTORS_REQUIRED/);
assert.throws(()=>buildReviewedSycebnlDraft({...reviewFixture,accounts:reviewFixture.accounts.slice(1)}),/SYCEBNL_REVIEW_COVERAGE:ACCOUNTS/);
assert.throws(()=>buildReviewedSycebnlDraft({...reviewFixture,accounts:reviewFixture.accounts.map((row,i)=>i===0?{...row,sourcePage:99}:row)}),/SYCEBNL_REVIEW_TRANSCRIPTION_MISMATCH/);
assert.throws(()=>buildReviewedSycebnlDraft({...reviewFixture,templateVersion:"1.0.0"}),/SYCEBNL_TEMPLATE_VERSION_ALREADY_REGISTERED/);
assert.throws(()=>buildReviewedSycebnlDraft(reviewFixture),/SYCEBNL_REQUIRED_MAPPING/);
console.log("SYCEBNL reviewed draft builder: complete review packet and fail-closed checks OK");

// Fully populated synthetic packet tests structural generation, not regulatory accuracy.
const syntheticLeaves=reviewFixture.accounts.filter(row=>row.classification?.allowDirectPosting&&row.sourceHierarchyStatus!=="SOURCE_ANOMALY");
const syntheticRequired=SEMANTIC_ACCOUNT_REGISTRY.filter(row=>row.requiredForPosting);
const syntheticByKey=new Map(syntheticRequired.map((def,i)=>[def.key,{code:syntheticLeaves[i].code,type:def.expectedAccountTypes[0],subtype:def.expectedAccountSubtypes?.[0]??null}]));
const syntheticByCode=new Map([...syntheticByKey.values()].map(row=>[row.code,row]));
const completeReview={...reviewFixture,
 accounts:reviewFixture.accounts.map(row=>{const mapped=syntheticByCode.get(row.code);return mapped?{...row,classification:{...row.classification,accountType:mapped.type,accountSubtype:mapped.subtype}}:row;}),
 mappings:reviewFixture.mappings.map(row=>syntheticByKey.has(row.key)?{...row,decision:"MAPPED",accountCode:syntheticByKey.get(row.key).code}:row),
 statements:[{statementType:"BALANCE_SHEET",lineCode:"FIXTURE_B",nameFr:"Test structurel",nameEn:"Structural test",normalBalance:"DEBIT",accountCodes:[syntheticLeaves[0].code],sortOrder:1,reviewEvidence:"Synthetic fixture only"},{statementType:"INCOME_STATEMENT",lineCode:"FIXTURE_R",nameFr:"Test structurel",nameEn:"Structural test",normalBalance:"CREDIT",accountCodes:[syntheticLeaves[1].code],sortOrder:1,reviewEvidence:"Synthetic fixture only"}]};
assert.throws(()=>buildReviewedSycebnlDraft({
 ...completeReview,accounts:completeReview.accounts.map(row=>row.code==="8311"?{...row,classification:{...row.classification,parentCode:"831"}}:row),
}),/SYCEBNL_ACCOUNT_PARENT_REVIEW_REQUIRED:8311/);
const built=buildReviewedSycebnlDraft(completeReview);
assert.equal(built.template.accounts.find(row=>row.code==="8311").parentCode,"832");
assert.equal(built.template.accounts.find(row=>row.code==="8415").parentCode,"842");
assert.equal(built.template.status,"DRAFT");assert.equal(built.template.frameworkCode,"OHADA_SYCEBNL");assert.equal(built.template.source.kind,"DTSC_INTERNAL");
assert.equal(built.template.accounts.length,packet.accounts.filter(row=>!row.code.startsWith("9")).length);
assert.equal(built.review.separateAccounts.length,packet.accounts.filter(row=>row.code.startsWith("9")).length);
assert.equal(built.template.semanticMappings.length,syntheticRequired.length);
assert.equal(built.review.independentReviewVerified,false);assert.equal(built.review.publicationAllowed,false);
assert.equal(isAccountingTemplateAllowedForSector("NGO_ASBL",built.template),false);
assert.deepEqual(buildReviewedSycebnlDraft(completeReview),built);
assert.throws(()=>buildReviewedSycebnlDraft({...completeReview,mappings:completeReview.mappings.map(row=>row.key===syntheticRequired[0].key?{...row,accountCode:"99999"}:row)}),/SYCEBNL_MAPPING_ACCOUNT_INCOMPATIBLE/);
console.log("SYCEBNL complete synthetic draft generation: OK (no publication)");

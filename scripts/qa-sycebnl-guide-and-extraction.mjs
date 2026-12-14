import assert from "node:assert/strict";
import {extractCandidates} from "./accounting/sycebnl-extraction-lib.mjs";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
const load=workflowTestLoader({});
const {simulateSycebnlGuide}=load("@/lib/enterprise/accounting/sycebnl-guide-simulation");
const extracted=extractCandidates(" 165   Example account\n165  Duplicate candidate\nContinuation line\f  7925  Another candidate\f",76);
assert.equal(extracted.pages,2);assert.equal(extracted.rows.length,3);assert.equal(extracted.rows[2].pdfPage,77);
assert.deepEqual(extracted.duplicates,[{code:"165",count:2}]);assert.equal(extracted.unresolved[0].text,"Continuation line");
const {getSycebnlReferenceAccount}=load("@/lib/enterprise/accounting/sycebnl-reference");
const cases=[
 ["RESTRICTED_GOODS_FOR_DISTRIBUTION",["654,7542","345,6035,7542,4713","6035,345,4713,7542"],"40.00"],
 ["MEMBERSHIP_DUES",["411,701","57,411"],"60.00"],
 ["RESTRICTED_PROJECT_FUNDS",["52,165","165,7925"],"60.00"],
 ["PUBLIC_OPERATING_GRANT",["4732,711","52,4732","711,477","477,711"],"40.00"],
 ["INTERNATIONAL_INVESTMENT_GRANT_RETURN",["4731,1417","52,4731","1417,4739","4739,52"],"60.00"],
 ["VOLUNTARY_IN_KIND",["901,910","904,914"],"140.00"]
];
for(const [scenario,expected,remaining] of cases){
 const result=simulateSycebnlGuide({scenario,amount:"100",secondaryAmount:"40",currency:"CDF"});
 assert.equal(result.postable,false);assert.equal(result.remaining,remaining);
 assert.deepEqual(result.phases.map(p=>p.lines.map(l=>l.accountCode).join(",")),expected);
 for(const phase of result.phases){
  assert.equal(phase.lines.reduce((total,line)=>total+BigInt(line.debit.replace(".",""))-BigInt(line.credit.replace(".","")),0n),0n);
  assert.equal(phase.balanced,true);
  assert.equal(phase.debitTotal,phase.creditTotal);
  assert.equal(BigInt(phase.debitTotal.replace(".","")),phase.lines.reduce((sum,line)=>sum+BigInt(line.debit.replace(".","")),0n));
  for(const line of phase.lines){
   const account=getSycebnlReferenceAccount(line.accountCode);
   assert.ok(account);
   assert.equal(line.referenceLabelFr,account.labelFr);
   assert.equal(line.referencePdfPage,account.pdfPage);
   assert.equal(line.postable,false);
   assert.equal(line.referenceFamily==="VOLUNTARY_IN_KIND",scenario==="VOLUNTARY_IN_KIND");
  }
 }
 const zero=simulateSycebnlGuide({scenario,amount:"100",secondaryAmount:"0",currency:"CDF"});
 assert.equal(zero.postable,false);
 assert.ok(zero.phases.every(phase=>phase.balanced&&phase.debitTotal===phase.creditTotal));
}
assert.throws(()=>simulateSycebnlGuide({scenario:"RESTRICTED_PROJECT_FUNDS",amount:"100",secondaryAmount:"101",currency:"CDF"}));
assert.equal(simulateSycebnlGuide({scenario:"VOLUNTARY_IN_KIND",amount:"10",secondaryAmount:"100",currency:"CDF"}).remaining,"110.00");
console.log("SYCEBNL guide cases and candidate extraction: OK");

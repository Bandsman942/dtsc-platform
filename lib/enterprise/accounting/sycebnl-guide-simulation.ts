/**
 * Isolated educational preview. NOT a posting builder, chart template, stock
 * valuation, approval or journal entry. User-entered hypothetical amounts only.
 * OHADA guide, applications 4, 9, 13, 16, 19 and 20 (selected cases).
 */
import {getSycebnlReferenceAccount} from "@/lib/enterprise/accounting/sycebnl-reference";

export const SYCEBNL_GUIDE_URI="https://www.ohada.org/wp-content/uploads/2023/04/SYCEBNL-GUIDE-D-APPLICATION.pdf";
export type SycebnlScenario="RESTRICTED_GOODS_FOR_DISTRIBUTION"|"MEMBERSHIP_DUES"|"RESTRICTED_PROJECT_FUNDS"|"PUBLIC_OPERATING_GRANT"|"INTERNATIONAL_INVESTMENT_GRANT_RETURN"|"VOLUNTARY_IN_KIND";
type Line={accountCode:string;semantic:string;debit:string;credit:string};
type Phase={phase:string;lines:Line[]};
const cents=(value:string)=>{
 if(!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value))throw new Error("SYCEBNL_SIMULATION_AMOUNT_INVALID");
 const [whole,fraction=""]=value.split(".");
 return BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
};
const money=(value:bigint)=>String(value/BigInt(100))+"."+String(value%BigInt(100)).padStart(2,"0");
export function simulateSycebnlGuide(input:{scenario:SycebnlScenario;amount:string;secondaryAmount:string;currency:string}){
 const amount=cents(input.amount),secondary=cents(input.secondaryAmount);
 if(amount<=BigInt(0)||(input.scenario!=="VOLUNTARY_IN_KIND"&&secondary>amount)||!/^[A-Z]{3}$/.test(input.currency))throw new Error("SYCEBNL_SIMULATION_AMOUNT_INVALID");
 const pair=(debit:string,dk:string,credit:string,ck:string,value:bigint):Line[]=>[
  {accountCode:debit,semantic:dk,debit:money(value),credit:"0.00"},
  {accountCode:credit,semantic:ck,debit:"0.00",credit:money(value)},
 ];
 let phases:Phase[],page:number;
 if(input.scenario==="RESTRICTED_GOODS_FOR_DISTRIBUTION"){
  page=22;phases=[{phase:"RECEIPT",lines:pair("654","GOODS_TO_DISTRIBUTE_EXPENSE","7542","IN_KIND_RECEIVED_INCOME",amount)}];
  if(secondary>BigInt(0)){
   phases.push({phase:"CLOSE",lines:[...pair("345","RESTRICTED_DONATED_STOCK","6035","DONATED_STOCK_VARIATION",secondary),...pair("7542","IN_KIND_RECEIVED_INCOME","4713","UNCONSUMED_DONATIONS_LIABILITY",secondary)]});
   phases.push({phase:"REOPEN",lines:[...pair("6035","DONATED_STOCK_VARIATION","345","RESTRICTED_DONATED_STOCK",secondary),...pair("4713","UNCONSUMED_DONATIONS_LIABILITY","7542","IN_KIND_RECEIVED_INCOME",secondary)]});
  }
 }else if(input.scenario==="MEMBERSHIP_DUES"){
  page=28;phases=[{phase:"ASSESSMENT",lines:pair("411","MEMBER_RECEIVABLE","701","MEMBERSHIP_DUES_INCOME",amount)}];
  if(secondary>BigInt(0))phases.push({phase:"CASH_COLLECTION",lines:pair("57","CASH","411","MEMBER_RECEIVABLE",secondary)});
 }else if(input.scenario==="RESTRICTED_PROJECT_FUNDS"){
  page=11;phases=[{phase:"BANK_RECEIPT",lines:pair("52","BANK","165","RESTRICTED_PROJECT_FUNDS",amount)}];
  if(secondary>BigInt(0))phases.push({phase:"CONSUMED_FUNDS_RELEASE",lines:pair("165","RESTRICTED_PROJECT_FUNDS","7925","RESTRICTED_FUNDS_RELEASE",secondary)});
 }else if(input.scenario==="PUBLIC_OPERATING_GRANT"){
  page=30;phases=[{phase:"NOTIFICATION",lines:pair("4732","OPERATING_GRANT_RECEIVABLE","711","PUBLIC_OPERATING_GRANT",amount)},{phase:"BANK_RECEIPT",lines:pair("52","BANK","4732","OPERATING_GRANT_RECEIVABLE",amount)}];
  if(secondary>BigInt(0))phases.push({phase:"DEFER_FUTURE_PERIODS",lines:pair("711","PUBLIC_OPERATING_GRANT","477","DEFERRED_INCOME",secondary)},{phase:"FUTURE_PERIOD_RELEASE_TOTAL",lines:pair("477","DEFERRED_INCOME","711","PUBLIC_OPERATING_GRANT",secondary)});
 }else if(input.scenario==="INTERNATIONAL_INVESTMENT_GRANT_RETURN"){
  page=32;phases=[{phase:"NOTIFICATION",lines:pair("4731","INVESTMENT_GRANT_RECEIVABLE","1417","INTERNATIONAL_INVESTMENT_GRANT",amount)},{phase:"BANK_RECEIPT",lines:pair("52","BANK","4731","INVESTMENT_GRANT_RECEIVABLE",amount)}];
  if(secondary>BigInt(0))phases.push({phase:"RETURN_OBLIGATION",lines:pair("1417","INTERNATIONAL_INVESTMENT_GRANT","4739","GRANT_RETURN_PAYABLE",secondary)},{phase:"RETURN_PAYMENT",lines:pair("4739","GRANT_RETURN_PAYABLE","52","BANK",secondary)});
 }else if(input.scenario==="VOLUNTARY_IN_KIND"){
  page=33;phases=[{phase:"VOLUNTARY_GOODS",lines:pair("901","VOLUNTARY_GOODS_USE","910","VOLUNTARY_GOODS_RESOURCE",amount)}];
  if(secondary>BigInt(0))phases.push({phase:"VOLUNTEER_SERVICE",lines:pair("904","VOLUNTEER_SERVICE_USE","914","VOLUNTEER_SERVICE_RESOURCE",secondary)});
 }else throw new Error("SYCEBNL_SIMULATION_SCOPE_UNSUPPORTED");
 // Cross-check every illustrative line against the candidate reference, not the live chart.
 // This never resolves a tenant account or creates a posting instruction.
 const reviewedPhases = phases.map(phase => {
  let debitTotal = BigInt(0), creditTotal = BigInt(0);
  const lines = phase.lines.map(line => {
   const account = getSycebnlReferenceAccount(line.accountCode);
   if (!account || !account.labelFr || account.hierarchyStatus === "SOURCE_ANOMALY" || account.hierarchyStatus === "MISSING_PARENT") throw new Error("SYCEBNL_SIMULATION_REFERENCE_REVIEW_REQUIRED");
   const debit = cents(line.debit), credit = cents(line.credit);
   if ((debit > BigInt(0)) === (credit > BigInt(0))) throw new Error("SYCEBNL_SIMULATION_LINE_INVALID");
   debitTotal += debit;
   creditTotal += credit;
   return {...line,referenceLabelFr:account.labelFr,referencePdfPage:account.pdfPage,referenceFamily:account.family,postable:false as const};
  });
  const voluntary = input.scenario === "VOLUNTARY_IN_KIND";
  if (debitTotal !== creditTotal || lines.some(line => (line.referenceFamily === "VOLUNTARY_IN_KIND") !== voluntary || line.referenceFamily === "ANALYTICAL")) throw new Error("SYCEBNL_SIMULATION_PHASE_INVALID");
  return {...phase,lines,debitTotal:money(debitTotal),creditTotal:money(creditTotal),balanced:true as const};
 });
 return {kind:"EDUCATIONAL_PREVIEW_ONLY" as const,postable:false as const,sourceUri:SYCEBNL_GUIDE_URI,page,currency:input.currency,phases:reviewedPhases,remaining:money(input.scenario==="VOLUNTARY_IN_KIND"?amount+secondary:["MEMBERSHIP_DUES","RESTRICTED_PROJECT_FUNDS","INTERNATIONAL_INVESTMENT_GRANT_RETURN"].includes(input.scenario)?amount-secondary:secondary)};
}

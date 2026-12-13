/**
 * Isolated educational preview. NOT a posting builder, chart template, stock
 * valuation, approval or journal entry. User-entered hypothetical amounts only.
 * Guide OHADA, application 9 p.22 and application 13 p.28.
 */
export const SYCEBNL_GUIDE_URI="https://www.ohada.org/wp-content/uploads/2023/04/SYCEBNL-GUIDE-D-APPLICATION.pdf";
export type SycebnlScenario="RESTRICTED_GOODS_FOR_DISTRIBUTION"|"MEMBERSHIP_DUES";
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
 if(amount<=BigInt(0)||secondary>amount||!/^[A-Z]{3}$/.test(input.currency))throw new Error("SYCEBNL_SIMULATION_AMOUNT_INVALID");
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
 }else throw new Error("SYCEBNL_SIMULATION_SCOPE_UNSUPPORTED");
 return {kind:"EDUCATIONAL_PREVIEW_ONLY" as const,postable:false as const,sourceUri:SYCEBNL_GUIDE_URI,page,currency:input.currency,phases,remaining:money(input.scenario==="MEMBERSHIP_DUES"?amount-secondary:secondary)};
}

import {getSycebnlReferenceAccount,SYCEBNL_REFERENCE_METADATA} from "@/lib/enterprise/accounting/sycebnl-reference";

// A working crosswalk, not an adoption or opening-balance import.
export type HistoricalReviewRow={accountId:string;code:string;currency:string;opening:string;debit:string;credit:string;closing:string;resultDebit?:string;resultCredit?:string};
export type ReclassificationChoice={accountId:string;currency:string;targetCode:string;reason:string};
type Amounts={opening:bigint;debit:bigint;credit:bigint;closing:bigint};
function parse(value:string):bigint{
 if(!/^-?\d{1,30}\.\d{6}$/.test(value))throw new Error("RECLASSIFICATION_AMOUNT_INVALID");
 const negative=value.startsWith("-");
 const amount=BigInt(value.replace(/^-/,"").replace(".",""));
 return negative?-amount:amount;
}
function money(value:bigint){
 const negative=value<BigInt(0),absolute=negative?-value:value;
 return (negative?"-":"")+String(absolute/BigInt(1000000))+"."+String(absolute%BigInt(1000000)).padStart(6,"0");
}
const key=(accountId:string,currency:string)=>JSON.stringify([accountId,currency]);
function zero():Amounts{return {opening:BigInt(0),debit:BigInt(0),credit:BigInt(0),closing:BigInt(0)};}
function add(left:Amounts,right:Amounts):Amounts{return {opening:left.opening+right.opening,debit:left.debit+right.debit,credit:left.credit+right.credit,closing:left.closing+right.closing};}
function serialize(v:Amounts){return {opening:money(v.opening),debit:money(v.debit),credit:money(v.credit),closing:money(v.closing)};}
export function buildSycebnlReclassificationPreview(input:{reference:string;revision:number;rows:readonly HistoricalReviewRow[];choices:readonly ReclassificationChoice[]}){
 if(input.reference!==SYCEBNL_REFERENCE_METADATA.reference||input.revision!==SYCEBNL_REFERENCE_METADATA.transcriptionRevision)throw new Error("RECLASSIFICATION_REFERENCE_STALE");
 if(input.rows.length>2000||input.choices.length>input.rows.length)throw new Error("RECLASSIFICATION_LIMIT");
 const rows=new Map<string,HistoricalReviewRow>();
 for(const row of input.rows){
  const id=key(row.accountId,row.currency);
  if(!row.accountId||!/^[A-Z]{3}$/.test(row.currency)||rows.has(id))throw new Error("RECLASSIFICATION_SOURCE_INVALID");
  rows.set(id,row);
 }
 const choices=new Map<string,ReclassificationChoice>();
 for(const choice of input.choices){
  const id=key(choice.accountId,choice.currency);
  if(!rows.has(id)||choices.has(id))throw new Error("RECLASSIFICATION_CHOICE_INVALID");
  choices.set(id,choice);
 }
 const targetTotals=new Map<string,{currency:string;targetCode:string;labelFr:string;sourceCount:number;amounts:Amounts}>();
 const currencyTotals=new Map<string,{currency:string;source:Amounts;assigned:Amounts;unassigned:Amounts}>();
 const lines=input.rows.map(row=>{
  const amount={opening:parse(row.opening),debit:parse(row.debit),credit:parse(row.credit),closing:parse(row.closing)};
  if(amount.debit<BigInt(0)||amount.credit<BigInt(0)||amount.opening+amount.debit-amount.credit!==amount.closing)throw new Error("RECLASSIFICATION_SOURCE_BALANCE_INVALID");
  const choice=choices.get(key(row.accountId,row.currency));
  const candidate=choice?getSycebnlReferenceAccount(choice.targetCode.trim()):undefined;
  // Only terminal accounts in classes 1–8. Separate analytical and in-kind
  // records need a dedicated process and must not absorb historical ledger balances.
  const valid=!!candidate&&!!candidate.labelFr&&!candidate.hasCandidateChildren&&candidate.hierarchyStatus!=="SOURCE_ANOMALY"&&candidate.hierarchyStatus!=="MISSING_PARENT"&&["BALANCE_SHEET","ORDINARY_ACTIVITY","OTHER_ACTIVITY"].includes(candidate.family);
  const reason=choice?.reason.trim()??"";
  const assigned=!!choice&&valid&&reason.length>=5&&reason.length<=500;
  const totals=currencyTotals.get(row.currency)??{currency:row.currency,source:zero(),assigned:zero(),unassigned:zero()};
  totals.source=add(totals.source,amount);
  if(assigned&&candidate?.labelFr){
   totals.assigned=add(totals.assigned,amount);
   const id=key(candidate.code,row.currency);
   const target=targetTotals.get(id)??{currency:row.currency,targetCode:candidate.code,labelFr:candidate.labelFr,sourceCount:0,amounts:zero()};
   target.amounts=add(target.amounts,amount);target.sourceCount++;targetTotals.set(id,target);
  }else totals.unassigned=add(totals.unassigned,amount);
  currencyTotals.set(row.currency,totals);
  return {...row,targetCode:choice?.targetCode.trim()??"",targetLabelFr:candidate?.labelFr??null,targetPage:candidate?.pdfPage??null,reason,
   status:!choice?"UNASSIGNED" as const:!valid?"INVALID_TARGET" as const:!assigned?"REASON_REQUIRED" as const:"PROPOSED" as const,postable:false as const};
 });
 const proposedCount=lines.filter(row=>row.status==="PROPOSED").length;
 return {kind:"RECLASSIFICATION_WORKSHEET" as const,reference:input.reference,revision:input.revision,postable:false as const,regulatory:false as const,approvedCount:0,
  proposedCount,remainingCount:lines.length-proposedCount,allRowsProposed:lines.length>0&&proposedCount===lines.length,
  lines,targets:[...targetTotals.values()].map(({amounts,...row})=>({...row,...serialize(amounts)})),
  currencies:[...currencyTotals.values()].map(t=>({currency:t.currency,source:serialize(t.source),assigned:serialize(t.assigned),unassigned:serialize(t.unassigned),
   conserved:(Object.keys(t.source) as (keyof Amounts)[]).every(k=>t.source[k]===t.assigned[k]+t.unassigned[k])}))};
}

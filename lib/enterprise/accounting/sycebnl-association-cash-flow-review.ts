// Association cash flow working review. JO p.348, direct method.
// The user's classifications are proposals, not accounting postings.
export const ASSOCIATION_CASH_FLOW_ROWS=[
 ["FA","Cotisations encaissées","Membership dues received",1],
 ["FB","Subventions d'exploitation et d'équilibre encaissées","Operating and balancing grants received",1],
 ["FC","Revenus liés à la générosité encaissés","Giving-related income received",1],
 ["FD","Revenus des manifestations encaissés","Event income received",1],
 ["FE","Autres revenus encaissés","Other income received",1],
 ["FF","Sommes versées aux fournisseurs hors investissements","Payments to non-investment suppliers",-1],
 ["FG","Sommes versées au personnel","Payments to personnel",-1],
 ["FH","Autres décaissements","Other disbursements",-1],
 ["FI","Acquisitions d'immobilisations incorporelles et corporelles","Acquisition of intangible and tangible assets",-1],
 ["FJ","Acquisitions d'immobilisations financières","Acquisition of financial assets",-1],
 ["FK","Cessions d'immobilisations incorporelles et corporelles","Disposal of intangible and tangible assets",1],
 ["FL","Cessions d'immobilisations financières","Disposal of financial assets",1],
 ["FM","Dotations et autres fonds propres encaissés","Endowments and other equity received",1],
 ["FN","Subventions d'investissement reçues","Investment grants received",1],
 ["FO","Décaissements des dotations et autres fonds propres","Endowment and other equity disbursements",-1],
 ["FP","Emprunts et autres dettes financières encaissés","Borrowings and other financial debt received",1],
 ["FQ","Remboursements des emprunts et autres dettes financières","Repayment of borrowings and other financial debt",-1],
] as const;
export type CashFlowCode=typeof ASSOCIATION_CASH_FLOW_ROWS[number][0];
export type CashFlowEntry={id:string;number:string;date:string;currency:string;debit:string;credit:string;nonActivity:boolean;postingEvent:string|null;reversalOfEntryId:string|null};
export type CashFlowPosition={currency:string;opening:string;debit:string;credit:string;closing:string};
export type CashFlowChoice={entryId:string;code:CashFlowCode|"INTERNAL_TRANSFER";reason:string};
export type CashFlowEvidence={reviewId:string;sourceFingerprint:string;dateFrom:string;dateTo:string;positions:CashFlowPosition[];entries:CashFlowEntry[]};
const ZERO=BigInt(0);
function read(value:string){if(!/^-?\d{1,30}\.\d{6}$/.test(value))throw Error("SYCEBNL_CASH_FLOW_AMOUNT_INVALID");return BigInt(value.replace(".",""));}
function money(v:bigint){const n=v<ZERO?-v:v;return (v<ZERO?"-":"")+String(n/BigInt(1000000))+"."+String(n%BigInt(1000000)).padStart(6,"0");}
export function isWorkingCashAccount(code:string){return /^(50|51|52|53|55|56|57)/.test(code);}
export function buildAssociationCashFlowReview(evidence:CashFlowEvidence,choices:readonly CashFlowChoice[]){
 if(evidence.entries.length>2000)throw Error("SYCEBNL_CASH_FLOW_LIMIT");
 const entries=new Map(evidence.entries.map(row=>[row.id,row]));
 if(entries.size!==evidence.entries.length)throw Error("SYCEBNL_CASH_FLOW_DUPLICATE");
 const selected=new Map<string,CashFlowChoice>();
 for(const choice of choices){if(selected.has(choice.entryId)||!entries.has(choice.entryId))throw Error("SYCEBNL_CASH_FLOW_CHOICE_INVALID");selected.set(choice.entryId,choice);}
 const currencies=new Set(evidence.positions.map(row=>row.currency));
 if(currencies.size!==evidence.positions.length||evidence.entries.some(row=>!currencies.has(row.currency)))throw Error("SYCEBNL_CASH_FLOW_CURRENCY_INVALID");
 return {kind:"ASSOCIATION_CASH_FLOW_REVIEW" as const,postable:false as const,regulatory:false as const,sourcePages:[348],currencies:evidence.positions.map(position=>{
  const totals=new Map<CashFlowCode,bigint>();
  let sourceDebit=ZERO,sourceCredit=ZERO,unclassifiedDebit=ZERO,unclassifiedCredit=ZERO,excluded=ZERO,transferGross=ZERO;
  let unresolvedCount=0;
  const lines=evidence.entries.filter(row=>row.currency===position.currency).map(row=>{
   const d=read(row.debit),c=read(row.credit);if(d<ZERO||c<ZERO)throw Error("SYCEBNL_CASH_FLOW_AMOUNT_INVALID");
   sourceDebit+=d;sourceCredit+=c;
   const choice=selected.get(row.id),definition=ASSOCIATION_CASH_FLOW_ROWS.find(item=>item[0]===choice?.code);
   const reason=choice?.reason.trim()??"",qualified=reason.length>=5&&reason.length<=500;
   let status:"NON_ACTIVITY"|"PROPOSED"|"TRANSFER_PROPOSED"|"UNRESOLVED";
   if(row.nonActivity){excluded+=d-c;status="NON_ACTIVITY";}
   else if(qualified&&choice?.code==="INTERNAL_TRANSFER"&&d===c&&d>ZERO){transferGross+=d;status="TRANSFER_PROPOSED";}
   else if(qualified&&definition&&((definition[3]===1&&d>ZERO&&c===ZERO)||(definition[3]===-1&&c>ZERO&&d===ZERO))){totals.set(definition[0],(totals.get(definition[0])??ZERO)+d-c);status="PROPOSED";}
   else{unclassifiedDebit+=d;unclassifiedCredit+=c;unresolvedCount++;status="UNRESOLVED";}
   return {...row,choice:choice?.code??"",reason,status};
  });
  const rows=ASSOCIATION_CASH_FLOW_ROWS.map(([code,fr,en])=>({code,fr,en,amount:money(totals.get(code)??ZERO)}));
  const sum=(codes:readonly CashFlowCode[])=>codes.reduce((n,code)=>n+(totals.get(code)??ZERO),ZERO);
  const za=read(position.opening),zb=sum(["FA","FB","FC","FD","FE","FF","FG","FH"]),zc=sum(["FI","FJ","FK","FL"]),zd=sum(["FM","FN","FO"]),ze=sum(["FP","FQ"]),zf=zb+zc+zd+ze,zg=za+zf,closing=read(position.closing);
  const movementMatches=sourceDebit===read(position.debit)&&sourceCredit===read(position.credit)&&za+sourceDebit-sourceCredit===closing;
  return {currency:position.currency,rows,lines,totals:Object.fromEntries(Object.entries({ZA:za,ZB:zb,ZC:zc,ZD:zd,ZE:ze,FINANCING:zd+ze,ZF:zf,ZG:zg}).map(([k,v])=>[k,money(v)])),
   ledgerClosing:position.closing,nonActivityNet:money(excluded),unclassifiedDebit:money(unclassifiedDebit),unclassifiedCredit:money(unclassifiedCredit),transferGross:money(transferGross),
   unresolvedCount,movementMatches,reconciliationDifference:money(closing-zg-excluded-unclassifiedDebit+unclassifiedCredit),workingDifference:money(closing-zg),
   reviewComplete:movementMatches&&unresolvedCount===0&&excluded===ZERO&&closing===zg};
 })};
}

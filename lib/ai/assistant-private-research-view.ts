import { privateResearchEvidence, type PrivateResearchStep } from "./assistant-private-research-contract.ts";
type Evidence=NonNullable<ReturnType<typeof privateResearchEvidence>>;
export type MetricRow={metric:string;unit:string;value:string|null};
export function privateEvidenceRows(evidence:Evidence):MetricRow[]{
 const data=evidence.data;
 const rows:MetricRow[]=[];
 const add=(metric:string,unit:string,value:string|number|null)=>rows.push({metric,unit,value:value===null?null:String(value)});
 if("sessionAnalytics" in data){
   const {metrics,totals}=data.sessionAnalytics;
   add("cashSessionsTotal","COUNT",metrics.total);add("cashSessionsOpen","COUNT",metrics.open);add("cashSessionsPending","COUNT",metrics.pending);
   for(const row of totals)add("cashSession_"+row.metric,row.currencyCode,row.amount);
 }else if("flow" in data){
   for(const row of data.flow.totals)add("CONFIRMED_FLOW_"+row.direction,row.currencyCode,row._sum.amount);
 }else if("totals" in data||"totalsByCurrency" in data){
   const groups="totals" in data?data.totals:data.totalsByCurrency;
   for(const group of groups){
     if("value" in group){add("STOCK_VALUE_"+("valuationBasis" in group?group.valuationBasis:"CURRENT_LAYER_PROJECTION"),group.currencyCode,group.value);continue;}
     for(const [metric,value] of Object.entries(group._sum))add("direction" in group?"CONFIRMED_PAYMENT_"+group.direction:metric,group.currencyCode,value);
   }
 }else if("approvedDiscrepancies" in data){
   for(const row of data.approvedDiscrepancies)add(row.metric+" / "+row.accountType,row.currencyCode,row.amount);
   for(const row of data.statusCounts)add(row.status,"COUNT",row._count._all);
 }else if("active" in data){
   add("active","COUNT",data.active);add("withActiveContract","COUNT",data.withActiveContract);add("withoutActiveContract","COUNT",data.withoutActiveContract);
 }
 return rows;
}
const allowed=new Set<string>(["FINANCE_CASH_READ","FINANCE_RECEIVABLES_READ","FINANCE_TREASURY_READ","FINANCE_ASSETS_READ","FINANCE_PAYMENTS_READ","FINANCE_INVENTORY_READ","ERP_RETAIL_POS_READ","ERP_MOBILE_MONEY_READ","ERP_TELCO_READ","ERP_RETAIL_CLOSE_READ","ERP_HR_AGGREGATES_READ"]);
export function parsePrivateReportEvidence(value:unknown){
 if(!value||typeof value!=="object")return null;
 const step=value as Record<string,unknown>;
 if(step.status!=="success"||typeof step.auditId!=="string"||!step.evidence||typeof step.evidence!=="object")return null;
 const e=step.evidence as Record<string,unknown>;
 if(typeof e.toolCode!=="string"||!allowed.has(e.toolCode))return null;
 const evidence=privateResearchEvidence(e.toolCode as PrivateResearchStep["toolCode"],{toolName:e.toolCode,status:e.readerStatus,asOf:e.asOf,data:e.data});
 return evidence?{auditId:step.auditId,evidence}:null;
}

/** Only non-overlapping counts from the same reader. Never graph mixed
 * currencies, overlapping financial metrics, or suppressed HR data. */
export function privateEvidenceCountChart(evidence:Evidence){
 const data=evidence.data;
 if("statusCounts" in data){
   if(data.statusCounts.length>20||!data.statusCounts.length||new Set(data.statusCounts.map(r=>r.status)).size!==data.statusCounts.length||data.statusCounts.reduce((sum,row)=>sum+row._count._all,0)!==data.total)return null;
   return data.statusCounts.map(row=>({label:row.status,count:row._count._all}));
 }
 if("withActiveContract" in data&&!data.suppressed&&data.active!==null&&data.withActiveContract!==null&&data.withoutActiveContract!==null&&data.withActiveContract+data.withoutActiveContract===data.active){
   return [{label:"WITH_ACTIVE_CONTRACT",count:data.withActiveContract},{label:"WITHOUT_ACTIVE_CONTRACT",count:data.withoutActiveContract}];
 }
 return null;
}

/** CSV contains only the validated aggregate view, never arbitrary raw ERP fields.
 * Exact decimal strings are written verbatim; import the value column as text
 * in Excel if more than 15 significant digits are required. */
export function filterPrivateEvidenceRows(rows:MetricRow[],unit:string){return unit?rows.filter(row=>row.unit===unit):rows;}
export function privateEvidenceUnits(steps:readonly unknown[]){return [...new Set(steps.flatMap(step=>{const parsed=parsePrivateReportEvidence(step);return parsed?privateEvidenceRows(parsed.evidence).map(row=>row.unit):[];}))].sort();}
export function privateEvidenceCsv(steps: readonly unknown[], historical: boolean,unit="") {
 const quote=(value:string)=>'"'+value.replace(/"/g,'""')+'"';
 const text=(value:string)=>quote(/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value)?"'"+value:value);
 const rows=[["source","audit_id","as_of","reader_status","historical","metric","unit","decimal_value","value_status","provenance","site_id","period_start","period_end","scope"].map(quote).join(",")];
 for(const step of steps.slice(0,3)){
  const parsed=parsePrivateReportEvidence(step);
  if(!parsed){rows.push(["","","","UNAVAILABLE",String(historical),"","","","UNAVAILABLE","","","","",""].map(text).join(","));continue;}
  const {auditId,evidence}=parsed;
  const metrics=filterPrivateEvidenceRows(privateEvidenceRows(evidence),unit);
  if(unit&&!metrics.length)continue;
  for(const row of metrics.length?metrics:[{metric:"",unit:"",value:null}]){
   const value=row.value!==null&&/^-?\d+(?:\.\d+)?$/.test(row.value)?row.value:null;
   rows.push([text(evidence.toolCode),text(auditId),text(evidence.asOf),text(evidence.readerStatus),quote(String(historical)),text(row.metric),text(row.unit),quote(value??""),quote(value===null?"UNAVAILABLE":"REPORTED"),text(JSON.stringify(evidence.data.provenance)),text("siteId" in evidence.data?evidence.data.siteId??"":""),text("periodStart" in evidence.data?evidence.data.periodStart:"flow" in evidence.data?evidence.data.flow.periodStart:""),text("periodEnd" in evidence.data?evidence.data.periodEnd:"flow" in evidence.data?evidence.data.flow.periodEnd:""),text("scope" in evidence.data?evidence.data.scope:"")].join(","));
  }
 }
 return "\uFEFF"+rows.join("\r\n")+"\r\n";
}

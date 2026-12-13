import catalog from "@/lib/enterprise/accounting/templates/sycebnl/reference-index.v0.1.0.json";
export const SYCEBNL_REFERENCE_METADATA={reference:catalog.reference,status:catalog.status,postable:false as const,sourceSha256:catalog.sourceSha256,count:catalog.rows.length,labeledCount:catalog.rows.filter(row=>row.labelFr!==null).length,transcriptionRevision:catalog.transcriptionRevision,coverageByClass:Array.from({length:9},(_,i)=>String(i+1)).map(classCode=>{const rows=catalog.rows.filter(row=>row.code.startsWith(classCode));return {classCode,total:rows.length,labeled:rows.filter(row=>row.labelFr!==null).length};})};
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function searchSycebnlReference(query:string,classCode:string,page:number,missingOnly=false){
 const search=normalize(query).slice(0,120);
 const filtered=catalog.rows.filter(row=>(!missingOnly||row.labelFr===null)&&(!classCode||row.code.startsWith(classCode))&&(!search||row.code.includes(search)||normalize(row.labelFr??"").includes(search)));
 const pageSize=20,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),safePage=Math.max(1,Math.min(pageCount,Number.isSafeInteger(page)?page:1));
 return {items:filtered.slice((safePage-1)*pageSize,safePage*pageSize),total:filtered.length,page:safePage,pageCount};
}

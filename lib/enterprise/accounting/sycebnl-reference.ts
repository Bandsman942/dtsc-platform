import catalog from "@/lib/enterprise/accounting/templates/sycebnl/reference-index.v0.1.0.json";
// Documentary hierarchy only; no authorization to post or adopt accounts.
const officialHeadings = new Map(
 catalog.sourceAnomalies.flatMap(item => item.codes.map(code => [code, item.headingCode] as const)),
);
const codes = new Set(catalog.rows.map(row => row.code));
function referenceFamily(code: string) {
 if (/^[1-5]/.test(code)) return "BALANCE_SHEET" as const;
 if (/^[67]/.test(code)) return "ORDINARY_ACTIVITY" as const;
 if (code.startsWith("8")) return "OTHER_ACTIVITY" as const;
 if (/^9[01]/.test(code)) return "VOLUNTARY_IN_KIND" as const;
 if (/^9[2-9]/.test(code)) return "ANALYTICAL" as const;
 return "UNCLASSIFIED" as const;
}
const referenceRowsWithParent = catalog.rows.map(row => {
 const officialHeading = officialHeadings.get(row.code);
 const candidate = officialHeading ?? row.code.slice(0,-1);
 const parentCode = row.code.length>2 && codes.has(candidate) ? candidate : null;
 return {...row, parentCode, family:referenceFamily(row.code),
  hierarchyStatus:parentCode?(officialHeading?"OFFICIAL_HEADING":"DECIMAL_PREFIX_CANDIDATE"):row.code.length===2?"ROOT":"MISSING_PARENT",
  postable:false as const};
});
const parentCodes = new Set(referenceRowsWithParent.flatMap(row => row.parentCode?[row.parentCode]:[]));
const referenceRows = referenceRowsWithParent.map(row => ({...row,hasCandidateChildren:parentCodes.has(row.code)}));
const referenceByCode = new Map(referenceRows.map(row => [row.code, row]));
export function listSycebnlReferenceAccounts(){
 return referenceRows.map(row=>({...row}));
}
export function getSycebnlReferenceAccount(code: string) {
 return referenceByCode.get(code);
}
export const SYCEBNL_REFERENCE_METADATA={reference:catalog.reference,status:catalog.status,postable:false as const,sourceSha256:catalog.sourceSha256,count:catalog.rows.length,labeledCount:catalog.rows.filter(row=>row.labelFr!==null).length,transcriptionRevision:catalog.transcriptionRevision,hierarchyReviewCount:referenceRows.filter(row=>row.hierarchyStatus==="MISSING_PARENT").length,coverageByClass:Array.from({length:9},(_,i)=>String(i+1)).map(classCode=>{const rows=catalog.rows.filter(row=>row.code.startsWith(classCode));return {classCode,total:rows.length,labeled:rows.filter(row=>row.labelFr!==null).length};})};
const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function searchSycebnlReference(query:string,classCode:string,page:number,missingOnly=false,hierarchyReviewOnly=false){
 const search=normalize(query).slice(0,120);
 const filtered=referenceRows.filter(row=>(!hierarchyReviewOnly||row.hierarchyStatus==="MISSING_PARENT")&&(!missingOnly||row.labelFr===null)&&(!classCode||row.code.startsWith(classCode))&&(!search||row.code.includes(search)||normalize(row.labelFr??"").includes(search)));
 const pageSize=20,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),safePage=Math.max(1,Math.min(pageCount,Number.isSafeInteger(page)?page:1));
 return {items:filtered.slice((safePage-1)*pageSize,safePage*pageSize),total:filtered.length,page:safePage,pageCount};
}

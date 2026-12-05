import { z } from "zod";
export const ASSISTANT_RESEARCH_ENDPOINT = "/api/chat/v2?operation=research";
export const RESEARCH_MIN_QUERIES=2;
export const RESEARCH_MAX_QUERIES=4;
export const RESEARCH_QUERY_LIMIT=260;
export const researchInputSchema = z.strictObject({
  scope: z.enum(["personal","enterprise"]),
  messageId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  queries: z.array(z.string().trim().min(3).max(RESEARCH_QUERY_LIMIT)).min(RESEARCH_MIN_QUERIES).max(RESEARCH_MAX_QUERIES).refine(queries=>new Set(queries.map(query=>query.toLowerCase())).size===queries.length),
  publicOnly: z.literal(true),
});
export type ResearchHit={title:string;url:string;description:string;age:string|null};
export type ResearchStep={query:string;status:"success"|"unavailable";checkedAt:string;auditId:string|null;hits:ResearchHit[]};
export type ResearchReport={status:"completed"|"partial"|"unavailable";steps:ResearchStep[]};
const text=(value:unknown,max:number)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max):"";
export function parseResearchHits(raw:unknown):ResearchHit[]|null{
  if(!raw||typeof raw!=="object")return null;
  const result=raw as {untrusted?:unknown;content?:unknown};
  if(result.untrusted!==true||typeof result.content!=="string"||result.content.length>160000)return null;
  let decoded:unknown;try{decoded=JSON.parse(result.content);}catch{return null;}
  if(!decoded||typeof decoded!=="object"||!Array.isArray((decoded as {results?:unknown}).results))return null;
  const seen=new Set<string>(),hits:ResearchHit[]=[];
  for(const item of (decoded as {results:unknown[]}).results.slice(0,10)){
    if(!item||typeof item!=="object")continue;
    const v=item as Record<string,unknown>;if(typeof v.url!=="string"||v.url.length>2048)continue;
    let url:URL;try{url=new URL(v.url);}catch{continue;}
    if(!["https:","http:"].includes(url.protocol)||url.username||url.password)continue;
    url.hash="";
    if(seen.has(url.href))continue;seen.add(url.href);
    hits.push({title:text(v.title,220)||url.hostname,url:url.href,description:text(v.description,600),age:text(v.age,80)||null});
  }
  return hits;
}
export function researchReport(steps:ResearchStep[]):ResearchReport{
  const count=steps.filter(step=>step.status==="success").length;
  return {status:count===steps.length&&count>0?"completed":count>0?"partial":"unavailable",steps};
}
/** Compare source coverage, never infer factual agreement from repeated URLs. */
export function researchCoverage(report:ResearchReport){
  const byUrl=new Map<string,{hit:ResearchHit;steps:number[];differentExcerpts:boolean}>();
  report.steps.forEach((step,index)=>{if(step.status!=="success")return;for(const hit of step.hits){
    const item=byUrl.get(hit.url);
    if(!item)byUrl.set(hit.url,{hit,steps:[index+1],differentExcerpts:false});
    else{if(!item.steps.includes(index+1))item.steps.push(index+1);if(item.hit.description!==hit.description)item.differentExcerpts=true;}
  }});
  return [...byUrl.values()].map((item,index)=>({...item,reference:index+1}));
}
export function researchReportText(report:ResearchReport,locale:string){
  const fr=locale!=="en";
  const lines=[fr?"## Recherche publique — extraits non vérifiés":"## Public research — unverified excerpts",fr?"Ces résultats ne prouvent pas les affirmations du rapport. Pages originales et divergences à vérifier.":"These results do not verify the report's claims. Original pages and differences require review."];
  const coverage=researchCoverage(report);
  const references=new Map(coverage.map(item=>[item.hit.url,item.reference]));
  for(const [index,step] of report.steps.entries()){
    lines.push("",(fr?"Étape ":"Step ")+(index+1)+" — "+step.query,(fr?"Consulté : ":"Retrieved: ")+step.checkedAt,step.status==="success"?(fr?"Sources : ":"Sources: ")+step.hits.length:(fr?"Indisponible":"Unavailable"));
    if(step.auditId)lines.push((fr?"Trace technique : ":"Audit reference: ")+step.auditId);
    for(const hit of step.hits)lines.push("","[S"+references.get(hit.url)+"] "+hit.title,hit.url,hit.description,...(hit.age?[hit.age]:[]));
  }
  lines.push("",fr?"Sources distinctes : "+coverage.length:"Distinct sources: "+coverage.length,fr?"Sources communes aux recherches : "+coverage.filter(item=>item.steps.length>1).length:"Sources shared between searches: "+coverage.filter(item=>item.steps.length>1).length,fr?"Extraits différents à comparer : "+coverage.filter(item=>item.differentExcerpts).length:"Different excerpts to compare: "+coverage.filter(item=>item.differentExcerpts).length);
  lines.push("",fr?"### Registre des références":"### Reference register");
  for(const item of coverage)lines.push("[S"+item.reference+"] "+item.hit.url+" · "+(fr?"étapes ":"steps ")+item.steps.join(", ")+(item.differentExcerpts?(fr?" · extraits différents à examiner":" · different excerpts to review"):""));
  return lines.join("\n");
}

import { z } from "zod";
export const ASSISTANT_RESEARCH_ENDPOINT = "/api/chat/v2?operation=research";
export const researchInputSchema = z.strictObject({
  scope: z.enum(["personal","enterprise"]),
  messageId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  queries: z.tuple([z.string().trim().min(3).max(260),z.string().trim().min(3).max(260)]).refine(([a,b])=>a.toLocaleLowerCase()!==b.toLocaleLowerCase()),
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
export function researchReportText(report:ResearchReport,locale:string){
  const fr=locale!=="en";
  const lines=[fr?"## Recherche publique — extraits non vérifiés":"## Public research — unverified excerpts",fr?"Ces résultats ne prouvent pas les affirmations du rapport. Pages originales et divergences à vérifier.":"These results do not verify the report's claims. Original pages and differences require review."];
  for(const step of report.steps){
    lines.push("",(fr?"Recherche : ":"Query: ")+step.query,(fr?"Consulté : ":"Retrieved: ")+step.checkedAt,step.status==="success"?(fr?"Sources : ":"Sources: ")+step.hits.length:(fr?"Indisponible":"Unavailable"));
    for(const hit of step.hits)lines.push("",hit.title,hit.url,hit.description,...(hit.age?[hit.age]:[]));
  }
  return lines.join("\n");
}

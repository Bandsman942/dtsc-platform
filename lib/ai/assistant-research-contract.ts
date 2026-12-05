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
export const ASSISTANT_RESEARCH_RUN_ENDPOINT="/api/chat/v2?operation=research-run";
export const researchRunReadSchema=researchInputSchema.pick({scope:true,messageId:true});
const expectedRun=z.strictObject({id:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),revision:z.number().int().positive().max(1000000)});
export const researchRunMutationSchema=z.discriminatedUnion("action",[
  researchInputSchema.extend({action:z.literal("create")}),
  researchRunReadSchema.extend({action:z.literal("step"),expected:expectedRun,index:z.number().int().min(0).max(RESEARCH_MAX_QUERIES-1),publicOnly:z.literal(true)}),
  researchRunReadSchema.extend({action:z.literal("delete"),expected:expectedRun,confirmed:z.literal(true)}),
]);
export type ResearchHit={title:string;url:string;description:string;age:string|null};
export type ResearchStep={query:string;status:"success"|"unavailable";checkedAt:string;auditId:string|null;hits:ResearchHit[]};
export type ResearchRun={id:string;revision:number;queries:string[];results:Array<ResearchStep|null>;leaseUntil:string|null};
export const researchRunStateSchema=z.strictObject({
  queries:researchInputSchema.shape.queries,
  results:z.array(z.strictObject({
    query:z.string().min(3).max(RESEARCH_QUERY_LIMIT),status:z.enum(["success","unavailable"]),checkedAt:z.iso.datetime(),auditId:z.string().max(128).nullable(),
    hits:z.array(z.strictObject({title:z.string().max(220),url:z.string().max(2048).refine(value=>{try{const url=new URL(value);return ["https:","http:"].includes(url.protocol)&&!url.username&&!url.password;}catch{return false;}}),description:z.string().max(600),age:z.string().max(80).nullable()})).max(10),
  }).nullable()).min(RESEARCH_MIN_QUERIES).max(RESEARCH_MAX_QUERIES),
}).refine(state=>state.queries.length===state.results.length&&state.results.every((step,i)=>!step||step.query===state.queries[i]&&(step.status==="success"||step.hits.length===0)));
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

export const researchReviewSchema=z.strictObject({
  sources:z.array(z.strictObject({reference:z.number().int().min(1).max(40),status:z.enum(["reviewed","insufficient"]),note:z.string().trim().min(1).max(500)})).max(40),
  comparisons:z.array(z.strictObject({first:z.number().int().min(1).max(40),second:z.number().int().min(1).max(40),status:z.enum(["potential_conflict","consistent","inconclusive"]),note:z.string().trim().min(1).max(500)})).max(10),
});
export type ResearchReview=z.infer<typeof researchReviewSchema>;
/** Human observations, not model findings or a certification of the cited pages.
 * Reference numbers are derived from the same immutable report. */
export function researchReviewText(report:ResearchReport,review:ResearchReview,locale:string):string|null{
  const parsed=researchReviewSchema.safeParse(review);
  if(!parsed.success)return null;
  const {sources,comparisons}=parsed.data,coverage=researchCoverage(report),refs=new Set(coverage.map(item=>item.reference));
  if(!sources.length&&!comparisons.length)return "";
  if(sources.some(item=>!refs.has(item.reference))||new Set(sources.map(item=>item.reference)).size!==sources.length)return null;
  const reviewed=new Set(sources.filter(item=>item.status==="reviewed").map(item=>item.reference));
  const pairs=new Set<string>();
  for(const item of comparisons){
    if(item.first===item.second||!reviewed.has(item.first)||!reviewed.has(item.second))return null;
    const key=[item.first,item.second].sort((a,b)=>a-b).join(":");if(pairs.has(key))return null;pairs.add(key);
  }
  const fr=locale!=="en",line=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g," ").trim();
  const lines=["",fr?"### Relecture humaine des sources":"### Human source review",fr?"Observations déclarées par l’utilisateur ; DTSC n’a pas vérifié les pages ni certifié ces conclusions.":"User-declared observations; DTSC has not verified the pages or certified these conclusions."];
  for(const item of sources)lines.push("[S"+item.reference+"] "+(item.status==="reviewed"?(fr?"Page déclarée consultée":"Page reported reviewed"):(fr?"Preuve insuffisante":"Insufficient evidence"))+" — "+line(item.note));
  for(const item of comparisons)lines.push("[S"+item.first+"] / [S"+item.second+"] — "+(item.status==="potential_conflict"?(fr?"Contradiction potentielle":"Potential contradiction"):item.status==="consistent"?(fr?"Concordance déclarée":"Reported consistency"):(fr?"Non concluant":"Inconclusive"))+" : "+line(item.note));
  return lines.join("\n");
}

export const ASSISTANT_RESEARCH_SYNTHESIS_ENDPOINT="/api/chat/v2?operation=research-synthesis";
export const researchSynthesisInput=researchRunReadSchema.extend({expected:expectedRun,confirmed:z.literal(true)});
const synthesisLine=(max:number)=>z.string().trim().min(1).max(max).refine(v=>!/[\u0000-\u001f\u007f]/.test(v));
const evidenceQuote=z.strictObject({reference:z.number().int().min(1).max(40),quote:synthesisLine(400).min(12)});
const synthesisSchema=z.strictObject({
  claims:z.array(z.strictObject({statement:synthesisLine(500),evidence:z.array(evidenceQuote).min(1).max(4)})).max(8),
  contradictions:z.array(z.strictObject({explanation:synthesisLine(500),first:evidenceQuote,second:evidenceQuote})).max(5),
  limitations:z.array(synthesisLine(300)).min(1).max(5),
});
export type ResearchSynthesis=z.infer<typeof synthesisSchema>;
/** Server-derived excerpts only, without the user's search queries, URLs, chat or tenant history. */
export function synthesisEvidence(report:ResearchReport){
  const coverage=researchCoverage(report);
  return coverage.map(item=>({reference:item.reference,title:item.hit.title,excerpts:[...new Set(report.steps.flatMap(step=>step.status==="success"?step.hits.filter(hit=>hit.url===item.hit.url).map(hit=>hit.description):[]))].filter(Boolean)})).filter(item=>item.excerpts.length);
}
export function parseResearchSynthesis(report:ResearchReport,raw:string):ResearchSynthesis|null{
  if(raw.length>18000)return null;
  let value:unknown;try{value=JSON.parse(raw);}catch{return null;}
  const parsed=synthesisSchema.safeParse(value);if(!parsed.success)return null;
  const evidence=new Map(synthesisEvidence(report).map(item=>[item.reference,item.excerpts]));
  const valid=(quote:z.infer<typeof evidenceQuote>)=>Boolean(evidence.get(quote.reference)?.some(excerpt=>excerpt.includes(quote.quote)));
  if(parsed.data.claims.some(claim=>claim.evidence.some(quote=>!valid(quote))))return null;
  if(parsed.data.contradictions.some(item=>item.first.reference===item.second.reference||!valid(item.first)||!valid(item.second)))return null;
  return parsed.data;
}
export function researchSynthesisText(report:ResearchReport,synthesis:ResearchSynthesis,locale:string){
  const valid=parseResearchSynthesis(report,JSON.stringify(synthesis));if(!valid)return null;
  const fr=locale!=="en",quote=(v:z.infer<typeof evidenceQuote>)=>"[S"+v.reference+"] « "+v.quote+" »";
  const lines=[fr?"### Synthèse IA provisoire":"### Provisional AI synthesis",fr?"Les citations sont présentes dans les extraits de recherche, pas dans des pages vérifiées. Les interprétations restent à contrôler.":"Quotations match search excerpts, not verified pages. Interpretations require review."];
  for(const claim of valid.claims)lines.push("",claim.statement,...claim.evidence.map(quote));
  lines.push("",fr?"### Contradictions potentielles à vérifier":"### Potential contradictions to review");
  if(!valid.contradictions.length)lines.push(fr?"Aucune contradiction proposée ; cela ne prouve pas la concordance.":"No contradiction proposed; this does not prove agreement.");
  for(const item of valid.contradictions)lines.push("",item.explanation,quote(item.first),quote(item.second));
  lines.push("",fr?"### Limites":"### Limitations",...valid.limitations);
  return lines.join("\n");
}

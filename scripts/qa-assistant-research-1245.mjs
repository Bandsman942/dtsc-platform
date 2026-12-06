import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {researchInputSchema,parseResearchHits,researchReport,researchReportText,researchCoverage} from "../lib/ai/assistant-research-contract.ts";
import {detectPublicAgentSearchIntent} from "../lib/ai/mcp/public-knowledge-chat-intent.ts";
const input={scope:"personal",messageId:"qa-1",queries:["Open source databases","Scalability patterns"],publicOnly:true};
assert.equal(researchInputSchema.safeParse(input).success,true);
assert.equal(researchInputSchema.safeParse({...input,queries:[...input.queries,"Public standards","Open documentation"]}).success,true);
assert.equal(researchInputSchema.safeParse({...input,queries:[...input.queries,"Third","Fourth","Fifth"]}).success,false);
assert.equal(researchInputSchema.safeParse({...input,queries:[...input.queries," open source databases "]}).success,false);
for(const invalid of [{...input,publicOnly:false},{...input,scope:"unknown"},{...input,queries:["same","SAME"]},{...input,queries:["one"]},{...input,queries:["x".repeat(261),"another"]}])assert.equal(researchInputSchema.safeParse(invalid).success,false);
assert.equal(detectPublicAgentSearchIntent("search web my customer invoice"),null);
const hits=parseResearchHits({untrusted:true,content:JSON.stringify({results:[{title:"Test",url:"https://example.com/path#one",description:"Excerpt"},{url:"https://example.com/path#two"},{url:"javascript:alert(1)"},{url:"https://user:pass@example.com"}]})});
assert.equal(hits.length,1);assert.equal(hits[0].url,"https://example.com/path");assert.equal(parseResearchHits({untrusted:false,content:"{}"}),null);
const steps=[{query:"one",checkedAt:"2026-12-05T12:00:00Z",status:"success",auditId:"id",hits},{query:"two",checkedAt:"2026-12-05T12:00:01Z",status:"unavailable",auditId:null,hits:[]}];
assert.equal(researchReport(steps).status,"partial");assert.match(researchReportText(researchReport(steps),"en"),/unverified excerpts/);
const service=readFileSync("lib/ai/assistant-research-service.ts","utf8");
for(const token of ["isSameOriginRequest(req)","await rateLimit","requireActiveOrganizationMembership","findAuthorizedArtifactSource","detectPublicAgentSearchIntent","executeAiTool","MCP_BRAVE_SEARCH_WEB","dataClassifications:[\"PUBLIC\"]","settings.chatbotEnabled"])assert.ok(service.includes(token),token);
assert.doesNotMatch(service,/source\.content|fetch\(/);
console.log("QA1245 public research contract and gateway wiring PASS (not live Brave proof)");

assert.equal(researchInputSchema.safeParse({...input,scope:"enterprise"}).success,true);
assert.match(service,/getEnterpriseAiAccess\(session,organizationId,"chat"\)/);
assert.match(service,/!access\?\.canChat\|\|!access\.canUseReadTools/);
assert.match(service,/session:scope==="enterprise"\?session:/);

const comparison=researchCoverage(researchReport([steps[0],{...steps[1],status:"success",hits:[{...hits[0],description:"Different excerpt"}]}]));
assert.equal(comparison.length,1);assert.deepEqual(comparison[0].steps,[1,2]);assert.equal(comparison[0].differentExcerpts,true);
assert.match(researchReportText(researchReport(steps),"en"),/Distinct sources: 1/);

assert.equal(comparison[0].reference,1);
const registryReport=researchReportText(researchReport([steps[0],{...steps[1],status:"success",hits:[{...hits[0],description:"Different excerpt"},{...hits[0],url:"https://example.org/"}]}]),"en");
assert.match(registryReport,/\[S1\] https:\/\/example\.com\/path · steps 1, 2/);
assert.match(registryReport,/\[S2\] https:\/\/example\.org\//);
assert.match(registryReport,/Audit reference: id/);
assert.match(service,/assistant-public-research-query:/);

const {researchRunMutationSchema,researchRunStateSchema}=await import("../lib/ai/assistant-research-contract.ts");
assert.equal(researchRunMutationSchema.safeParse({...input,action:"create"}).success,true);
const stepInput={scope:"personal",messageId:"qa-1",action:"step",expected:{id:"run-1",revision:1},index:0,publicOnly:true};
assert.equal(researchRunMutationSchema.safeParse(stepInput).success,true);
for(const invalid of [{...stepInput,index:4},{...stepInput,publicOnly:false},{...stepInput,query:"injected"},{...stepInput,organizationId:"foreign"}])assert.equal(researchRunMutationSchema.safeParse(invalid).success,false);
assert.equal(researchRunStateSchema.safeParse({queries:input.queries,results:[null,null]}).success,true);
assert.equal(researchRunStateSchema.safeParse({queries:input.queries,results:[{...steps[0],query:"wrong"},null]}).success,false);
for(const token of ["leaseUntil","revision:{increment:1}","TransactionIsolationLevel.Serializable","findAuthorizedArtifactSource","assistantResearchRun.deleteMany"])assert.ok(service.includes(token),token);

const {researchReviewText}=await import("../lib/ai/assistant-research-contract.ts");
const reviewReport=researchReport([steps[0],{...steps[1],status:"success",hits:[{...hits[0],url:"https://example.org/"}]}]);
const review={sources:[{reference:1,status:"reviewed",note:"Read source one"},{reference:2,status:"reviewed",note:"Read source two"}],comparisons:[{first:1,second:2,status:"potential_conflict",note:"Dates differ"}]};
assert.match(researchReviewText(reviewReport,review,"en"),/User-declared observations/);
assert.match(researchReviewText(reviewReport,review,"en"),/\[S1\] \/ \[S2\] — Potential contradiction : Dates differ/);
assert.equal(researchReviewText(reviewReport,{...review,comparisons:[{...review.comparisons[0],second:1}]},"en"),null);
assert.equal(researchReviewText(reviewReport,{...review,sources:[review.sources[0]]},"en"),null);
assert.equal(researchReviewText(reviewReport,{...review,comparisons:[...review.comparisons,{...review.comparisons[0],first:2,second:1}]},"en"),null);
assert.equal(researchReviewText(reviewReport,{sources:[],comparisons:[]},"en"),"");

const {researchSynthesisInput,synthesisEvidence,parseResearchSynthesis,researchSynthesisText}=await import("../lib/ai/assistant-research-contract.ts");
const synthReport=researchReport([{...steps[0],hits:[{...hits[0],description:"Exact first excerpt from the index."}]},{...steps[1],status:"success",hits:[{...hits[0],url:"https://example.org/",description:"Exact second excerpt from the index."}]}]);
const synth={claims:[{statement:"Provisional finding",evidence:[{reference:1,quote:"Exact first excerpt"}]}],contradictions:[{explanation:"Potential discrepancy",first:{reference:1,quote:"Exact first excerpt"},second:{reference:2,quote:"Exact second excerpt"}}],limitations:["Search snippets only"]};
assert.deepEqual(parseResearchSynthesis(synthReport,JSON.stringify(synth)),synth);
assert.equal(parseResearchSynthesis(synthReport,JSON.stringify({...synth,claims:[{statement:"Forged",evidence:[{reference:1,quote:"Fabricated quotation"}]}]})),null);
assert.equal(parseResearchSynthesis(synthReport,JSON.stringify({...synth,contradictions:[{...synth.contradictions[0],second:{reference:1,quote:"Exact first excerpt"}}]})),null);
assert.equal(parseResearchSynthesis(synthReport,JSON.stringify({...synth,claims:[{statement:"Forged",evidence:[{reference:40,quote:"Exact first excerpt"}]}]})),null);
assert.match(researchSynthesisText(synthReport,synth,"en"),/Provisional AI synthesis/);
assert.doesNotMatch(JSON.stringify(synthesisEvidence(synthReport)),/example\.(com|org)|checkedAt|auditId|query/);
const synthInput={scope:"personal",messageId:"qa-1",expected:{id:"run-1",revision:1},confirmed:true};
assert.equal(researchSynthesisInput.safeParse(synthInput).success,true);
assert.equal(researchSynthesisInput.safeParse({...synthInput,excerpts:[]}).success,false);
assert.equal(researchSynthesisInput.safeParse({...synthInput,confirmed:false}).success,false);

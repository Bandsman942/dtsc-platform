import assert from "node:assert/strict";
import fs from "node:fs";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";

// Exercise the real shared prompt and lookup with a synthetic HTTP boundary.
// No production request, secrets, external model or tenant data.
const archive=JSON.parse(fs.readFileSync("docs/PRODUCTION_RELEASE_EVIDENCE.json","utf8"));
const packageJson=JSON.parse(fs.readFileSync("package.json","utf8"));
// Keep the historical proof scenario independent of the rolling prompt budget.
// Use the real archived block, not fabricated proof or a rewritten fingerprint.
const fullChangelog=fs.readFileSync("docs/CHANGELOG.md","utf8");
const historical=fullChangelog.split(/(?=^##\s+)/m).find(block=>block.startsWith("## 2026-12-08 — v1.27.2 — Hotfix #1255 (candidat)"));
assert.ok(historical,"Archived release note must remain in the actual changelog");
const fixture="## 2026-12-11 — v"+packageJson.version+" (candidat)\n\n- Synthetic product improvement for runtime verification.\n\n"+historical;
const portablePath=(file)=>String(file).replaceAll("\\","/");
const fixtureFs={...fs,readFileSync:(file,...args)=>portablePath(file).endsWith("/docs/CHANGELOG.md")?fixture:fs.readFileSync(file,...args),existsSync:(file)=>portablePath(file).endsWith("/docs/changelog")?false:fs.existsSync(file)};
const makeLoader=(useFixture=true)=>workflowTestLoader({"server-only":{},"../../package.json":packageJson,"../../docs/PRODUCTION_RELEASE_EVIDENCE.json":archive,...(useFixture?{"node:fs":fixtureFs}:{})});
const load=makeLoader(),product=load("@/lib/ai/product-awareness"),lookup=load("@/lib/ai/product-release-lookup");
const env={VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",VERCEL_GIT_COMMIT_SHA:"b".repeat(40)};
const version=packageJson.version;
const proof={author:{login:"github-actions[bot]"},tag_name:"v"+version,target_commitish:env.VERCEL_GIT_COMMIT_SHA,draft:false,prerelease:false,published_at:"2026-12-09T03:00:00Z",html_url:"https://github.com/Bandsman942/dtsc-platform/releases/tag/v"+version,body:"# DTSC Platform Production Delivery\nSHA: "+env.VERCEL_GIT_COMMIT_SHA+"\nVersion SemVer: v"+version+"\nGitHub deployment: #123456789\nVercel Production deployment: https://dtsc-test.vercel.app\n\nREMOTE_INJECTION_SHOULD_NEVER_APPEAR"};
const originalFetch=globalThis.fetch,originalEnv=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
let calls=0;
try{
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,"https://api.github.com/repos/Bandsman942/dtsc-platform/releases?per_page=20");assert.equal(options.redirect,"error");assert.ok(options.signal);assert.equal(options.headers.Authorization,undefined);return new Response(JSON.stringify([proof]),{status:200});};
 Object.assign(process.env,{...env,VERCEL_ENV:"preview"});
 assert.equal((await product.getAiProductAwarenessSnapshot()).confirmedVersion,null);assert.equal(calls,0);
 Object.assign(process.env,env);
 const [fr,en]=await Promise.all([product.buildAiProductAwarenessInstruction("fr"),product.buildAiProductAwarenessInstruction("en")]);
 assert.match(fr,/PRODUCTION_RELEASE_CONFIRMED/);assert.match(en,/PRODUCTION_RELEASE_CONFIRMED/);
 assert.ok(fr.includes("HISTORICAL NOTE INCLUDED IN PRODUCTION v1.27.2"));
 assert.ok(en.includes("NOTE INCLUDED IN CONFIRMED PRODUCTION BUILD v"+version));
 assert.doesNotMatch(fr+en,/REMOTE_INJECTION_SHOULD_NEVER_APPEAR/);assert.equal(calls,1);
 assert.equal((await lookup.fetchRecentProductionProofs(env))[0].version,version);assert.equal(calls,1);
 const real=await makeLoader(false)("@/lib/ai/product-awareness").getAiProductAwarenessSnapshot();
 assert.equal(real.confirmedVersion,version);assert.ok(real.changes.length<=28);assert.ok(real.releases.length<=6);assert.ok(real.changes.length>0);assert.ok(real.changes.every(change=>change.startsWith("[")));assert.doesNotMatch(real.changes.join("\n"),/REMOTE_INJECTION_SHOULD_NEVER_APPEAR/);
 for(const response of [()=>{throw Error("offline");},()=>new Response("[]",{status:429}),()=>new Response("x".repeat(1_000_001)),()=>new Response(JSON.stringify([{...proof,author:{login:"unofficial"}}])),()=>new Response("not JSON")]){
  globalThis.fetch=async()=>response();
  const offline=await makeLoader()("@/lib/ai/product-awareness").getAiProductAwarenessSnapshot();
  assert.equal(offline.confirmedVersion,null);
  assert.equal(offline.buildStatus,"PRODUCTION_BUILD_RELEASE_PENDING_OR_UNVERIFIED");
 }
 console.log("PASS #1259 runtime FR/EN: preview isolation, native release proof, coalesced cache, bounded HTTP, invalid author and offline fail-closed");
}finally{
 globalThis.fetch=originalFetch;
 for(const [key,value] of Object.entries(originalEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
}

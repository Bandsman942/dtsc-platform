import { createHash } from "node:crypto";

export type ProductionReleaseProof = {version:string;sha:string;publishedAt:string;releaseUrl:string;githubDeployment:number};
export type HistoricalReleaseNote = {heading:string;fingerprint:string;version:string;sha:string};
export type ReleaseEnvironment = {VERCEL_ENV?:string;VERCEL_GIT_COMMIT_REF?:string;VERCEL_GIT_COMMIT_SHA?:string};
export type BuildReleaseStatus = "NON_PRODUCTION_OR_UNVERIFIED_BUILD" | "PRODUCTION_BUILD_RELEASE_PENDING_OR_UNVERIFIED" | "PRODUCTION_RELEASE_CONFIRMED";
export const stableVersion=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const fullSha=/^[0-9a-f]{40}$/;
const releaseBase="https://github.com/Bandsman942/dtsc-platform/releases/tag/v";
const stampPrefix="> Statut historique — note incluse dans la release Production v";

export function validProductionBuild(env:ReleaseEnvironment){
  return env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&fullSha.test(env.VERCEL_GIT_COMMIT_SHA??"");
}
export function validReleaseProof(value:unknown):value is ProductionReleaseProof{
  if(!value||typeof value!=="object")return false;
  const r=value as Partial<ProductionReleaseProof>;
  return typeof r.version==="string"&&stableVersion.test(r.version)&&typeof r.sha==="string"&&fullSha.test(r.sha)&&typeof r.publishedAt==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(r.publishedAt)&&Number.isFinite(Date.parse(r.publishedAt))&&r.releaseUrl===releaseBase+r.version&&typeof r.githubDeployment==="number"&&Number.isSafeInteger(r.githubDeployment)&&r.githubDeployment>0;
}
export function parseOfficialRelease(value:unknown):ProductionReleaseProof|null{
  if(!value||typeof value!=="object")return null;
  const r=value as Record<string,unknown>;
  // Native Production releases are published by the repository workflow, never by a candidate author.
  const author=r.author;
  if(!author||typeof author!=="object"||!("login" in author)||author.login!=="github-actions[bot]")return null;
  if(r.draft!==false||r.prerelease!==false||typeof r.tag_name!=="string"||!r.tag_name.startsWith("v")||typeof r.body!=="string")return null;
  const version=r.tag_name.slice(1),sha=r.target_commitish;
  if(!stableVersion.test(version)||typeof sha!=="string"||!fullSha.test(sha))return null;
  const lines=r.body.split(/\r?\n/);
  if(lines[0]!=="# DTSC Platform Production Delivery"||lines.filter(x=>x==="SHA: "+sha).length!==1||lines.filter(x=>x==="Version SemVer: v"+version).length!==1)return null;
  const deployments=lines.filter(x=>/^GitHub deployment: #\d+$/.test(x));
  if(deployments.length!==1||!lines.some(x=>/^Vercel Production deployment: https:\/\/[a-z0-9.-]+\.vercel\.app\/?$/i.test(x)))return null;
  const proof={version,sha,publishedAt:r.published_at,releaseUrl:r.html_url,githubDeployment:Number(deployments[0].split("#")[1])};
  return validReleaseProof(proof)?proof:null;
}
export function resolveBuildRelease(version:string,env:ReleaseEnvironment,proofs:readonly ProductionReleaseProof[]){
  const published=proofs.filter(validReleaseProof).filter(x=>x.version===version);
  const conflict=new Set(published.map(x=>x.sha)).size>1;
  const exact=!conflict&&published.find(x=>x.sha===env.VERCEL_GIT_COMMIT_SHA);
  const status:BuildReleaseStatus=!validProductionBuild(env)?"NON_PRODUCTION_OR_UNVERIFIED_BUILD":exact?"PRODUCTION_RELEASE_CONFIRMED":"PRODUCTION_BUILD_RELEASE_PENDING_OR_UNVERIFIED";
  return {status,proof:status==="PRODUCTION_RELEASE_CONFIRMED"&&exact?exact:null};
}
export function fingerprintReleaseNote(heading:string,lines:readonly string[]){
  return createHash("sha256").update(heading+"\n"+lines.filter(x=>!x.startsWith(stampPrefix)).join("\n").trimEnd()).digest("hex");
}
export function historicalNoteProof(heading:string,lines:readonly string[],notes:readonly HistoricalReleaseNote[],proofs:readonly ProductionReleaseProof[]){
  const fingerprint=fingerprintReleaseNote(heading,lines);
  const note=notes.find(x=>x.fingerprint===fingerprint&&x.heading===heading);
  if(!note)return null;
  const exact=proofs.filter(validReleaseProof).filter(x=>x.version===note.version);
  return new Set(exact.map(x=>x.sha)).size===1?exact.find(x=>x.sha===note.sha)??null:null;
}
export function explicitNoteVersion(heading:string){
  const matches=[...heading.matchAll(/(?:^|\s|\()v(\d+\.\d+\.\d+)(?![\d.])/g)].map(m=>m[1]).filter(v=>stableVersion.test(v));
  return new Set(matches).size===1?matches[0]:null;
}
export function candidateHeading(heading:string){
  return /\bcandidat(?:e|s|es)?\b|\bDRAFT\b|non livr[ée]|non fusionn[ée]|OWNER_E2E requis/i.test(heading);
}
export function noteEvidenceLabel(input:{candidate:boolean;historical:ProductionReleaseProof|null;explicitVersion:string|null;runtimeVersion:string;buildStatus:BuildReleaseStatus;published:readonly ProductionReleaseProof[]}){
  if(input.historical)return "[HISTORICAL NOTE INCLUDED IN PRODUCTION v"+input.historical.version+" — FEATURE ACCESS UNVERIFIED]";
  if(input.candidate&&input.explicitVersion===input.runtimeVersion&&input.buildStatus==="PRODUCTION_RELEASE_CONFIRMED")return "[NOTE INCLUDED IN CONFIRMED PRODUCTION BUILD v"+input.runtimeVersion+" — FEATURE ACCESS UNVERIFIED]";
  const matching=input.published.filter(validReleaseProof).filter(p=>p.version===input.explicitVersion);
  if(input.candidate&&matching.length&&new Set(matching.map(p=>p.sha)).size===1)return "[VERSION v"+input.explicitVersion+" PUBLISHED — THIS NOTE NOT RECONCILED; FEATURE ACCESS UNVERIFIED]";
  return input.candidate?"[RELEASE CANDIDATE — NOT VERIFIED IN PRODUCTION]":"[VERSIONED NOTE — FEATURE ACCESS UNVERIFIED]";
}

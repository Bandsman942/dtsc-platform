import "server-only";
import { parseOfficialRelease, validProductionBuild, type ProductionReleaseProof, type ReleaseEnvironment } from "@/lib/ai/product-release-truth";

const endpoint="https://api.github.com/repos/Bandsman942/dtsc-platform/releases?per_page=20";
let cache:{expiresAt:number;proofs:ProductionReleaseProof[]}|null=null;
let pending:Promise<ProductionReleaseProof[]>|null=null;

async function readBoundedJson(response:Response){
  if(!response.body)throw Error("release response missing");
  const reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>1_000_000){await reader.cancel();throw Error("release response too large");}chunks.push(next.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;
}
export async function fetchRecentProductionProofs(env:ReleaseEnvironment):Promise<ProductionReleaseProof[]>{
  if(!validProductionBuild(env))return [];
  if(cache&&cache.expiresAt>Date.now())return cache.proofs;
  if(pending)return pending;
  pending=(async()=>{
    try{
      const response=await fetch(endpoint,{cache:"no-store",redirect:"error",headers:{Accept:"application/vnd.github+json"},signal:AbortSignal.timeout(1500)});
      if(!response.ok)throw Error("release lookup unavailable");
      const value=await readBoundedJson(response);
      if(!Array.isArray(value)||value.length>20)throw Error("invalid release list");
      const proofs=value.map(parseOfficialRelease).filter((x):x is ProductionReleaseProof=>x!==null);
      cache={proofs,expiresAt:Date.now()+300_000};
      return proofs;
    }catch{cache={proofs:[],expiresAt:Date.now()+30_000};return [];}
    finally{pending=null;}
  })();
  return pending;
}

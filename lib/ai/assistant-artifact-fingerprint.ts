import { createHash } from "node:crypto";
export function artifactFingerprint(title:string|null,content:string){return createHash("sha256").update(JSON.stringify([title,content])).digest("hex");}

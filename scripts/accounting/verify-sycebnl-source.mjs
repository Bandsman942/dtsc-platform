import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const [source,expected]=process.argv.slice(2);
if(!source){console.error("Usage: node scripts/accounting/verify-sycebnl-source.mjs <official-pdf> [expected-sha256]");process.exit(2);}
const bytes=fs.readFileSync(source);
if(bytes.subarray(0,5).toString()!=="%PDF-"||!bytes.subarray(-2048).includes(Buffer.from("%%EOF")))throw Error("Not a complete PDF file (header/end marker)");
const sha256=crypto.createHash("sha256").update(bytes).digest("hex");
if(expected&&sha256!==expected.toLowerCase())throw Error("SHA-256 mismatch");
// Fingerprint only. Do not copy the PDF, mutate a manifest or claim authenticity.
console.log(JSON.stringify({fileName:path.basename(source),sha256,sizeBytes:bytes.length,verifiedAt:new Date().toISOString().slice(0,10)},null,2));

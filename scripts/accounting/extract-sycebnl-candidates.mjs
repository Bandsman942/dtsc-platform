import fs from "node:fs";
import {buildCandidateReport} from "./sycebnl-extraction-lib.mjs";
const [source,sha,first,last,out]=process.argv.slice(2);
if(!source||!sha||!first||!last||!out){console.error("Usage: node scripts/accounting/extract-sycebnl-candidates.mjs <authorized-full.pdf> <sha256> <first-pdf-page> <last-pdf-page> <output.json>");process.exit(2);}
const report=buildCandidateReport({source,expectedSha256:sha,firstPage:Number(first),lastPage:Number(last)});
fs.writeFileSync(out,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:report.status,pages:report.pages,candidates:report.rows.length,duplicates:report.duplicates.length,unresolved:report.unresolved.length,classes:report.classes}));

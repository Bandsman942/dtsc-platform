import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import {workflowTestLoader} from "../lib/workflow-test-loader.mjs";
const load=workflowTestLoader({});
const {prepareSycebnlTemplateReview,buildReviewedSycebnlDraft}=load("@/lib/enterprise/accounting/sycebnl-template-review");
const args=process.argv.slice(2),arg=name=>args[args.indexOf(name)+1],out=arg("--out");
if(!out||!args.includes("--out")||!["--prepare","--build"].includes(args[0]))throw Error("Usage: node scripts/accounting/build-sycebnl-dataset.mjs --prepare --out <review.json> OR --build --input <completed-review.json> --source <source.pdf> --out <draft.json>");
const output=path.resolve(out);
const directory=path.resolve("lib/enterprise/accounting/templates");
if(output===directory||output.startsWith(directory+path.sep))throw Error("Write outside runtime template directory; generated drafts require separate reviewed integration.");
if(args[0]==="--prepare"){
 fs.writeFileSync(output,JSON.stringify(prepareSycebnlTemplateReview(),null,2)+"\n",{flag:"wx"});
 console.log("Review input generated; no accounts approved.");
}else{
 if(!args.includes("--input")||!args.includes("--source"))throw Error("Completed review and source PDF required");
 const manifest=JSON.parse(fs.readFileSync("lib/enterprise/accounting/templates/sycebnl/source-manifest.json","utf8"));
 const source=fs.readFileSync(arg("--source")),sha=crypto.createHash("sha256").update(source).digest("hex");
 if(source.subarray(0,5).toString()!=="%PDF-"||!source.subarray(-2048).includes(Buffer.from("%%EOF"))||sha!==manifest.sourceFile?.sha256||source.length!==manifest.sourceFile?.sizeBytes)throw Error("Exact reference PDF bytes required");
 const raw=JSON.parse(fs.readFileSync(arg("--input"),"utf8"));
 const result=buildReviewedSycebnlDraft(raw);
 const bytes=Buffer.from(JSON.stringify(result.template,null,2)+"\n");
 fs.writeFileSync(output,bytes,{flag:"wx"});
 console.log(JSON.stringify({...result.review,sha256:crypto.createHash("sha256").update(bytes).digest("hex"),sizeBytes:bytes.length,status:"DRAFT",output},null,2));
}

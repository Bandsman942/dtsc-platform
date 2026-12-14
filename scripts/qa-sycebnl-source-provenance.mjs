import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const directory="lib/enterprise/accounting/templates/sycebnl";
const manifest=JSON.parse(fs.readFileSync(path.join(directory,"source-manifest.json"),"utf8"));
const registry=fs.readFileSync("lib/enterprise/accounting/chart-template-registry.ts","utf8");
assert.equal(manifest.frameworkCode,"OHADA_SYCEBNL");
assert.ok(["SOURCE_FILE_REQUIRED","SOURCE_FILE_VERIFIED","DATASET_VERIFIED"].includes(manifest.verificationStatus));
assert.ok(["REVIEW_REQUIRED","AUTHORIZED_FOR_DTSC_IMPLEMENTATION"].includes(manifest.legalUseStatus));
assert.ok(["PENDING","APPROVED"].includes(manifest.reviewStatus));
assert.ok(manifest.officialSources.some(x=>x.kind==="ACT"&&new URL(x.url).hostname==="www.ohada.org"));
assert.ok(registry.includes("sycebnlPublicationBlockers(sycebnlSourceManifest,reference)"));
function evidence(value){
 assert.match(value?.sha256??"",/^[a-f0-9]{64}$/);
 assert.ok(Number.isSafeInteger(value.sizeBytes)&&value.sizeBytes>0);
 assert.match(value.verifiedAt,/^\d{4}-\d{2}-\d{2}$/);
}
if(manifest.verificationStatus!=="SOURCE_FILE_REQUIRED")evidence(manifest.sourceFile);
if(manifest.referenceIndex){
 const index=JSON.parse(fs.readFileSync(manifest.referenceIndex.path,"utf8"));
 assert.equal(index.frameworkCode,"OHADA_SYCEBNL");
 assert.equal(index.status,"TRANSCRIPTION_CANDIDATE");
 assert.equal(index.postable,false);assert.equal(index.publicationAllowed,false);
 assert.equal(index.sourceSha256,manifest.sourceFile.sha256);
 assert.equal(index.rows.length,manifest.referenceIndex.codeCount);
 assert.equal(index.rows.filter(row=>row.labelFr!==null).length,manifest.referenceIndex.labelCount);
 assert.equal(new Set(index.rows.map(row=>row.code)).size,index.rows.length);
 assert.deepEqual([...new Set(index.rows.map(row=>row.pdfPage))].sort((a,b)=>a-b),Array.from({length:29},(_,i)=>77+i));
 for(const row of index.rows){assert.match(row.code,/^[1-9][0-9]{1,4}$/);assert.ok(row.labelFr===null||row.labelFr.trim().length>0);}
 assert.deepEqual([...new Set(index.rows.map(row=>row.code[0]))].sort(),["1","2","3","4","5","6","7","8","9"]);
 assert.equal(index.transcriptionRevision,manifest.referenceIndex.transcriptionRevision);
 const coverage=Array.from({length:9},(_,i)=>String(i+1)).map(classCode=>{const rows=index.rows.filter(row=>row.code.startsWith(classCode));return {classCode,total:rows.length,labeled:rows.filter(row=>row.labelFr!==null).length};});
 assert.deepEqual(coverage,manifest.referenceIndex.coverageByClass);
 assert.equal(index.rows.some(row=>row.code==="5021"||row.code==="5031"),false);
 assert.equal(index.rows.find(row=>row.code==="5023").labelFr,"Actions non cotées");
 assert.equal(index.rows.find(row=>row.code==="5033").labelFr,"Obligations non cotées");
 assert.ok(index.sourceAnomalies.some(row=>row.pdfPage===104&&row.detailPage===295&&row.codes.includes("8415")&&row.headingCode==="842"));
 assert.ok(index.sourceAnomalies.some(row=>row.pdfPage===103&&row.detailPage===292&&row.codes.includes("8311")&&row.headingCode==="832"));
}
if(manifest.legalUseEvidence){
 const legal=manifest.legalUseEvidence;
 assert.equal(legal.status,"STATUTORY_BASIS_DOCUMENTED");
 assert.equal(legal.jurisdiction,"CD");
 assert.equal(legal.assetScope,"OFFICIAL_UNIFORM_ACT_AND_NORMATIVE_ANNEX");
 assert.equal(legal.sourceSha256,manifest.sourceFile.sha256);
 assert.ok(legal.authorityReferences.some(entry=>entry.provision==="Article 7"&&new URL(entry.url).hostname==="www.wipo.int"));
 assert.ok(legal.authorityReferences.some(entry=>entry.provision==="Article 10"&&new URL(entry.url).hostname==="www.ohada.org"));
}
if(manifest.referenceIndex?.comparisonFinding?.status==="RECONCILIATION_REQUIRED"){
 const finding=manifest.referenceIndex.comparisonFinding;
 const index=JSON.parse(fs.readFileSync(manifest.referenceIndex.path,"utf8"));
 const rows=new Map(index.rows.map(row=>[row.code,row]));
 assert.equal(finding.workingTotal,rows.size);
 assert.ok(finding.comparedClasses.length>0);
 for(const comparison of finding.comparedClasses){
  for(const row of comparison.workingOnly)assert.equal(rows.get(row.code)?.pdfPage,row.pdfPage);
  for(const code of comparison.otherSourceOnly)assert.equal(rows.has(code),false);
 }
 assert.equal(manifest.publicationAllowed,false);
}
if(manifest.referenceIndex?.comparisonFinding?.status==="RECONCILED_AGAINST_OFFICIAL_GAZETTE"){
 const finding=manifest.referenceIndex.comparisonFinding;
 const index=JSON.parse(fs.readFileSync(manifest.referenceIndex.path,"utf8"));
 const rows=new Map(index.rows.map(row=>[row.code,row]));
 assert.equal(finding.evidence.sourceSha256,index.sourceSha256);
 assert.deepEqual(finding.evidence.cataloguePages,index.sourcePages);
 assert.deepEqual(finding.evidence.detailedPages,[203,292,295]);
 for(const correction of finding.evidence.canonicalChanges)assert.equal(rows.get(correction.code)?.pdfPage,correction.cataloguePage);
 for(const code of finding.evidence.confirmedCodesAbsentFromComparison)assert.ok(rows.has(code));
 for(const comparison of finding.comparedClasses){
  for(const code of comparison.otherSourceOnly)assert.ok(rows.has(code));
  for(const row of comparison.workingOnly){
   assert.ok(finding.evidence.confirmedCodesAbsentFromComparison.includes(row.code)||finding.evidence.canonicalChanges.some(change=>change.previousCode===row.code));
  }
 }
}
if(manifest.verificationStatus==="DATASET_VERIFIED"){
 evidence(manifest.dataset);
 assert.equal(manifest.dataset.sourceSha256,manifest.sourceFile.sha256);
 assert.match(manifest.dataset.path,/^lib\/enterprise\/accounting\/templates\/sycebnl\/[A-Za-z0-9._-]+\.json$/);
 assert.ok(fs.statSync(manifest.dataset.path).isFile());
 assert.equal(path.dirname(fs.realpathSync(manifest.dataset.path)),fs.realpathSync(directory));
 const bytes=fs.readFileSync(manifest.dataset.path);
 assert.equal(bytes.length,manifest.dataset.sizeBytes);
 assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),manifest.dataset.sha256);
 const dataset=JSON.parse(bytes);
 assert.equal(dataset.frameworkCode,"OHADA_SYCEBNL");
 assert.equal(dataset.code+"@"+dataset.version,manifest.dataset.reference);
 assert.ok(Array.isArray(dataset.accounts)&&dataset.accounts.length>0);
}
for(const filename of fs.readdirSync(directory)){
 if(!filename.endsWith(".json")||filename==="source-manifest.json")continue;
 const file=path.join(directory,filename);
 const candidate=JSON.parse(fs.readFileSync(file,"utf8"));
 if(candidate.status!=="PUBLISHED")continue;
 assert.equal(manifest.verificationStatus,"DATASET_VERIFIED");
 assert.equal(manifest.legalUseStatus,"AUTHORIZED_FOR_DTSC_IMPLEMENTATION");
 assert.equal(manifest.reviewStatus,"APPROVED");
 assert.equal(manifest.publicationAllowed,true);
 assert.equal(path.resolve(file),path.resolve(manifest.dataset.path));
 assert.equal(candidate.frameworkCode,"OHADA_SYCEBNL");
 assert.ok(["OFFICIAL","LICENSED"].includes(candidate.source?.kind));
 if(manifest.approvedScope?.use==="DOCUMENTED_JOURNAL_CASES"){
  const scope=manifest.approvedScope;
  assert.deepEqual(candidate.countryScope,[scope.jurisdiction]);
  assert.equal(scope.jurisdiction,manifest.legalUseEvidence.jurisdiction);
  assert.equal(candidate.accounts.length,scope.accountCount);
  assert.equal(scope.cases.length,6);
  for(const key of scope.cases)assert.ok(candidate.semanticMappings.some(mapping=>mapping.mappingKey===key));
  assert.equal(scope.statutoryStatements,false);
  assert.deepEqual(candidate.financialStatementMappings,[]);
  assert.ok(fs.statSync(scope.proof).isFile());
  const referenceRows = JSON.parse(fs.readFileSync(manifest.referenceIndex.path, "utf8")).rows;
  const labels = new Map(referenceRows.map(row => [row.code, row.labelFr]));
  assert.ok(candidate.accounts.every(account => account.nameFr === labels.get(account.code)));
 } else {
  assert.ok(candidate.semanticMappings?.length>0&&candidate.financialStatementMappings?.length>0);
 }
}
if(manifest.publicationAllowed) {
 assert.equal(manifest.verificationStatus,"DATASET_VERIFIED");
 assert.equal(manifest.legalUseStatus,"AUTHORIZED_FOR_DTSC_IMPLEMENTATION");
 assert.equal(manifest.reviewStatus,"APPROVED");
}
console.log("QA SYCEBNL source provenance: OK — no unverified publication, dataset byte fingerprint required");

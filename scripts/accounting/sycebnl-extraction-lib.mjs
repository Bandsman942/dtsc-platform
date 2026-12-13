import fs from "node:fs";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
/** Offline candidate extraction. Does not classify accounts or publish a template.
 * Supply the complete authorized PDF and the actual PDF page range, not printed page numbers.
 * Every page/row must be reconciled manually against the source. */
export function extractCandidates(text,firstPage){
 const pages=text.split("\f");if(pages.at(-1)?.trim()==="")pages.pop();
 const rows=[],unresolved=[];
 for(const [index,page] of pages.entries()){
  const pdfPage=firstPage+index;
  for(const [lineIndex,line] of page.split(/\r?\n/).entries()){
   const match=line.match(/^\s*([1-9]\d{1,5})\s{1,}([^\d\s].*?)\s*$/);
   if(match){rows.push({code:match[1],candidateLabel:match[2],pdfPage,line:lineIndex+1,review:"PENDING"});}
   else if(line.trim())unresolved.push({pdfPage,line:lineIndex+1,text:line.trim()});
  }
 }
 const counts=new Map();for(const row of rows)counts.set(row.code,(counts.get(row.code)||0)+1);
 return {pages:pages.length,rows,unresolved,duplicates:[...counts].filter(([,n])=>n>1).map(([code,count])=>({code,count})),classes:[...new Set(rows.map(row=>row.code[0]))].sort()};
}
export function buildCandidateReport({source,firstPage,lastPage,expectedSha256}){
 const bytes=fs.readFileSync(source);
 if(bytes.subarray(0,5).toString()!=="%PDF-"||!bytes.subarray(-2048).includes(Buffer.from("%%EOF")))throw Error("Complete PDF required");
 const sha256=crypto.createHash("sha256").update(bytes).digest("hex");
 if(!/^[a-f0-9]{64}$/.test(expectedSha256)||sha256!==expectedSha256)throw Error("Source fingerprint mismatch");
 if(!Number.isInteger(firstPage)||!Number.isInteger(lastPage)||firstPage<1||lastPage<firstPage||lastPage-firstPage>80)throw Error("Invalid page range");
 const text=execFileSync("pdftotext",["-layout","-f",String(firstPage),"-l",String(lastPage),source,"-"],{encoding:"utf8",maxBuffer:16*1024*1024});
 const extracted=extractCandidates(text,firstPage);
 if(extracted.pages!==lastPage-firstPage+1||!extracted.rows.length)throw Error("Incomplete extraction; check pages and text layer");
 return {frameworkCode:"OHADA_SYCEBNL",status:"EXTRACTION_CANDIDATE_NOT_REVIEWED",publicationAllowed:false,source:{sha256,sizeBytes:bytes.length},firstPage,lastPage,...extracted};
}

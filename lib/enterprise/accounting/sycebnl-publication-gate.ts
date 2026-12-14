/** Fail closed on incomplete provenance. Metadata validation is not a
 * substitute for hashing actual bytes or an independent accounting review. */
type Evidence={sha256?:unknown;sizeBytes?:unknown;reference?:unknown;verifiedAt?:unknown;path?:unknown;sourceSha256?:unknown};
type Manifest={frameworkCode?:unknown;verificationStatus?:unknown;legalUseStatus?:unknown;reviewStatus?:unknown;publicationAllowed?:unknown;sourceFile?:Evidence|null;dataset?:Evidence|null};
function verified(value:Evidence|null|undefined){
 return !!value&&typeof value.sha256==="string"&&/^[a-f0-9]{64}$/.test(value.sha256)&&typeof value.sizeBytes==="number"&&Number.isSafeInteger(value.sizeBytes)&&value.sizeBytes>0&&typeof value.verifiedAt==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value.verifiedAt);
}
export function sycebnlPublicationBlockers(manifest:Manifest,reference:string){
 const blockers:string[]=[];
 if(manifest.frameworkCode!=="OHADA_SYCEBNL")blockers.push("SYCEBNL_FRAMEWORK_INVALID");
 if(!verified(manifest.sourceFile))blockers.push("SYCEBNL_SOURCE_BYTES_REQUIRED");
 if(!verified(manifest.dataset)||manifest.dataset?.reference!==reference||typeof manifest.dataset.path!=="string"||!/^lib\/enterprise\/accounting\/templates\/sycebnl\/[A-Za-z0-9._-]+\.json$/.test(manifest.dataset.path)||manifest.dataset.sourceSha256!==manifest.sourceFile?.sha256||manifest.verificationStatus!=="DATASET_VERIFIED")blockers.push("SYCEBNL_DATASET_REQUIRED");
 if(manifest.legalUseStatus!=="AUTHORIZED_FOR_DTSC_IMPLEMENTATION")blockers.push("SYCEBNL_LEGAL_REVIEW_REQUIRED");
 if(manifest.reviewStatus!=="APPROVED")blockers.push("SYCEBNL_ACCOUNTING_REVIEW_REQUIRED");
 if(manifest.publicationAllowed!==true)blockers.push("SYCEBNL_PUBLICATION_NOT_AUTHORIZED");
 return blockers;
}

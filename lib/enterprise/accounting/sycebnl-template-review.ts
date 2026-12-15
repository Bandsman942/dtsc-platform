import {z} from "zod";
import {ACCOUNT_TYPES,ACCOUNT_SUBTYPES,POSTING_EVENTS} from "@/lib/enterprise/accounting/constants";
import {SEMANTIC_ACCOUNT_REGISTRY,listSemanticKeysForPostingEvent,validateTemplateSemanticCoverage} from "@/lib/enterprise/accounting/semantic-account-registry";
import {listSycebnlReferenceAccounts,SYCEBNL_REFERENCE_METADATA} from "@/lib/enterprise/accounting/sycebnl-reference";
import {getSycebnlMappingReviewSummary} from "@/lib/enterprise/accounting/sycebnl-core-mapping-candidates";
import {RECOMMENDED_ACCOUNTING_JOURNALS} from "@/lib/enterprise/accounting/journal-template-registry";
import {getChartTemplate,validateChartTemplate} from "@/lib/enterprise/accounting/chart-template-registry";
import type {AccountingChartTemplateDefinition} from "@/lib/enterprise/accounting/chart-template-types";

// Review inputs and software checks are not a professional attestation.
// A generated artifact is always DRAFT and is never registered or applied here.
const text=z.string().trim().min(1).max(1000);
const reason=z.string().trim().min(5).max(2000);
const code=z.string().regex(/^[1-9][0-9]{1,4}$/);
const account=z.object({code,sourceLabelFr:text,sourcePage:z.number().int(),decision:z.enum(["LEDGER","SEPARATE_REGISTER"]),reviewEvidence:reason,classification:z.object({
 nameFr:text,nameEn:text,accountType:z.enum(ACCOUNT_TYPES),accountSubtype:z.enum(ACCOUNT_SUBTYPES).nullable(),parentCode:code.nullable(),isControlAccount:z.boolean(),isSystemAccount:z.boolean(),allowDirectPosting:z.boolean()
}).strict().nullable()});
const mapping=z.object({key:text,decision:z.enum(["MAPPED","NOT_APPLICABLE"]),accountCode:code.nullable(),reviewEvidence:reason,contextPolicy:reason});
const statement=z.object({statementType:z.enum(["BALANCE_SHEET","INCOME_STATEMENT"]),lineCode:text,nameFr:text,nameEn:text,normalBalance:z.enum(["DEBIT","CREDIT"]),accountCodes:z.array(code).min(1).max(1133),sortOrder:z.number().int().nonnegative(),reviewEvidence:reason}).strict();
const event=z.object({event:text,decision:z.enum(["REVIEWED","NOT_APPLICABLE"]),reviewEvidence:reason,testEvidence:reason});
const packet=z.object({
 kind:z.literal("SYCEBNL_TEMPLATE_REVIEW_INPUT"),reference:text,revision:z.number().int(),sourceSha256:z.string().regex(/^[a-f0-9]{64}$/),templateVersion:z.string().regex(/^\d+\.\d+\.\d+$/),
 preparedBy:text,reviewedBy:text,reviewedAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),reviewEvidence:reason,
 accounts:z.array(account).max(2000),mappings:z.array(mapping).max(500),events:z.array(event).max(500),statements:z.array(statement).max(500)
});
// Separate the existing published starter from new review decisions. Reusing
// its data as evidence never authorizes a new template or automatic posting.
export function getSycebnlPublishedReviewBaseline(){
 const template=getChartTemplate("OHADA_SYCEBNL@1.0.0");
 if(!template||template.status!=="PUBLISHED")throw Error("SYCEBNL_PUBLISHED_BASELINE_MISSING");
 const reference=listSycebnlReferenceAccounts();
 const referenceCodes=new Set(reference.map(row=>row.code));
 const registryKeys=new Set<string>(SEMANTIC_ACCOUNT_REGISTRY.map(row=>row.key));
 const accounts=new Map(template.accounts.map(row=>[row.code,row]));
 const mappings=new Map(template.semanticMappings.map(row=>[row.mappingKey,row.accountCode]));
 if(accounts.size!==template.accounts.length||mappings.size!==template.semanticMappings.length||
    [...accounts.keys()].some(code=>!referenceCodes.has(code))||
    [...mappings].some(([key,code])=>!registryKeys.has(key)||!accounts.has(code)))throw Error("SYCEBNL_PUBLISHED_BASELINE_INVALID");
 return {reference:template.code+"@"+template.version,accounts,mappings,
  coverage:{referenceRows:reference.length,publishedAccounts:accounts.size,
   publishedDirectPostingAccounts:template.accounts.filter(row=>row.allowDirectPosting).length,
   unpublishedReferenceRows:reference.length-accounts.size,semanticKeys:registryKeys.size,
   publishedMappings:mappings.size,unmappedKeys:registryKeys.size-mappings.size,
   statementMappings:template.financialStatementMappings.length}};
}

// This is registry coverage, not a runtime qualification or authorization.
export function getSycebnlPublishedEventCoverage(){
 const baseline=getSycebnlPublishedReviewBaseline();
 return POSTING_EVENTS.map(event=>{
  const declaredKeys=[...new Set(listSemanticKeysForPostingEvent(event))].sort();
  const missingKeys=declaredKeys.filter(key=>!baseline.mappings.has(key));
  return {event,declaredKeys,missingKeys,
   status:declaredKeys.length===0?"NO_DECLARED_KEYS" as const:missingKeys.length?"MISSING_MAPPINGS" as const:"DECLARED_KEYS_MAPPED" as const,
   qualified:false as const,postable:false as const};
 });
}
export function prepareSycebnlTemplateReview(){
 const summary=getSycebnlMappingReviewSummary();
 const baseline=getSycebnlPublishedReviewBaseline();
 const proposedByCode=new Map(summary.core.map(row=>[row.code,row]));
 return {kind:"SYCEBNL_TEMPLATE_REVIEW_INPUT",reference:SYCEBNL_REFERENCE_METADATA.reference,revision:SYCEBNL_REFERENCE_METADATA.transcriptionRevision,sourceSha256:SYCEBNL_REFERENCE_METADATA.sourceSha256,templateVersion:"1.1.0",
  preparedBy:"",reviewedBy:"",reviewedAt:"",reviewEvidence:"",
  publishedBaseline:{reference:baseline.reference,coverage:baseline.coverage,reviewDecisionRequired:true},
  accounts:listSycebnlReferenceAccounts().map(row=>{const proposal=proposedByCode.get(row.code);return {code:row.code,sourceLabelFr:row.labelFr,sourcePage:row.pdfPage,sourceHierarchyStatus:row.hierarchyStatus,decision:"PENDING",reviewEvidence:"",
    classification:null,publishedBaseline:baseline.accounts.get(row.code)??null,proposal:proposal?{nameEn:proposal.labelEn,accountType:proposal.type,accountSubtype:proposal.subtype??null,normalBalance:proposal.normalBalance}:null,parentCandidate:row.parentCode,hasCandidateChildren:row.hasCandidateChildren};}),
  mappings:SEMANTIC_ACCOUNT_REGISTRY.map(def=>{
   const policy=summary.pendingPolicies.find(row=>row.key===def.key);
   return {key:def.key,required:def.requiredForPosting,decision:"PENDING",accountCode:null,reviewEvidence:"",contextPolicy:"",
    publishedAccountCode:baseline.mappings.get(def.key)??null,proposal:summary.core.find(row=>row.key===def.key)?.code??null,alternatives:policy?.codes??[],
    reviewNotes:policy?{fr:policy.fr,en:policy.en}:null};
  }),
  events:getSycebnlPublishedEventCoverage().map(coverage=>({event:coverage.event,publishedCoverage:coverage,decision:"PENDING",reviewEvidence:"",testEvidence:""})),statements:[],
  instructions:{fr:"Compléter chaque décision avec une justification et une preuve. Les propositions sont non approuvées. Le plan de base publié est fourni à titre de comparaison, sans reconduction automatique des décisions. Les classes 1–8 doivent être classées dans le plan; la classe 9 doit être traitée séparément. Les corrections de transcription nécessitent une nouvelle révision du référentiel. Ce fichier n'est pas un plan importable.",en:"Complete each decision with rationale and evidence. Proposals are unapproved. The published starter is provided for comparison only, without automatically carrying forward decisions. Classes 1–8 require chart classification; class 9 must be handled separately. Transcription corrections require a new reference revision. This file is not an importable chart."},
  postable:false,publicationAllowed:false};
}
function exactKeys<T>(rows:readonly T[],expected:readonly string[],get:(row:T)=>string,label:string){
 const byKey=new Map(rows.map(row=>[get(row),row]));
 if(byKey.size!==rows.length||byKey.size!==expected.length||expected.some(key=>!byKey.has(key)))throw Error("SYCEBNL_REVIEW_COVERAGE:"+label);
 return byKey;
}
export function buildReviewedSycebnlDraft(raw:unknown){
 const parsed=packet.parse(raw);
 if(getChartTemplate("OHADA_SYCEBNL",parsed.templateVersion))throw Error("SYCEBNL_TEMPLATE_VERSION_ALREADY_REGISTERED");
 if(parsed.reference!==SYCEBNL_REFERENCE_METADATA.reference||parsed.revision!==SYCEBNL_REFERENCE_METADATA.transcriptionRevision||parsed.sourceSha256!==SYCEBNL_REFERENCE_METADATA.sourceSha256)throw Error("SYCEBNL_REVIEW_SOURCE_MISMATCH");
 if(parsed.preparedBy.normalize("NFKC").toLowerCase()===parsed.reviewedBy.normalize("NFKC").toLowerCase())throw Error("SYCEBNL_REVIEW_DISTINCT_ACTORS_REQUIRED");
 const date=new Date(parsed.reviewedAt+"T00:00:00.000Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==parsed.reviewedAt)throw Error("SYCEBNL_REVIEW_DATE_INVALID");
 const reference=listSycebnlReferenceAccounts();
 const input=exactKeys(parsed.accounts,reference.map(row=>row.code),row=>row.code,"ACCOUNTS");
 const accounts:AccountingChartTemplateDefinition["accounts"][number][]=[];
 const separate:string[]=[];
 for(const source of reference){
  const row=input.get(source.code)!;
  if(row.sourceLabelFr!==source.labelFr||row.sourcePage!==source.pdfPage)throw Error("SYCEBNL_REVIEW_TRANSCRIPTION_MISMATCH:"+row.code);
  if(source.code.startsWith("9")){
   if(row.decision!=="SEPARATE_REGISTER"||row.classification!==null)throw Error("SYCEBNL_CLASS_9_SEPARATE_REQUIRED:"+row.code);
   separate.push(row.code);continue;
  }
  const c=row.classification;
  if(row.decision!=="LEDGER"||!c)throw Error("SYCEBNL_ACCOUNT_CLASSIFICATION_REQUIRED:"+row.code);
  if(c.parentCode===row.code||source.hasCandidateChildren&&c.allowDirectPosting)throw Error("SYCEBNL_ACCOUNT_HIERARCHY_INVALID:"+row.code);
  if(source.hierarchyStatus==="OFFICIAL_HEADING"){
   if(c.parentCode!==source.parentCode)throw Error("SYCEBNL_ACCOUNT_PARENT_REVIEW_REQUIRED:"+row.code);
  }else if(c.parentCode&&!row.code.startsWith(c.parentCode))throw Error("SYCEBNL_ACCOUNT_PARENT_REVIEW_REQUIRED:"+row.code);
  if(c.isControlAccount&&c.allowDirectPosting)throw Error("SYCEBNL_CONTROL_ACCOUNT_DIRECT_POSTING:"+row.code);
  const {accountSubtype,parentCode,...rest}=c;
  accounts.push({code:row.code,...rest,...(accountSubtype?{accountSubtype}:{}),...(parentCode?{parentCode}:{})});
 }
 const byCode=new Map(accounts.map(row=>[row.code,row]));
 const parents=new Set(accounts.flatMap(row=>row.parentCode?[row.parentCode]:[]));
 if(accounts.some(row=>parents.has(row.code)&&row.allowDirectPosting))throw Error("SYCEBNL_PARENT_POSTING_FORBIDDEN");
 const mappingInputs=exactKeys(parsed.mappings,SEMANTIC_ACCOUNT_REGISTRY.map(def=>def.key),row=>row.key,"MAPPINGS");
 const semanticMappings:AccountingChartTemplateDefinition["semanticMappings"][number][]=[];
 for(const def of SEMANTIC_ACCOUNT_REGISTRY){
  const row=mappingInputs.get(def.key)!;
  if(row.decision==="NOT_APPLICABLE"){
   if(def.requiredForPosting||row.accountCode!==null)throw Error("SYCEBNL_REQUIRED_MAPPING:"+def.key);
   continue;
  }
  const selected=row.accountCode?byCode.get(row.accountCode):undefined;
  if(!selected||parents.has(selected.code)||(!selected.allowDirectPosting&&!selected.isControlAccount)||!def.expectedAccountTypes.includes(selected.accountType)||def.expectedAccountSubtypes?.length&&!def.expectedAccountSubtypes.includes(selected.accountSubtype??""))throw Error("SYCEBNL_MAPPING_ACCOUNT_INCOMPATIBLE:"+def.key);
  semanticMappings.push({mappingKey:def.key,accountCode:selected.code});
 }
 const eventInputs=exactKeys(parsed.events,POSTING_EVENTS,row=>row.event,"EVENTS");
 const mappedKeys=new Set(semanticMappings.map(row=>row.mappingKey));
 const eventReview=POSTING_EVENTS.map(event=>{
  const decision=eventInputs.get(event)!;
  const declaredKeys=[...new Set(listSemanticKeysForPostingEvent(event))].sort();
  const missingKeys=declaredKeys.filter(key=>!mappedKeys.has(key));
  // A reviewer cannot mark an event reviewed while its declared dependencies
  // are unresolved. NOT_APPLICABLE is a documented exclusion, not approval.
  if(decision.decision==="REVIEWED"&&missingKeys.length)throw Error("SYCEBNL_EVENT_MAPPING_REQUIRED:"+event+":"+missingKeys.join(","));
  return {...decision,declaredKeys,missingKeys,runtimeQualificationVerified:false as const};
 });
 // Mapping rows support only the common ledger template format. Dedicated
 // regulatory engines are still required for opening balances, netting, notes,
 // cash flow and development-project statements.
 const statementRows=new Set<string>();
 const statementAccountOwners=new Map<string,string>();
 const financialStatementMappings=parsed.statements.map(row=>{
  const identity=row.statementType+":"+row.lineCode;
  if(statementRows.has(identity)||new Set(row.accountCodes).size!==row.accountCodes.length||row.accountCodes.some(c=>!byCode.has(c)||parents.has(c)))throw Error("SYCEBNL_STATEMENT_MAPPING_INVALID:"+identity);
  for(const accountCode of row.accountCodes){
   const key=row.statementType+":"+accountCode;
   if(statementAccountOwners.has(key))throw Error("SYCEBNL_STATEMENT_ACCOUNT_OVERLAP:"+key);
   statementAccountOwners.set(key,row.lineCode);
  }
  statementRows.add(identity);
  return {statementType:row.statementType,lineCode:row.lineCode,nameFr:row.nameFr,nameEn:row.nameEn,normalBalance:row.normalBalance,accountCodes:[...row.accountCodes].sort(),sortOrder:row.sortOrder};
 });
 if(!["BALANCE_SHEET","INCOME_STATEMENT"].every(type=>financialStatementMappings.some(row=>row.statementType===type)))throw Error("SYCEBNL_STATEMENT_MAPPING_REQUIRED");
 // Count source accounts without a simple statement mapping. Never infer
 // regulatory completeness: netting, totals, opening and contextual mappings
 // still require the dedicated statutory engine.
 const directCodes=accounts.filter(row=>row.allowDirectPosting).map(row=>row.code);
 const statementCoverage={
  directlyPostableAccounts:directCodes.length,
  unmappedDirectAccountCodes:directCodes.filter(code=>!statementAccountOwners.has("BALANCE_SHEET:"+code)&&!statementAccountOwners.has("INCOME_STATEMENT:"+code)).sort(),
  balanceSheetMappedAccounts:new Set(parsed.statements.filter(row=>row.statementType==="BALANCE_SHEET").flatMap(row=>row.accountCodes)).size,
  incomeStatementMappedAccounts:new Set(parsed.statements.filter(row=>row.statementType==="INCOME_STATEMENT").flatMap(row=>row.accountCodes)).size,
  regulatoryCompletenessVerified:false as const,
 };
 const template:AccountingChartTemplateDefinition={
  code:"OHADA_SYCEBNL",frameworkCode:"OHADA_SYCEBNL",version:parsed.templateVersion,status:"DRAFT",nameFr:"SYCEBNL — projet de plan qualifié structurellement",nameEn:"SYCEBNL — structurally checked draft chart",effectiveFrom:"2024-01-01",countryScope:["OHADA"],entityTypes:["NON_PROFIT"],languages:["fr","en"],
  source:{kind:"DTSC_INTERNAL",authority:"DTSC — source documentaire OHADA",reference:"Acte uniforme relatif au système comptable des entités à but non lucratif — copie référencée, qualification de publication séparée",verifiedAt:parsed.reviewedAt},
  groups:[],accounts:accounts.sort((a,b)=>a.code.localeCompare(b.code)),semanticMappings,journals:RECOMMENDED_ACCOUNTING_JOURNALS.map(row=>({code:row.code,nameFr:row.nameFr,nameEn:row.nameEn,journalType:row.journalType,sequencePrefix:row.sequencePrefix,requiresApproval:row.requiresApproval})),
  financialStatementMappings:financialStatementMappings.sort((a,b)=>a.statementType.localeCompare(b.statementType)||a.sortOrder-b.sortOrder||a.lineCode.localeCompare(b.lineCode))
 };
 const validation=validateChartTemplate(template),coverage=validateTemplateSemanticCoverage(template);
 if(!validation.valid||!coverage.valid)throw Error("SYCEBNL_DRAFT_VALIDATION_FAILED:"+[...validation.issues.map(x=>x.code+":"+x.path),...coverage.issues].join(","));
 return {template,review:{reference:parsed.reference,revision:parsed.revision,sourceSha256:parsed.sourceSha256,preparedBy:parsed.preparedBy,reviewedBy:parsed.reviewedBy,reviewedAt:parsed.reviewedAt,reviewEvidence:parsed.reviewEvidence,ledgerAccounts:accounts.length,accountReview:parsed.accounts,separateAccounts:separate,requiredMappingCount:SEMANTIC_ACCOUNT_REGISTRY.filter(row=>row.requiredForPosting).length,eventDecisions:parsed.events.length,eventReview,statementCoverage,statementReview:parsed.statements,semanticReview:parsed.mappings,structuralValidation:true,independentReviewVerified:false,publicationAllowed:false,postable:false}};
}

// Candidate crosswalk only. No tenant chart or posting service consumes these rows.
import {getSycebnlReferenceAccount, listSycebnlReferenceAccounts, SYCEBNL_REFERENCE_METADATA} from "@/lib/enterprise/accounting/sycebnl-reference";
import {getSemanticAccountDefinition,listRequiredPostingSemanticKeys,SEMANTIC_ACCOUNT_REGISTRY} from "@/lib/enterprise/accounting/semantic-account-registry";
import {listSycebnlGuideMappingReview} from "@/lib/enterprise/accounting/sycebnl-mapping-review";
import {POSTING_EVENTS} from "@/lib/enterprise/accounting/constants";
import type {ACCOUNT_TYPES,ACCOUNT_SUBTYPES} from "@/lib/enterprise/accounting/constants";

type Candidate = {key:string;code:string;type:typeof ACCOUNT_TYPES[number];subtype?:typeof ACCOUNT_SUBTYPES[number];normalBalance:"DEBIT"|"CREDIT";labelEn:string;scope:"GENERAL"|"CONTEXT_REQUIRED"};
// No commercial default for grants, member dues, donations or distributions.
// A specific example account is not necessarily suitable for every transaction of that semantic.
const candidates:readonly Candidate[]=[
 {key:"INVENTORY",code:"311",type:"ASSET",subtype:"INVENTORY",normalBalance:"DEBIT",labelEn:"Activity-related goods A",scope:"CONTEXT_REQUIRED"},
 {key:"OPERATING_EXPENSE",code:"6055",type:"EXPENSE",subtype:"OPERATING_EXPENSE",normalBalance:"DEBIT",labelEn:"Non-stock office supplies",scope:"CONTEXT_REQUIRED"},
 {key:"EMPLOYEE_PAYABLE",code:"4286",type:"LIABILITY",normalBalance:"CREDIT",labelEn:"Other staff accrued expenses",scope:"CONTEXT_REQUIRED"},
 {key:"ACCOUNTS_RECEIVABLE",code:"412",type:"ASSET",subtype:"ACCOUNTS_RECEIVABLE",normalBalance:"DEBIT",labelEn:"Service users",scope:"CONTEXT_REQUIRED"},
 {key:"ACCRUED_RECEIVABLES",code:"4182",type:"ASSET",subtype:"ACCOUNTS_RECEIVABLE",normalBalance:"DEBIT",labelEn:"Service users, invoices to be issued",scope:"CONTEXT_REQUIRED"},
 {key:"ACCOUNTS_PAYABLE",code:"4011",type:"LIABILITY",subtype:"ACCOUNTS_PAYABLE",normalBalance:"CREDIT",labelEn:"Suppliers",scope:"GENERAL"},
 {key:"ACCRUED_PAYABLES",code:"4081",type:"LIABILITY",subtype:"ACCOUNTS_PAYABLE",normalBalance:"CREDIT",labelEn:"Suppliers, invoices not yet received",scope:"GENERAL"},
 {key:"SALES_REVENUE",code:"7051",type:"REVENUE",normalBalance:"CREDIT",labelEn:"Merchandise sales",scope:"CONTEXT_REQUIRED"},
 {key:"SERVICE_REVENUE",code:"7052",type:"REVENUE",normalBalance:"CREDIT",labelEn:"Services sold",scope:"CONTEXT_REQUIRED"},
 {key:"ACCESSORY_REVENUE",code:"707",type:"REVENUE",normalBalance:"CREDIT",labelEn:"Ancillary income",scope:"CONTEXT_REQUIRED"},
 {key:"TAX_PAYABLE",code:"443",type:"LIABILITY",subtype:"TAX_PAYABLE",normalBalance:"CREDIT",labelEn:"Output VAT",scope:"CONTEXT_REQUIRED"},
 {key:"TAX_RECEIVABLE",code:"445",type:"ASSET",subtype:"TAX_RECEIVABLE",normalBalance:"DEBIT",labelEn:"Recoverable VAT",scope:"CONTEXT_REQUIRED"},
 {key:"GOODS_INVENTORY",code:"321",type:"ASSET",subtype:"INVENTORY",normalBalance:"DEBIT",labelEn:"Merchandise A",scope:"CONTEXT_REQUIRED"},
 {key:"RAW_MATERIALS_INVENTORY",code:"323",type:"ASSET",subtype:"INVENTORY",normalBalance:"DEBIT",labelEn:"Materials A",scope:"CONTEXT_REQUIRED"},
 {key:"CONSUMABLES_INVENTORY",code:"331",type:"ASSET",subtype:"INVENTORY",normalBalance:"DEBIT",labelEn:"Consumables",scope:"CONTEXT_REQUIRED"},
 {key:"FINISHED_GOODS_INVENTORY",code:"361",type:"ASSET",subtype:"INVENTORY",normalBalance:"DEBIT",labelEn:"Finished goods A",scope:"CONTEXT_REQUIRED"},
 {key:"FIXED_ASSET",code:"2441",type:"ASSET",subtype:"FIXED_ASSET",normalBalance:"DEBIT",labelEn:"Office equipment and furniture",scope:"CONTEXT_REQUIRED"},
 {key:"SOFTWARE_ASSET",code:"2131",type:"ASSET",subtype:"FIXED_ASSET",normalBalance:"DEBIT",labelEn:"Software",scope:"CONTEXT_REQUIRED"},
 {key:"ACCUMULATED_DEPRECIATION",code:"2844",type:"ASSET",subtype:"ACCUMULATED_DEPRECIATION",normalBalance:"CREDIT",labelEn:"Accumulated depreciation of equipment and furniture",scope:"CONTEXT_REQUIRED"},
 {key:"DEPRECIATION_EXPENSE",code:"6813",type:"EXPENSE",subtype:"OPERATING_EXPENSE",normalBalance:"DEBIT",labelEn:"Depreciation of tangible fixed assets",scope:"CONTEXT_REQUIRED"},
 {key:"INTEREST_EXPENSE",code:"6712",type:"EXPENSE",subtype:"OPERATING_EXPENSE",normalBalance:"DEBIT",labelEn:"Interest on loans from credit institutions",scope:"CONTEXT_REQUIRED"},
 {key:"BORROWINGS",code:"181",type:"LIABILITY",normalBalance:"CREDIT",labelEn:"Bond loans",scope:"CONTEXT_REQUIRED"},
 {key:"PROVISIONS",code:"191",type:"LIABILITY",normalBalance:"CREDIT",labelEn:"Provisions for litigation",scope:"CONTEXT_REQUIRED"},
 {key:"CUSTOMER_ADVANCES",code:"4192",type:"LIABILITY",normalBalance:"CREDIT",labelEn:"Service user advances and deposits received",scope:"CONTEXT_REQUIRED"},
 {key:"SUPPLIER_ADVANCES",code:"4091",type:"ASSET",normalBalance:"DEBIT",labelEn:"Supplier advances and deposits paid",scope:"GENERAL"},
 {key:"PAYROLL_PAYABLE",code:"422",type:"LIABILITY",subtype:"PAYROLL_PAYABLE",normalBalance:"CREDIT",labelEn:"Staff remuneration payable",scope:"GENERAL"},
 {key:"PAYROLL_EXPENSE",code:"6611",type:"EXPENSE",normalBalance:"DEBIT",labelEn:"National staff salaries and commissions",scope:"CONTEXT_REQUIRED"},
 {key:"SOCIAL_CHARGES_EXPENSE",code:"6641",type:"EXPENSE",normalBalance:"DEBIT",labelEn:"Social charges on national staff remuneration",scope:"CONTEXT_REQUIRED"},
 {key:"PAYROLL_WITHHOLDING_PAYABLE",code:"4472",type:"LIABILITY",normalBalance:"CREDIT",labelEn:"Payroll taxes",scope:"CONTEXT_REQUIRED"},
 {key:"CASH",code:"571",type:"ASSET",subtype:"CASH",normalBalance:"DEBIT",labelEn:"Cash in national currency",scope:"CONTEXT_REQUIRED"},
 {key:"BANK",code:"5211",type:"ASSET",subtype:"BANK",normalBalance:"DEBIT",labelEn:"Banks in national currency",scope:"CONTEXT_REQUIRED"},
 {key:"MOBILE_MONEY",code:"552",type:"ASSET",subtype:"MOBILE_MONEY",normalBalance:"DEBIT",labelEn:"Mobile phone electronic money",scope:"CONTEXT_REQUIRED"},
 {key:"BANK_CHARGES",code:"6318",type:"EXPENSE",normalBalance:"DEBIT",labelEn:"Other bank charges",scope:"CONTEXT_REQUIRED"},
 {key:"CLEARING",code:"585",type:"ASSET",subtype:"CLEARING",normalBalance:"DEBIT",labelEn:"Funds in transit",scope:"CONTEXT_REQUIRED"},
 {key:"GOODS_STOCK_VARIATION",code:"6032",type:"EXPENSE",subtype:"COST_OF_SALES",normalBalance:"DEBIT",labelEn:"Change in merchandise inventories",scope:"CONTEXT_REQUIRED"},
 {key:"SUPPLIER_RETURN_CLAIMS",code:"4098",type:"ASSET",normalBalance:"DEBIT",labelEn:"Supplier rebates, discounts and other credit notes receivable",scope:"CONTEXT_REQUIRED"},
 {key:"FX_LOSS",code:"676",type:"EXPENSE",normalBalance:"DEBIT",labelEn:"Financial foreign exchange losses",scope:"CONTEXT_REQUIRED"},
 {key:"FX_GAIN",code:"776",type:"REVENUE",normalBalance:"CREDIT",labelEn:"Financial foreign exchange gains",scope:"CONTEXT_REQUIRED"},
 {key:"RETAINED_EARNINGS",code:"121",type:"EQUITY",subtype:"RETAINED_EARNINGS",normalBalance:"CREDIT",labelEn:"Surpluses carried forward",scope:"CONTEXT_REQUIRED"},
];
export function listSycebnlCoreMappingCandidates(){
 const keys=new Set<string>();
 return candidates.map(candidate=>{
  const definition=getSemanticAccountDefinition(candidate.key);
  const account=getSycebnlReferenceAccount(candidate.code);
  if(keys.has(candidate.key)||!definition||!account||!account.labelFr||account.hasCandidateChildren||account.hierarchyStatus==="MISSING_PARENT"||
    !definition.expectedAccountTypes.includes(candidate.type)||
    (definition.expectedAccountSubtypes?.length&&(!candidate.subtype||!definition.expectedAccountSubtypes.includes(candidate.subtype))))throw new Error("SYCEBNL_CORE_MAPPING_CANDIDATE_INVALID:"+candidate.key);
  keys.add(candidate.key);
  return {...candidate,labelFr:account.labelFr,referencePage:account.pdfPage,requiredForPosting:definition.requiredForPosting,reviewStatus:"PENDING" as const,postable:false as const};
 });
}
// Review alternatives only, not mappings or account creation instructions.
// The reference identifies accounts. Each use case still requires accounting review.
const pendingPolicies=[
 {key:"WORK_REVENUE",codes:["7052"],fr:"Qualifier le contrat et la prestation facturée. Examiner 7052 uniquement pour un service vendu, sans assimiler les travaux d'un projet financé à une vente.",en:"Check the contract and the billed activity. Consider 7052 only for a service sold, without treating grant-funded work as a sale."},
 {key:"OUTPUT_TAX_SERVICES",codes:["443"],fr:"Vérifier l'assujettissement du service. Le plan prévoit une TVA facturée commune. Une subdivision propre aux services exige une décision locale.",en:"Verify that the service is taxable. The chart has a general output VAT account. A service-specific subaccount requires a local decision."},
 {key:"VAT_DUE",codes:["444"],fr:"Retenir la situation créditrice après liquidation de la TVA et contrôler les pièces de déclaration.",en:"Consider the credit balance after VAT settlement and check the supporting return."},
 {key:"VAT_CREDIT_CARRYFORWARD",codes:["444"],fr:"Vérifier la situation débitrice après liquidation, le droit au report et la séparation avec la dette de TVA.",en:"Check the debit balance after settlement, eligibility for carryforward, and separation from VAT payable."},
 {key:"TAX_RECOVERABLE_PURCHASES",codes:["445"],fr:"Vérifier la déductibilité de l'achat et la ventilation locale du compte de TVA récupérable.",en:"Check input VAT eligibility for the purchase and the local breakdown of the recoverable VAT account."},
 {key:"TAX_RECOVERABLE_FIXED_ASSETS",codes:["445"],fr:"Vérifier la déductibilité sur l'immobilisation et les éventuelles régularisations. Documenter la subdivision si le suivi local l'exige.",en:"Check VAT deductibility on the fixed asset and any adjustments. Document a subaccount if local reporting requires one."},
 {key:"INCOME_TAX_PAYABLE",codes:[],fr:"Qualifier l'assujettissement et la dette d'impôt sur le résultat selon le régime de l'organisation. Aucun compte dédié n'est proposé dans cette revue.",en:"Determine the organization's income tax liability under its applicable regime. This review proposes no dedicated account."},
 {key:"INCOME_TAX_EXPENSE",codes:[],fr:"Qualifier une charge d'impôt sur le résultat selon le régime applicable. Les autres impôts directs ne constituent pas une correspondance par défaut.",en:"Determine the income tax expense under the applicable regime. Other direct taxes provide no default mapping."},
 {key:"GOODS_PURCHASES",codes:["6021","6022","6023"],fr:"Distinguer marchandises et matières premières, puis sélectionner le compte selon l'origine de l'achat.",en:"Distinguish merchandise from raw materials, then select the account based on where the purchase was made."},
 {key:"SOCIAL_SECURITY_PAYABLE",codes:["4311","4312","4318","4321","4322","4328","4331","4332","4333"],fr:"Ventiler la dette par organisme et nature de cotisation, selon les obligations locales et les justificatifs de paie.",en:"Allocate the liability by institution and contribution type according to local requirements and payroll evidence."},
 {key:"EQUITY_CAPITAL",codes:["1011","1015","1021","1025","1041"],fr:"Qualifier une dotation selon les statuts, le droit de reprise, le caractère consomptible et la forme de l'apport. Le capital commercial n'a pas de transposition automatique.",en:"Classify an endowment based on the statutes, recovery rights, whether the endowment may be spent, and the form of contribution. Commercial share capital has no automatic equivalence."},
 {key:"COST_OF_SALES",codes:["6032"],fr:"Réserver 6032 aux variations de stocks de marchandises. Appliquer le circuit des dons et vérifier le mode d’inventaire et la valorisation avant de comptabiliser une sortie.",en:"Use 6032 for changes in merchandise inventories. Apply the donation workflow where relevant and verify the inventory method and valuation before posting an issue."},
 {key:"GOODS_RECEIVED_CLEARING",codes:["4081"],fr:"Rapprocher une réception de marchandises identifiée et la facture à recevoir du même fournisseur. Apurer la dette provisoire à hauteur de la facture rapprochée.",en:"Match an identified goods receipt to the invoice due from the same supplier. Clear the accrued liability up to the amount of the matched invoice."},
 {key:"ASSET_CLEARING",codes:["4811","4812"],fr:"Distinguer immobilisations incorporelles, corporelles, réception, facture et capitalisation pour éviter un double passif.",en:"Distinguish intangible and tangible assets, receipt, invoice and capitalization to avoid duplicating liabilities."},
 {key:"EXPENSE_CLEARING",codes:["4712"],fr:"Utiliser 4712 uniquement pour une dette documentée envers un créditeur divers identifié. Les fournisseurs et les salariés suivent leurs comptes dédiés. L’article de fonctionnement du compte 47 exclut les comptes d’attente.",en:"Use 4712 only for a documented debt to an identified sundry creditor. Use the dedicated accounts for suppliers and employees. The rules for account 47 prohibit suspense accounts."},
 {key:"CASH_VARIANCE_EXPENSE",codes:["658"],fr:"Qualifier l'écart définitif après enquête, distinct d'une créance recouvrable ou d'une erreur de saisie.",en:"Qualify the final shortage after investigation, separately from a recoverable receivable or entry error."},
 {key:"CASH_VARIANCE_INCOME",codes:["7588"],fr:"Qualifier l'excédent définitif, distinct d'une dette envers un tiers ou d'un crédit non identifié.",en:"Qualify the final overage, separately from a third-party liability or unidentified credit."},
] as const;
export function listSycebnlPendingPolicies(){
 return pendingPolicies.map(policy=>{
  const definition=getSemanticAccountDefinition(policy.key);
  if(!definition)throw new Error("SYCEBNL_POLICY_KEY_UNKNOWN:"+policy.key);
  const accounts=policy.codes.map(code=>{
   const row=getSycebnlReferenceAccount(code);
   if(!row?.labelFr)throw new Error("SYCEBNL_POLICY_REFERENCE_REQUIRED:"+code);
   return {code,labelFr:row.labelFr,pdfPage:row.pdfPage};
  });
  return {...policy,accounts,labelFr:definition.labelFr,labelEn:definition.labelEn,requiredForPosting:definition.requiredForPosting,reviewStatus:"PENDING" as const,postable:false as const};
 });
}

export function getSycebnlMappingReviewSummary(){
 const core=listSycebnlCoreMappingCandidates(),guide=listSycebnlGuideMappingReview();
 const required=listRequiredPostingSemanticKeys(),covered=new Set(core.map(row=>row.key));
 const policies=listSycebnlPendingPolicies();
 const documented=new Set<string>(covered);
 for(const policy of policies){
  if(documented.has(policy.key))throw new Error("SYCEBNL_POLICY_DUPLICATE:"+policy.key);
  documented.add(policy.key);
 }
 const eventReview=listSycebnlPostingEventMappingReview(covered);
 const eventsWithoutDeclaredKeys=POSTING_EVENTS.filter(event=>!eventReview.some(row=>row.event===event));
 return {core,guide,eventReview,eventsWithoutDeclaredKeys,pendingPolicies:policies,requiredCount:required.length,candidateRequiredCount:required.filter(key=>covered.has(key)).length,
  totalKeyCount:SEMANTIC_ACCOUNT_REGISTRY.length,documentedKeyCount:documented.size,
  missingDocumentationKeys:SEMANTIC_ACCOUNT_REGISTRY.filter(row=>!documented.has(row.key)).map(row=>row.key),
  missingRequiredKeys:required.filter(key=>!covered.has(key)),approvedCount:0,postable:false as const};
}
// The registry enumerates semantic dependencies, not all runtime builder branches.
// An event with all listed keys proposed is still NOT qualified or enabled.
function listSycebnlPostingEventMappingReview(covered:ReadonlySet<string>){
 const eventKeys=new Map<string,Set<string>>();
 for(const definition of SEMANTIC_ACCOUNT_REGISTRY){
  for(const event of definition.consumerEvents){
   const keys=eventKeys.get(event)??new Set<string>();
   keys.add(definition.key);eventKeys.set(event,keys);
  }
 }
 return [...eventKeys].sort(([a],[b])=>a.localeCompare(b)).map(([event,keys])=>{
  const requiredKeys=[...keys].sort();
  const missingKeys=requiredKeys.filter(key=>!covered.has(key));
  return {event,requiredKeys,missingKeys,allListedKeysProposed:missingKeys.length===0,qualified:false as const,postable:false as const};
 });
}
export function buildSycebnlPostingEventReviewCsv(){
 const {eventReview:rows,eventsWithoutDeclaredKeys}=getSycebnlMappingReviewSummary();
 return "\uFEFF"+[["event","registry_keys","missing_proposals","all_listed_keys_proposed","qualified","postable"],...rows.map(row=>[row.event,row.requiredKeys.join("|"),row.missingKeys.join("|"),row.allListedKeysProposed,row.qualified,row.postable]),...eventsWithoutDeclaredKeys.map(event=>[event,"","","NOT_ASSESSED",false,false])].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
function csvCell(value:unknown){
 const raw=String(value??"");
 const safe=/^[\s]*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replace(/"/g,'""')+'"';
}
export function buildSycebnlSemanticReviewCsv(){
 const {core,pendingPolicies:policies}=getSycebnlMappingReviewSummary();
 const candidateByKey=new Map(core.map(row=>[row.key,row]));
 const policyByKey=new Map<string,(typeof policies)[number]>(policies.map(row=>[row.key,row]));
 const headers=["key","label_fr","label_en","required_for_posting","proposal","official_pdf_pages","alternatives","review_note_fr","review_note_en","review_status","postable"];
 const rows=SEMANTIC_ACCOUNT_REGISTRY.map(definition=>{
  const candidate=candidateByKey.get(definition.key);
  const policy=policyByKey.get(definition.key);
  const pages=candidate?String(candidate.referencePage):[...new Set(policy?.accounts.map(account=>account.pdfPage))].join("|");
  return [definition.key,definition.labelFr,definition.labelEn,definition.requiredForPosting,candidate?.code,pages,policy?.codes.join("|"),
   policy?.fr,policy?.en,candidate||policy?"PENDING":"UNDOCUMENTED",false];
 });
 return "\uFEFF"+[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}

export function buildSycebnlAccountReviewCsv(){
 const review=getSycebnlMappingReviewSummary();
 const byCode=new Map(review.core.map(row=>[row.code,row]));
 const guideByCode=new Map<string,string[]>();
 for(const row of review.guide)guideByCode.set(row.accountCode,[...(guideByCode.get(row.accountCode)??[]),row.semantic]);
 const header=["reference","revision","source_sha256","code","label_fr_candidate","pdf_page","family","parent_candidate","hierarchy_status","has_candidate_children","core_semantic_candidate","guide_semantics_candidate","account_type_candidate","subtype_candidate","normal_balance_candidate","label_en_working","review_status","postable","reviewer_notes"];
 const rows=listSycebnlReferenceAccounts().map(row=>{
  const mapping=byCode.get(row.code);
  return [SYCEBNL_REFERENCE_METADATA.reference,SYCEBNL_REFERENCE_METADATA.transcriptionRevision,SYCEBNL_REFERENCE_METADATA.sourceSha256,row.code,row.labelFr,row.pdfPage,row.family,row.parentCode,row.hierarchyStatus,row.hasCandidateChildren,mapping?.key,guideByCode.get(row.code)?.join("|"),mapping?.type,mapping?.subtype,mapping?.normalBalance,mapping?.labelEn,"PENDING",false,""];
 });
 return "\uFEFF"+[header,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}

// Documentary mapping register, derived from the guide cases. Not used by posting.
import {simulateSycebnlGuide,type SycebnlScenario} from "@/lib/enterprise/accounting/sycebnl-guide-simulation";
import {getSycebnlReferenceAccount} from "@/lib/enterprise/accounting/sycebnl-reference";
const scenarios:readonly SycebnlScenario[]=["RESTRICTED_GOODS_FOR_DISTRIBUTION","MEMBERSHIP_DUES","RESTRICTED_PROJECT_FUNDS","PUBLIC_OPERATING_GRANT","INTERNATIONAL_INVESTMENT_GRANT_RETURN","VOLUNTARY_IN_KIND"];
export function listSycebnlGuideMappingReview(){
 const mappings=new Map<string,{semantic:string;accountCode:string;labelFr:string;referencePage:number;guidePages:number[];scenarios:SycebnlScenario[];requiresSubaccountReview:boolean;voluntary:boolean;postable:false}>();
 for(const scenario of scenarios){
  const preview=simulateSycebnlGuide({scenario,amount:"100",secondaryAmount:"40",currency:"CDF"});
  for(const phase of preview.phases)for(const line of phase.lines){
   const account=getSycebnlReferenceAccount(line.accountCode);
   if(!account||!account.labelFr)throw new Error("SYCEBNL_MAPPING_REFERENCE_MISSING");
   const key=line.semantic+"|"+line.accountCode;
   const existing=mappings.get(key);
   if(existing){
    if(!existing.guidePages.includes(preview.page))existing.guidePages.push(preview.page);
    if(!existing.scenarios.includes(scenario))existing.scenarios.push(scenario);
   }else mappings.set(key,{semantic:line.semantic,accountCode:line.accountCode,labelFr:account.labelFr,referencePage:account.pdfPage,guidePages:[preview.page],scenarios:[scenario],requiresSubaccountReview:account.hasCandidateChildren,voluntary:account.family==="VOLUNTARY_IN_KIND",postable:false});
  }
 }
 return [...mappings.values()].sort((a,b)=>a.accountCode.localeCompare(b.accountCode)||a.semantic.localeCompare(b.semantic));
}

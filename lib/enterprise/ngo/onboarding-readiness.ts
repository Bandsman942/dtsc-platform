import type {Prisma} from "@prisma/client";
import {resolveEnterpriseModuleReadiness} from "@/lib/enterprise/module-access";
import {readNgoOrganizationProfile,readNgoNavigationPreferences} from "@/lib/enterprise/sector-experience";
// Advisory only: this list is not a plan, provisioning request or legal certification.
export const NGO_ONBOARDING_REQUIREMENTS=[
 {code:"CRM_CUSTOMERS",group:"CORE",fr:"Tiers et partenaires",en:"Parties and partners"},
 {code:"PROJECTS_SERVICES",group:"CORE",fr:"Programmes et projets",en:"Programs and projects"},
 {code:"CONTRACTS",group:"CORE",fr:"Conventions",en:"Agreements"},
 {code:"FINANCE_BUDGETS",group:"CORE",fr:"Budgets et dépenses",en:"Budgets and expenses"},
 {code:"FINANCE_BANK",group:"CORE",fr:"Banque et rapprochement des financements",en:"Bank and funding reconciliation"},
 {code:"FINANCE_PAYMENTS",group:"CORE",fr:"Paiements et restitutions",en:"Payments and returns"},
 {code:"FINANCE_RECEIVABLES",group:"CORE",fr:"Créances",en:"Receivables"},
 {code:"FINANCE_PAYABLES",group:"CORE",fr:"Dettes fournisseurs",en:"Payables"},
 {code:"MEETINGS",group:"CORE",fr:"Réunions et gouvernance",en:"Meetings and governance"},
 {code:"DOCUMENTS",group:"CORE",fr:"Documents et justificatifs",en:"Documents and evidence"},
 {code:"REPORTS",group:"CORE",fr:"Rapports et redevabilité",en:"Reports and accountability"},
 {code:"FINANCE_ACCOUNTING",group:"CORE",fr:"Comptabilité",en:"Accounting"},
 {code:"HUMAN_RESOURCES",group:"EMPLOYEES",fr:"Ressources humaines",en:"Human resources"},
 {code:"TIME_ATTENDANCE",group:"EMPLOYEES",fr:"Temps et présences",en:"Time and attendance"},
 {code:"PAYROLL_OPERATIONS",group:"EMPLOYEES",fr:"Paie opérationnelle",en:"Operational payroll"},
 {code:"CATALOG",group:"STOCK",fr:"Catalogue des biens et prestations",en:"Goods and services catalogue"},
 {code:"INVENTORY_LOGISTICS",group:"STOCK",fr:"Stocks et logistique",en:"Inventory and logistics"},
 {code:"SITES_WAREHOUSES",group:"SITES_OR_STOCK",fr:"Sites, antennes et dépôts",en:"Sites, branches and warehouses"},
 {code:"CRM_PIPELINE",group:"COMMERCE",fr:"Opportunités commerciales",en:"Commercial opportunities"},
 {code:"SALES_QUOTES_ORDERS",group:"COMMERCE",fr:"Devis et commandes",en:"Quotes and orders"},
 {code:"RELATIONSHIP_BENEFITS",group:"BENEFITS",fr:"Avantages des membres",en:"Member benefits"},
] as const;
export type NgoOnboardingDecision={moduleCode:string;code:string;canRead:boolean;canWrite:boolean;canManage:boolean};
export function ngoOnboardingNeeds(settings:unknown){
 const profile=readNgoOrganizationProfile(settings),preferences=readNgoNavigationPreferences(settings);
 return NGO_ONBOARDING_REQUIREMENTS.map(row=>{
  const needed=row.group==="CORE"?true:row.group==="EMPLOYEES"?profile?.hasEmployees:row.group==="STOCK"?profile?.managesStock:row.group==="SITES_OR_STOCK"?(profile?profile.hasMultipleSites||profile.managesStock:undefined):row.group==="COMMERCE"?preferences?.commercialActivities:preferences?.memberBenefits;
  return {...row,needed:needed??null};
 });
}
export function buildNgoOnboardingReadiness(settings:unknown,decisions:readonly NgoOnboardingDecision[]){
 const needs=ngoOnboardingNeeds(settings),byCode=new Map(decisions.map(row=>[row.moduleCode,row]));
 const items=needs.map(row=>{
  const decision=byCode.get(row.code);
  const status=row.needed===null?"UNDECLARED":!row.needed?"NOT_REQUESTED":!decision?"UNKNOWN":!decision.canRead?"UNAVAILABLE":!decision.canWrite?"READ_ONLY":"AVAILABLE";
  return {...row,status,reason:row.needed&&decision&&(!decision.canRead||!decision.canWrite)&&decision.code!=="OK"?decision.code:null};
 });
 const required=items.filter(row=>row.needed===true);
 const profileComplete=!!readNgoOrganizationProfile(settings)&&!!readNgoNavigationPreferences(settings);
 return {profileComplete,requiredAccessComplete:profileComplete&&required.every(row=>row.status==="AVAILABLE"),items,metrics:{required:required.length,available:required.filter(row=>row.status==="AVAILABLE").length,readOnly:required.filter(row=>row.status==="READ_ONLY").length,unavailable:required.filter(row=>row.status==="UNAVAILABLE"||row.status==="UNKNOWN").length},accountingCertificationIncluded:false as const};
}
export async function getNgoOnboardingReadiness(tx:Prisma.TransactionClient,organizationId:string,userId:string,settings:unknown){
 const needs=ngoOnboardingNeeds(settings);
 const decisions=await resolveEnterpriseModuleReadiness({db:tx,organizationId,userId,moduleCodes:needs.filter(row=>row.needed===true).map(row=>row.code)});
 return buildNgoOnboardingReadiness(settings,decisions);
}

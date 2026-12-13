import type {buildSycebnlReclassificationPreview} from "@/lib/enterprise/accounting/sycebnl-reclassification-preview";

// Association/ordre professionnel, système normal. JO fourni, pp.347 et 396.
// Transcription des préfixes du tableau de correspondance, pas une certification.
// XA est imprimé RA–RG sur les deux pages malgré la ligne RH qui précède XA.
// Conserver les deux variantes sans choisir une correction réglementaire.
export const ASSOCIATION_RESULT_ROWS=[
 {code:"RA",fr:"Cotisations",en:"Membership dues",prefixes:["701"],side:"CREDIT"},
 {code:"RB",fr:"Dotations consomptibles transférées au compte de résultat",en:"Consumable endowments transferred to income",prefixes:["703"],side:"CREDIT"},
 {code:"RC",fr:"Revenus liés à la générosité",en:"Giving-related income",prefixes:["704"],side:"CREDIT"},
 {code:"RD",fr:"Ventes de marchandises",en:"Merchandise sales",prefixes:["7051"],side:"CREDIT"},
 {code:"RE",fr:"Ventes de services et produits finis",en:"Sales of services and finished products",prefixes:["7052","7053"],side:"CREDIT"},
 {code:"RF",fr:"Subventions d’exploitation",en:"Operating grants",prefixes:["71"],side:"CREDIT"},
 {code:"RG",fr:"Autres produits et transferts de charges",en:"Other income and expense transfers",prefixes:["706","707","708","72","73","75","77","78"],side:"CREDIT"},
 {code:"RH",fr:"Reprises de provisions, dépréciations, subventions et autres reprises",en:"Reversals of provisions, impairments, grants and other reversals",prefixes:["79"],side:"CREDIT"},
 {code:"TA",fr:"Achats de biens et services liés à l’activité",en:"Activity-related goods and services",prefixes:["601"],side:"DEBIT"},
 {code:"TB",fr:"Variation de stocks des achats de biens et services liés à l’activité",en:"Change in activity-related inventories",prefixes:["6031"],side:"DEBIT"},
 {code:"TC",fr:"Achats de marchandises et matières premières",en:"Purchases of merchandise and raw materials",prefixes:["602"],side:"DEBIT"},
 {code:"TD",fr:"Autres achats",en:"Other purchases",prefixes:["604","605","606","608"],side:"DEBIT"},
 {code:"TE",fr:"Variation de stocks de marchandises, de matières premières et autres",en:"Change in merchandise, raw materials and other inventories",prefixes:["6032","6033","6034","6035"],side:"DEBIT"},
 {code:"TF",fr:"Transports",en:"Transport",prefixes:["61"],side:"DEBIT"},
 {code:"TG",fr:"Services extérieurs",en:"External services",prefixes:["62","63"],side:"DEBIT"},
 {code:"TH",fr:"Impôts et taxes",en:"Taxes and duties",prefixes:["64"],side:"DEBIT"},
 {code:"TI",fr:"Autres charges",en:"Other expenses",prefixes:["65"],side:"DEBIT"},
 {code:"TJ",fr:"Charges de personnel",en:"Personnel expenses",prefixes:["66"],side:"DEBIT"},
 {code:"TK",fr:"Frais financiers et charges assimilées",en:"Finance expenses and related charges",prefixes:["67"],side:"DEBIT"},
 {code:"TL",fr:"Dotations aux amortissements, aux provisions, aux dépréciations et autres",en:"Depreciation, provisions, impairments and other charges",prefixes:["68","69"],side:"DEBIT"},
 {code:"TM",fr:"Produits H.A.O.",en:"Income outside ordinary activities",prefixes:["82","84","86","88"],side:"CREDIT"},
 {code:"TN",fr:"Charges H.A.O.",en:"Expenses outside ordinary activities",prefixes:["81","83","85","87"],side:"DEBIT"},
] as const;
type Ref=typeof ASSOCIATION_RESULT_ROWS[number]["code"];
type Preview=ReturnType<typeof buildSycebnlReclassificationPreview>;
const zero=()=>BigInt(0);
function read(value:string|undefined){
 if(value===undefined||!/^\d{1,30}\.\d{6}$/.test(value))throw Error("SYCEBNL_RESULT_MOVEMENTS_REQUIRED");
 return BigInt(value.replace(".",""));
}
function money(v:bigint){const n=v<zero()?-v:v;return (v<zero()?"-":"")+String(n/BigInt(1000000))+"."+String(n%BigInt(1000000)).padStart(6,"0");}
export function associationResultRowForCode(code:string){
 return ASSOCIATION_RESULT_ROWS.find(row=>row.prefixes.some(prefix=>code.startsWith(prefix)));
}
export function buildAssociationResultReview(preview:Preview){
 const groups=new Map<string,{amounts:Map<Ref,bigint>;unassigned:number;unmapped:number;unassignedDebit:bigint;unassignedCredit:bigint;unmappedDebit:bigint;unmappedCredit:bigint}>();
 for(const line of preview.lines){
  const debit=read(line.resultDebit),credit=read(line.resultCredit);
  if(debit>read(line.debit)||credit>read(line.credit))throw Error("SYCEBNL_RESULT_MOVEMENT_SUBSET_INVALID");
  const g=groups.get(line.currency)??{amounts:new Map<Ref,bigint>(),unassigned:0,unmapped:0,unassignedDebit:zero(),unassignedCredit:zero(),unmappedDebit:zero(),unmappedCredit:zero()};
  groups.set(line.currency,g);
  if(line.status!=="PROPOSED"){g.unassigned++;g.unassignedDebit+=debit;g.unassignedCredit+=credit;continue;}
  if(/^[1-5]/.test(line.targetCode))continue;
  const ref=associationResultRowForCode(line.targetCode);
  if(!ref){g.unmapped++;g.unmappedDebit+=debit;g.unmappedCredit+=credit;continue;}
  g.amounts.set(ref.code,(g.amounts.get(ref.code)??zero())+(ref.side==="CREDIT"?credit-debit:debit-credit));
 }
 return {kind:"ASSOCIATION_RESULT_REVIEW" as const,postable:false as const,regulatory:false as const,reference:preview.reference,revision:preview.revision,sourcePages:[347,396],sourceAmbiguity:"XA_RA_RG_EXCLUDES_RH" as const,
  currencies:[...groups].map(([currency,g])=>{
   const get=(ref:Ref)=>g.amounts.get(ref)??zero();
   const sum=(refs:readonly Ref[])=>refs.reduce((total,ref)=>total+get(ref),zero());
   const xa=sum(["RA","RB","RC","RD","RE","RF","RG"]),rh=get("RH");
   const xb=sum(["TA","TB","TC","TD","TE","TF","TG","TH","TI","TJ","TK","TL"]);
   const xc=xa-xb,xd=get("TM")-get("TN");
   return {currency,rows:ASSOCIATION_RESULT_ROWS.map(row=>({...row,amount:money(get(row.code))})),
    totals:{XA:money(xa),XB:money(xb),XC:money(xc),XD:money(xd),XE:money(xc+xd),XAIncludingRH:money(xa+rh),XCIncludingRH:money(xc+rh),XEIncludingRH:money(xc+xd+rh)},
    unassignedCount:g.unassigned,unmappedCount:g.unmapped,unassignedDebit:money(g.unassignedDebit),unassignedCredit:money(g.unassignedCredit),unmappedDebit:money(g.unmappedDebit),unmappedCredit:money(g.unmappedCredit),
    mappingComplete:g.unassigned===0&&g.unmapped===0,formulaDivergence:rh!==zero()};
  })};
}

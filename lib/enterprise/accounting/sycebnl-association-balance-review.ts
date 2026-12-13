import type {buildSycebnlReclassificationPreview} from "@/lib/enterprise/accounting/sycebnl-reclassification-preview";
type Preview=ReturnType<typeof buildSycebnlReclassificationPreview>;
type BalanceRow={code:string;fr:string;en:string;gross:readonly string[];deduction?:readonly string[];except?:readonly string[];deductionExcept?:readonly string[];credit?:true};
const asset=(code:string,fr:string,en:string,gross:string[],deduction:string[]=[],except:string[]=[],deductionExcept:string[]=[]):BalanceRow=>({code,fr,en,gross,deduction,except,deductionExcept});
const liability=(code:string,fr:string,en:string,gross:string[],except:string[]=[]):BalanceRow=>({code,fr,en,gross,except,credit:true});
// JO pp.346,395. Shared depreciation suffix "p" requires an allocation;
// do not allocate it by guess. AG deduction is illegible in supplied scan.
export const ASSOCIATION_BALANCE_ROWS:readonly BalanceRow[]=[
 asset("AB","Immobilisations incorporelles destinées à la vente / usufruit","Intangibles held for sale / usufruct",["201"],["280","2901"]),
 asset("AC","Immobilisations corporelles et financières destinées à la vente","Tangible and financial assets held for sale",["202","203","204","205"],["2902"]),
 asset("AE","Brevets, licences, logiciels et droits similaires","Patents, licences, software and similar rights",["212","213","214","2193"],["2812","2813","2814","2912","2913","2914"]),
 asset("AF","Autres immobilisations incorporelles","Other intangible assets",["218","2198"],["2818","2918"]),
 asset("AG","Avances et acomptes sur immobilisations incorporelles","Advances on intangible assets",["251"]),
 asset("AI","Terrains","Land",["22"],["282","292"]),
 asset("AJ","Bâtiments","Buildings",["231","232","233","2391","2392","2393","2396"],["2831","2832","2833","2931","2932","2933"]),
 asset("AK","Aménagements, agencements et installations","Fixtures and installations",["234","235","238","2394","2395","2398"],["2834","2835","2838","2934","2935","2938"]),
 asset("AL","Matériel, mobilier et actifs biologiques","Equipment, furniture and biological assets",["24"],["284","294"],["245","2495"],["2845","2945","2949"]),
 asset("AM","Matériel de transport","Transport equipment",["245","2495"],["2845","2945"]),
 asset("AN","Avances et acomptes sur immobilisations corporelles","Advances on tangible assets",["252"],["2952"]),
 asset("AX","Titres de participation","Equity investments",["26"],["296"]),
 asset("AY","Autres immobilisations financières","Other financial assets",["27"],["297"]),
 asset("BA","Actif circulant HAO","Non-ordinary current assets",["485","4865"],["498"]),
 asset("BB","Stocks et encours","Inventories and work in progress",["31","32","33","34","36","37","38"],["39"]),
 asset("BC","Fournisseurs débiteurs","Supplier debit balances",["409"],["490"]),
 asset("BD","Adhérents, clients-usagers","Members, customers and users",["41"],["491"],["419"]),
 asset("BE","Autres créances","Other receivables",[],["492","493","494","497"]),
 asset("BU","Titres de placement","Marketable securities",["50"],["590"]),
 asset("BV","Valeurs à encaisser","Collections in transit",["51"],["591"]),
 asset("BW","Banques, établissements financiers, caisses et assimilés","Banks, financial institutions and cash",["55","57"],["592","593","595"]),
 asset("BY","Écart de conversion-actif","Translation difference — asset",["478"]),
 liability("CA","Dotation non consomptible sans droit de reprise","Non-consumable endowment without return right",["101"]),
 liability("CB","Dotation non consomptible avec droit de reprise","Non-consumable endowment with return right",["102"]),
 liability("CC","Droit d’entrée","Entrance fees",["103"]),
 liability("CD","Dotation consomptible","Consumable endowment",["104"]),
 liability("CE","Écarts de réévaluation","Revaluation differences",["106"]),
 liability("CF","Réserves","Reserves",["11"]),
 liability("CG","Report à nouveau","Retained surplus or deficit",["12"]),
 liability("CH","Résultat net de l’exercice inscrit au compte 13","Net result recorded in account 13",["13"]),
 liability("CI","Subventions d’investissement","Investment grants",["14"]),
 liability("CJ","Provisions réglementées","Regulated provisions",["15"]),
 liability("CW","Fonds affectés et provenant de dons et legs d’immobilisations","Restricted funds and gifts and legacies of fixed assets",["16"]),
 liability("CX","Fonds reportés","Deferred funds",["17"]),
 liability("DA","Emprunts et dettes financières","Borrowings and financial debt",["181","182","183","185","186","188"]),
 liability("DB","Dettes de location-acquisition","Lease acquisition liabilities",["187"]),
 liability("DC","Provisions pour risques et charges","Provisions for risks and charges",["19"]),
 liability("DF","Dettes circulantes HAO","Non-ordinary current liabilities",["481","484","4861","488","4998"]),
 liability("DG","Adhérents, clients-usagers créditeurs","Member and customer credit balances",["419"]),
 liability("DH","Fournisseurs","Suppliers",["40"],["409"]),
 liability("DI","Autres dettes","Other liabilities",["499","599"],["4998"]),
 liability("DW","Banques, établissements financiers et crédits de trésorerie","Bank and treasury debt",["56"]),
 liability("DY","Écart de conversion-passif","Translation difference — liability",["479"]),
];
const match=(code:string,prefixes:readonly string[]=[])=>(prefixes.some(prefix=>code.startsWith(prefix)));
export function associationBalanceDestination(code:string,balance:bigint){
 if(match(code,["2919","2939","2949","2951"]))return null;
 if(match(code,["42","43","44","45","47"])&&!match(code,["478","479"]))return {row:balance>=BigInt(0)?"BE":"DI",kind:"GROSS" as const};
 if(match(code,["52","53"]))return {row:balance>=BigInt(0)?"BW":"DW",kind:"GROSS" as const};
 const matches=ASSOCIATION_BALANCE_ROWS.flatMap(row=>[
  ...(match(code,row.gross)&&!match(code,row.except)?[{row:row.code,kind:"GROSS" as const}]:[]),
  ...(match(code,row.deduction)&&!match(code,row.deductionExcept)?[{row:row.code,kind:"DEDUCTION" as const}]:[]),
 ]);
 return matches.length===1?matches[0]:null;
}
const zero=()=>BigInt(0);
function read(value:string){if(!/^-?\d{1,30}\.\d{6}$/.test(value))throw Error("SYCEBNL_BALANCE_AMOUNT_INVALID");return BigInt(value.replace(".",""));}
function money(v:bigint){const n=v<zero()?-v:v;return (v<zero()?"-":"")+String(n/BigInt(1000000))+"."+String(n%BigInt(1000000)).padStart(6,"0");}
function calculateSnapshot(lines:Preview["lines"],field:"opening"|"closing"){
 const values=new Map(ASSOCIATION_BALANCE_ROWS.map(row=>[row.code,{gross:zero(),deduction:zero()}]));
 const unresolved:{accountId:string;sourceCode:string;targetCode:string;amount:string;reason:string}[]=[];
 let sourceBalance=zero(),unresolvedBalance=zero(),unclosedResult=zero();
 for(const line of lines){
  const balance=read(line[field]);sourceBalance+=balance;
  if(balance===zero())continue;
  const target=line.status==="PROPOSED"?line.targetCode:"";
  if(target&&/^[678]/.test(target)){unclosedResult-=balance;continue;}
  const dest=target?associationBalanceDestination(target,balance):null;
  if(!dest){unresolvedBalance+=balance;unresolved.push({accountId:line.accountId,sourceCode:line.code,targetCode:target,amount:money(balance),reason:target?"UNRESOLVED_CORRESPONDENCE":"UNASSIGNED"});continue;}
  const row=ASSOCIATION_BALANCE_ROWS.find(row=>row.code===dest.row)!;
  const v=values.get(row.code)!;
  if(dest.kind==="DEDUCTION")v.deduction-=balance;
  else v.gross+=row.credit?-balance:balance;
 }
 const rows=ASSOCIATION_BALANCE_ROWS.map(row=>{const v=values.get(row.code)!;return {code:row.code,fr:row.fr,en:row.en,side:row.credit?"LIABILITY":"ASSET",gross:money(v.gross),deduction:money(v.deduction),net:money(v.gross-v.deduction)};});
 const sum=(codes:readonly string[])=>codes.reduce((v,code)=>{const a=values.get(code)!;return v+a.gross-a.deduction;},zero());
 const aa=sum(["AB","AC"]),ad=sum(["AE","AF","AG"]),ah=sum(["AI","AJ","AK","AL","AM","AN"]),ao=sum(["AX","AY"]),az=aa+ad+ah+ao,bt=sum(["BA","BB","BC","BD","BE"]),bx=sum(["BU","BV","BW"]),bz=az+bt+bx+sum(["BY"]);
 const ck=sum(["CA","CB","CC","CD","CE","CF","CG","CH","CI","CJ"]),cy=sum(["CW","CX"]),cz=ck+cy,dd=sum(["DA","DB","DC"]),de=cz+dd,dv=sum(["DF","DG","DH","DI"]),dx=sum(["DW"]),dz=de+dv+dx+sum(["DY"]);
 return {rows,totals:Object.fromEntries(Object.entries({AA:aa,AD:ad,AH:ah,AO:ao,AZ:az,BT:bt,BX:bx,BZ:bz,CK:ck,CY:cy,CZ:cz,DD:dd,DE:de,DV:dv,DX:dx,DZ:dz}).map(([key,value])=>[key,money(value)])),
  sourceBalance:money(sourceBalance),unresolvedBalance:money(unresolvedBalance),unclosedResult:money(unclosedResult),difference:money(bz-dz),
  reconciliationDifference:money(bz-dz-unclosedResult+unresolvedBalance-sourceBalance),unresolved,
  balancedMapped:sourceBalance===zero()&&bz===dz&&unresolved.length===0&&unclosedResult===zero(),
  provisionalOnly:true as const};
}
export function buildAssociationBalanceReview(preview:Preview){
 const currencies=[...new Set(preview.lines.map(line=>line.currency))].map(currency=>{
  const rows=preview.lines.filter(line=>line.currency===currency);
  return {currency,opening:calculateSnapshot(rows,"opening"),closing:calculateSnapshot(rows,"closing")};
 });
 return {kind:"ASSOCIATION_BALANCE_REVIEW" as const,reference:preview.reference,revision:preview.revision,sourcePages:[346,395],postable:false as const,regulatory:false as const,currencies,
  limitations:["SHARED_DEPRECIATION_ALLOCATION_REQUIRED","AG_DEDUCTION_SCAN_UNCLEAR","NO_COUNTERPARTY_NETTING_CERTIFICATION","OPENING_NOT_PRIOR_YEAR","ACCOUNT_13_NOT_AUTOMATICALLY_RESTATED"] as const};
}

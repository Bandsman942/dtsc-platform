// Source: JO OHADA SYCEBNL, pp. 434–435. Worksheet, not a statutory report.
// Inputs are manually classified, not an extract of the enterprise ledger.
export const SMT_INPUT_ROWS = [
 {code:"GA",fr:"Immobilisations",en:"Fixed assets",signed:false},
 {code:"GB",fr:"Stocks",en:"Inventory",signed:false},
 {code:"GC",fr:"Adhérents, clients-usagers et autres débiteurs",en:"Members, service users and other debtors",signed:false},
 {code:"GD",fr:"Caisse",en:"Cash",signed:false},
 {code:"GE",fr:"Banque (en + ou en -)",en:"Bank (positive or negative)",signed:true},
 {code:"HA",fr:"Dotations",en:"Endowments",signed:false},
 {code:"HC",fr:"Autres fonds propres",en:"Other equity funds",signed:true},
 {code:"HD",fr:"Fournisseurs et autres créditeurs",en:"Suppliers and other creditors",signed:false},
 {code:"KA",fr:"Revenus encaissés",en:"Income received",signed:false},
 {code:"KB",fr:"Autres recettes sur activités",en:"Other activity receipts",signed:false},
 {code:"JA",fr:"Dépenses sur achats",en:"Purchase expenditure",signed:false},
 {code:"JB",fr:"Dépenses sur loyers",en:"Rent expenditure",signed:false},
 {code:"JC",fr:"Dépenses sur salaires",en:"Salary expenditure",signed:false},
 {code:"JD",fr:"Dépenses sur impôts et taxes",en:"Tax expenditure",signed:false},
 {code:"JE",fr:"Charges d'intérêts",en:"Interest expense",signed:false},
 {code:"JF",fr:"Autres dépenses sur activités",en:"Other activity expenditure",signed:false},
 {code:"VA",fr:"Variation des stocks sur les achats [N - (N-1)]",en:"Change in purchased inventory [N - (N-1)]",signed:true},
 {code:"VB",fr:"Variation des créances [N - (N-1)]",en:"Change in receivables [N - (N-1)]",signed:true},
 {code:"VC",fr:"Variation des dettes d'exploitation [N - (N-1)] (avant soustraction)",en:"Change in operating payables [N - (N-1)] (before subtraction)",signed:true},
 {code:"JG",fr:"Dotations aux amortissements",en:"Depreciation expense",signed:false},
] as const;
export type SmtInputCode = typeof SMT_INPUT_ROWS[number]["code"];
export type SmtAmounts = Record<SmtInputCode,string>;
type Period = {year:number;amounts:SmtAmounts};
export const SMT_BALANCE_ROWS = ["GA","GB","GC","GD","GE","GZ","HA","HB","HC","HD","HZ"] as const;
export const SMT_RESULT_ROWS = ["KA","KB","KX","JA","JB","JC","JD","JE","JF","JX","KZ","VA","VB","VC","JG","KZC"] as const;
export const SMT_NOTES = [
 {number:1,fr:"Acquisition et suivi du matériel, du mobilier et des cautions",en:"Equipment, furniture and deposits acquisition and tracking"},
 {number:2,fr:"État des stocks",en:"Inventory statement"},
 {number:3,fr:"État des créances et des dettes non échues",en:"Receivables and liabilities not yet due"},
 {number:5,fr:"Dotations",en:"Endowments"},
 {number:4,fr:"Journal unique de trésorerie",en:"Single cash journal"},
] as const;
function parse(value:unknown,signed:boolean):bigint {
 if(typeof value!=="string"||!/^(-?)(0|[1-9][0-9]{0,17})(\.[0-9]{1,2})?$/.test(value)||(!signed&&value.startsWith("-"))) throw new Error("SMT_AMOUNT_INVALID");
 const negative=value.startsWith("-");
 const [whole,fraction=""]= (negative?value.slice(1):value).split(".");
 const amount=BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
 return negative?-amount:amount;
}
function format(value:bigint){
 const absolute=value<BigInt(0)?-value:value;
 return (value<BigInt(0)?"-":"")+String(absolute/BigInt(100))+"."+String(absolute%BigInt(100)).padStart(2,"0");
}
function calculatePeriod(period:Period){
 if(!Number.isSafeInteger(period.year)||period.year<1||period.year>9999)throw new Error("SMT_YEAR_INVALID");
 const values=Object.fromEntries(SMT_INPUT_ROWS.map(row=>[row.code,parse(period.amounts[row.code],row.signed)])) as Record<SmtInputCode,bigint>;
 const v=values;
 const KX=v.KA+v.KB, JX=v.JA+v.JB+v.JC+v.JD+v.JE+v.JF;
 const KZ=KX-JX, KZC=KZ+v.VA+v.VB-v.VC-v.JG;
 const GZ=v.GA+v.GB+v.GC+v.GD+v.GE, HZ=v.HA+KZC+v.HC+v.HD;
 const rows={...v,KX,JX,KZ,KZC,HB:KZC,GZ,HZ};
 return {year:period.year,rows:Object.fromEntries(Object.entries(rows).map(([code,value])=>[code,format(value)])) as Record<keyof typeof rows,string>,
  balanced:GZ===HZ,difference:format(GZ-HZ)};
}
export function calculateSycebnlSmtWorksheet(input:{currency:string;current:Period;previous:Period}){
 if(!/^[A-Z]{3}$/.test(input.currency)||input.previous.year!==input.current.year-1)throw new Error("SMT_PERIOD_OR_CURRENCY_INVALID");
 const current=calculatePeriod(input.current),previous=calculatePeriod(input.previous);
 return {kind:"SMT_WORKSHEET_ONLY" as const,regulatory:false as const,postable:false as const,
  currency:input.currency,sourcePages:[434,435] as const,current,previous,balanced:current.balanced&&previous.balanced,
  noteStatus:"MANUAL_REVIEW_REQUIRED" as const};
}
export const NORMAL_STATEMENT_REQUIREMENTS = {
 ASSOCIATION:["BALANCE_SHEET","INCOME_STATEMENT","CASH_FLOW_STATEMENT","NOTES"],
 DEVELOPMENT_PROJECT:["USES_AND_RESOURCES","BUDGET_EXECUTION","CASH_RECONCILIATION","BALANCE_SHEET","OPERATING_STATEMENT","NOTES"],
} as const;

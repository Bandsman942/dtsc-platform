import {z} from "zod";
export const radarRules=[
 ["CASH_PENDING_QUALIFICATION","Écarts de caisse à qualifier","Cash discrepancies to qualify"],
 ["OVERDUE_RECEIVABLES","Créances échues","Overdue receivables"],
 ["OVERDUE_TASKS","Tâches en retard","Overdue tasks"],
 ["BUDGET_NEGATIVE_AVAILABLE","Budgets à disponibilité négative","Budgets with negative availability"],
 ["STOCK_PHYSICAL_LOW","Stocks physiques sous seuil","Physical stock below threshold"],
] as const;
export type RadarRule=typeof radarRules[number][0];
const decimal=z.string().max(80).regex(/^-?\d+(?:\.\d+)?$/);
const short=z.string().max(512);
const common=z.object({reference:short});
const radarRows={
 CASH_PENDING_QUALIFICATION:common.extend({amount:decimal,currencyCode:z.string().regex(/^[A-Z]{3}$/),status:short,direction:z.enum(["SHORTAGE","SURPLUS"]),createdAt:z.iso.datetime()}),
 OVERDUE_RECEIVABLES:common.extend({amount:decimal,currencyCode:z.string().regex(/^[A-Z]{3}$/),dueDate:z.iso.datetime().nullable()}),
 OVERDUE_TASKS:common.extend({title:short,priority:short,status:short,dueAt:z.iso.datetime().nullable()}),
 BUDGET_NEGATIVE_AVAILABLE:common.extend({currencyCode:z.string().regex(/^[A-Z]{3}$/),scenarioCode:short,versionNumber:z.number().int().nonnegative(),planned:decimal,committedRemaining:decimal,actual:decimal,available:decimal}),
 STOCK_PHYSICAL_LOW:common.extend({catalogCode:short,title:short,unitCode:short,quantityOnHand:decimal,minimumQuantity:decimal}),
};
export const radarSettingsView=z.object({enabled:z.boolean(),available:z.boolean(),canManageSettings:z.boolean(),mode:z.literal("ON_DEMAND")});
const header=z.object({rule:z.string(),asOf:z.iso.datetime(),total:z.number().int().nonnegative(),truncated:z.boolean(),scope:short,source:short,timeBasis:short,businessRecordsChanged:z.literal(false),items:z.array(z.unknown()).max(25),totalsByCurrency:z.array(z.object({currencyCode:z.string().regex(/^[A-Z]{3}$/),amount:decimal.nullable(),count:z.number().int().nonnegative()})).max(100).optional()});
export function radarView(rule:RadarRule,input:unknown){
 const base=header.safeParse(input);
 if(!base.success||base.data.rule!==rule||base.data.total<base.data.items.length||base.data.truncated!==(base.data.total>base.data.items.length))return null;
 const rows=z.array(radarRows[rule]).safeParse(base.data.items);
 if(!rows.success)return null;
 const meta=base.data;
 return {...meta,items:rows.data as Array<Record<string,string|number|null>>};
}

import {randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertFundingScheduleAccess,scheduleWritable} from "@/lib/enterprise/ngo/funding-tranches";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {requireInventoryQuantity} from "@/lib/enterprise/inventory/quantity-policy";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {applyStockMovementTx} from "@/lib/enterprise/inventory/service";
const id=z.string().trim().min(1).max(191);
export const inKindCreateSchema=z.object({
 action:z.literal("REQUEST_IN_KIND_RECEIPT"),balanceId:id.optional(),newLotId:id.optional(),newPosition:z.object({inventoryItemId:id,warehouseId:id}).strict().optional(),quantity:z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/),
 deliveryReference:z.string().trim().min(3).max(160),estimatedValue:z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/).nullable(),
 valuationBasis:z.string().trim().min(3).max(500).nullable(),idempotencyKey:z.string().uuid(),
}).strict().refine(v=>Number(Boolean(v.balanceId))+Number(Boolean(v.newLotId))+Number(Boolean(v.newPosition))===1,{message:"Select one stock target"}).refine(v=>(v.estimatedValue===null&&v.valuationBasis===null)||(v.estimatedValue!==null&&v.valuationBasis!==null&&new Prisma.Decimal(v.estimatedValue).gt(0)));
export const inKindDecisionSchema=z.object({action:z.literal("DECIDE_IN_KIND_RECEIPT"),receiptId:id,revision:z.number().int().positive(),decision:z.enum(["RECEIVE","REJECT"]),reason:z.string().trim().min(3).max(500)}).strict();
async function context(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,manage:boolean){
 const {contract,canManage}=await assertFundingScheduleAccess(tx,organizationId,userId,contractId,manage);
 const stock=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"});
 const canWrite=canManage&&stock.canRead&&stock.canWrite,canDecide=canManage&&stock.canRead&&stock.canManage;
 if(!stock.canRead||(manage&&!canWrite&&!canDecide))throw new EnterpriseDomainError("NGO_IN_KIND_ACCESS_DENIED",403);
 return {contract,canWrite,canDecide};
}
const positionSelect={id:true,inventoryItemId:true,warehouseId:true,stockLotId:true,storageLocationId:true,inventoryItem:{select:{lotTracking:true,expiryTracking:true,catalogItem:{select:{code:true,name:true,unitOfMeasureId:true,unitOfMeasure:{select:{name:true,decimalScale:true}}}}}},warehouse:{select:{code:true,name:true}},storageLocation:{select:{code:true}},stockLot:{select:{lotNumber:true,expiryDate:true,storageLocationId:true}}} satisfies Prisma.EnterpriseInventoryBalanceSelect;
function positions(organizationId:string,search:string):Prisma.EnterpriseInventoryBalanceWhereInput{
 return {organizationId,inventoryItem:{status:"ACTIVE",archivedAt:null,catalogItem:{trackInventory:true,archivedAt:null,...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{})}},warehouse:{status:"ACTIVE",archivedAt:null},AND:[{OR:[{stockLotId:null},{stockLot:{status:"AVAILABLE",archivedAt:null,recallReference:null}}]},{OR:[{storageLocationId:null},{storageLocation:{status:"ACTIVE",archivedAt:null}}]}]};
}
const firstLotSelect={id:true,inventoryItemId:true,warehouseId:true,storageLocationId:true,lotNumber:true,expiryDate:true,inventoryItem:{select:{lotTracking:true,expiryTracking:true,catalogItem:{select:{code:true,name:true,unitOfMeasureId:true,unitOfMeasure:{select:{name:true,decimalScale:true}}}}}},storageLocation:{select:{code:true,warehouseId:true}}} satisfies Prisma.EnterpriseStockLotSelect;
function firstLotScope(organizationId:string,search:string):Prisma.EnterpriseStockLotWhereInput {
 return {organizationId,status:"AVAILABLE",archivedAt:null,recallReference:null,
  inventoryItem:{status:"ACTIVE",archivedAt:null,catalogItem:{trackInventory:true,archivedAt:null,...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{})}},
  OR:[{storageLocationId:null},{storageLocation:{status:"ACTIVE",archivedAt:null}}]};
}
async function validateFirstLot(tx:Prisma.TransactionClient,organizationId:string,lotId:string,quantity:Prisma.Decimal,requireNew:boolean){
 const lot=await tx.enterpriseStockLot.findFirst({where:{...firstLotScope(organizationId,""),id:lotId},select:firstLotSelect});
 if(!lot)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 const warehouse=await tx.enterpriseWarehouse.findFirst({where:{organizationId,id:lot.warehouseId,status:"ACTIVE",archivedAt:null},select:{id:true}});
 if(!warehouse||(lot.storageLocation&&lot.storageLocation.warehouseId!==lot.warehouseId)||(lot.inventoryItem.expiryTracking&&!lot.expiryDate))throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 requireInventoryQuantity(quantity,lot.inventoryItem.catalogItem.unitOfMeasure.decimalScale,{positive:true});
 if(lot.expiryDate){const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);if(formatEnterpriseBusinessDate(lot.expiryDate,"UTC")<formatEnterpriseBusinessDate(new Date(),timezone))throw new EnterpriseDomainError("STOCK_LOT_EXPIRED",409);}
 if(await tx.enterpriseStockLot.count({where:{organizationId,inventoryItemId:lot.inventoryItemId,lotNumber:lot.lotNumber,recallReference:{not:null}}}))throw new EnterpriseDomainError("STOCK_LOT_RECALLED",409);
 if(requireNew&&await tx.enterpriseInventoryBalance.count({where:{organizationId,stockLotId:lot.id}}))throw new EnterpriseDomainError("NGO_IN_KIND_POSITION_ALREADY_EXISTS",409);
 return {id:null,inventoryItemId:lot.inventoryItemId,warehouseId:lot.warehouseId,storageLocationId:lot.storageLocationId,stockLotId:lot.id,inventoryItem:lot.inventoryItem};
}
export async function listFirstInKindLots(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,page:number,search:string){
 const ctx=await context(tx,organizationId,userId,contractId,false);
 if(!ctx.canWrite||!scheduleWritable(ctx.contract.status))return {items:[],pagination:pagination(page,0)};
 const warehouses=await tx.enterpriseWarehouse.findMany({where:{organizationId,status:"ACTIVE",archivedAt:null},select:{id:true,code:true,name:true}});
 const byWarehouse=new Map(warehouses.map(row=>[row.id,row]));
 const where:Prisma.EnterpriseStockLotWhereInput={...firstLotScope(organizationId,search),warehouseId:{in:warehouses.map(row=>row.id)},balances:{none:{organizationId}}};
 const [rows,total]=await Promise.all([tx.enterpriseStockLot.findMany({where,select:firstLotSelect,orderBy:{id:"asc"},skip:(page-1)*20,take:20}),tx.enterpriseStockLot.count({where})]);
 return {items:rows.map(lot=>({id:lot.id,inventoryItem:lot.inventoryItem,warehouse:byWarehouse.get(lot.warehouseId)!,storageLocation:lot.storageLocation,stockLot:{lotNumber:lot.lotNumber,expiryDate:lot.expiryDate},firstLot:true})),pagination:pagination(page,total)};
}
const firstItemSelect={id:true,lotTracking:true,expiryTracking:true,catalogItem:{select:{code:true,name:true,unitOfMeasureId:true,unitOfMeasure:{select:{name:true,decimalScale:true}}}}} satisfies Prisma.EnterpriseInventoryItemSelect;
function untrackedItems(organizationId:string,search:string):Prisma.EnterpriseInventoryItemWhereInput{
 return {organizationId,status:"ACTIVE",archivedAt:null,lotTracking:false,expiryTracking:false,catalogItem:{trackInventory:true,archivedAt:null,...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{})}};
}
async function validateNewPosition(tx:Prisma.TransactionClient,organizationId:string,inventoryItemId:string,warehouseId:string,quantity:Prisma.Decimal,requireNew:boolean){
 const [inventoryItem,warehouse]=await Promise.all([
  tx.enterpriseInventoryItem.findFirst({where:{...untrackedItems(organizationId,""),id:inventoryItemId},select:firstItemSelect}),
  tx.enterpriseWarehouse.findFirst({where:{organizationId,id:warehouseId,status:"ACTIVE",archivedAt:null},select:{id:true}}),
 ]);
 if(!inventoryItem||!warehouse)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 requireInventoryQuantity(quantity,inventoryItem.catalogItem.unitOfMeasure.decimalScale,{positive:true});
 if(requireNew&&await tx.enterpriseInventoryBalance.count({where:{organizationId,inventoryItemId,warehouseId,storageLocationId:null,stockLotId:null}}))throw new EnterpriseDomainError("NGO_IN_KIND_POSITION_ALREADY_EXISTS",409);
 return {id:null,inventoryItemId,warehouseId,storageLocationId:null,stockLotId:null,inventoryItem};
}
export async function listFirstInKindWarehouses(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,page:number,search:string){
 const ctx=await context(tx,organizationId,userId,contractId,false);
 if(!ctx.canWrite||!scheduleWritable(ctx.contract.status))return {items:[],pagination:pagination(page,0)};
 const where:Prisma.EnterpriseWarehouseWhereInput={organizationId,status:"ACTIVE",archivedAt:null,...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{})};
 const [items,total]=await Promise.all([tx.enterpriseWarehouse.findMany({where,select:{id:true,code:true,name:true},orderBy:{id:"asc"},skip:(page-1)*20,take:20}),tx.enterpriseWarehouse.count({where})]);
 return {items,pagination:pagination(page,total)};
}
export async function listFirstInKindItems(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,warehouseId:string,page:number,search:string){
 const ctx=await context(tx,organizationId,userId,contractId,false);
 if(!ctx.canWrite||!scheduleWritable(ctx.contract.status))return {items:[],pagination:pagination(page,0)};
 const warehouse=await tx.enterpriseWarehouse.findFirst({where:{organizationId,id:warehouseId,status:"ACTIVE",archivedAt:null},select:{id:true,code:true,name:true}});
 if(!warehouse)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 const where:Prisma.EnterpriseInventoryItemWhereInput={...untrackedItems(organizationId,search),balances:{none:{organizationId,warehouseId,storageLocationId:null,stockLotId:null}}};
 const [rows,total]=await Promise.all([tx.enterpriseInventoryItem.findMany({where,select:firstItemSelect,orderBy:{id:"asc"},skip:(page-1)*20,take:20}),tx.enterpriseInventoryItem.count({where})]);
 return {items:rows.map(inventoryItem=>({id:inventoryItem.id,inventoryItem,warehouse,storageLocation:null,stockLot:null,newPosition:{inventoryItemId:inventoryItem.id,warehouseId}})),pagination:pagination(page,total)};
}
async function validatePosition(tx:Prisma.TransactionClient,organizationId:string,balanceId:string,quantity:Prisma.Decimal){
 const row=await tx.enterpriseInventoryBalance.findFirst({where:{...positions(organizationId,""),id:balanceId},select:positionSelect});
 if(!row)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 requireInventoryQuantity(quantity,row.inventoryItem.catalogItem.unitOfMeasure.decimalScale,{positive:true});
 const lot=row.stockLot;
 if((row.inventoryItem.lotTracking&&!lot)||(row.inventoryItem.expiryTracking&&!lot?.expiryDate)||(lot?.storageLocationId&&lot.storageLocationId!==row.storageLocationId))throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 if(lot?.expiryDate){const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);if(formatEnterpriseBusinessDate(lot.expiryDate,"UTC")<formatEnterpriseBusinessDate(new Date(),timezone))throw new EnterpriseDomainError("STOCK_LOT_EXPIRED",409);}
 if(lot&&await tx.enterpriseStockLot.count({where:{organizationId,inventoryItemId:row.inventoryItemId,lotNumber:lot.lotNumber,recallReference:{not:null}}}))throw new EnterpriseDomainError("STOCK_LOT_RECALLED",409);
 return row;
}
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
export async function listInKindReceipts(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,page:number,search:string,candidates:boolean){
 const ctx=await context(tx,organizationId,userId,contractId,false),active=scheduleWritable(ctx.contract.status);
 if(candidates){
  if(!ctx.canWrite||!active)return {items:[],pagination:pagination(page,0)};
  const where=positions(organizationId,search);
  const [items,total]=await Promise.all([tx.enterpriseInventoryBalance.findMany({where,select:positionSelect,orderBy:{id:"asc"},skip:(page-1)*20,take:20}),tx.enterpriseInventoryBalance.count({where})]);
  return {items,pagination:pagination(page,total)};
 }
 const scope={organizationId,contractId},where={...scope,...(search?{OR:[{reference:{contains:search,mode:"insensitive" as const}},{deliveryReference:{contains:search,mode:"insensitive" as const}}]}:{})};
 const [rows,total,requested,received,rejected,summaryRows]=await Promise.all([
  tx.enterpriseNgoInKindReceipt.findMany({where,select:{id:true,reference:true,deliveryReference:true,quantity:true,estimatedValue:true,currencyCode:true,valuationBasis:true,status:true,revision:true,createdByUserId:true,decisionReason:true,stockMovementId:true,inventoryItem:{select:{catalogItem:{select:{code:true,name:true,unitOfMeasure:{select:{name:true}}}}}},warehouse:{select:{code:true,name:true}},stockLot:{select:{lotNumber:true}}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoInKindReceipt.count({where}),tx.enterpriseNgoInKindReceipt.count({where:{...scope,status:"REQUESTED"}}),tx.enterpriseNgoInKindReceipt.count({where:{...scope,status:"RECEIVED"}}),tx.enterpriseNgoInKindReceipt.count({where:{...scope,status:"REJECTED"}}),
  tx.$queryRaw<{consistent:number;disputed:number;estimated:number;unestimated:number;otherCurrency:number;estimateTotal:Prisma.Decimal}[]>(Prisma.sql`
   WITH scoped AS (
    SELECT r."estimatedValue",r."currencyCode",
     (m."id" IS NOT NULL AND m."movementType"='NGO_IN_KIND_RECEIPT' AND m."direction"='IN'
      AND m."sourceEntityType"='EnterpriseNgoInKindReceipt' AND m."sourceEntityId"=r."id"
      AND m."idempotencyKey"='ngo-in-kind:'||r."id" AND m."inventoryItemId"=r."inventoryItemId"
      AND m."warehouseId"=r."warehouseId" AND m."stockLotId" IS NOT DISTINCT FROM r."stockLotId"
      AND m."storageLocationId" IS NOT DISTINCT FROM r."storageLocationId" AND m."quantity"=r."quantity"
      AND m."createdByUserId"=r."decidedByUserId") AS valid
    FROM "EnterpriseNgoInKindReceipt" r
    LEFT JOIN "EnterpriseStockMovement" m ON m."organizationId"=r."organizationId" AND m."id"=r."stockMovementId"
    WHERE r."organizationId"=${organizationId} AND r."contractId"=${contractId} AND r."status"='RECEIVED'
   )
   SELECT COUNT(*) FILTER(WHERE valid IS TRUE)::int AS consistent,
    COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS disputed,
    COUNT(*) FILTER(WHERE valid IS TRUE AND "estimatedValue" IS NOT NULL)::int AS estimated,
    COUNT(*) FILTER(WHERE valid IS TRUE AND "estimatedValue" IS NULL)::int AS unestimated,
    COUNT(*) FILTER(WHERE valid IS TRUE AND "estimatedValue" IS NOT NULL AND "currencyCode" IS DISTINCT FROM ${ctx.contract.currency}::text)::int AS "otherCurrency",
    COALESCE(SUM("estimatedValue") FILTER(WHERE valid IS TRUE AND "currencyCode"=${ctx.contract.currency}::text),0) AS "estimateTotal"
   FROM scoped
  `),
 ]);
 const summary=summaryRows[0];
 const estimateSummary={consistent:summary.consistent,disputed:summary.disputed,estimated:summary.estimated,unestimated:summary.unestimated,otherCurrency:summary.otherCurrency,estimateTotal:summary.otherCurrency||!summary.estimated?null:summary.estimateTotal.toFixed(2)};
 return {estimateSummary,items:rows.map(({createdByUserId,...row})=>({...row,canDecide:ctx.canDecide&&row.status==="REQUESTED"&&createdByUserId!==userId,canReceive:ctx.canDecide&&active&&row.status==="REQUESTED"&&createdByUserId!==userId})),pagination:pagination(page,total),metrics:{requested,received,rejected},currency:ctx.contract.currency,canWrite:ctx.canWrite&&active,canManage:ctx.canDecide};
}
export async function requestInKindReceipt(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof inKindCreateSchema>){
 const ctx=await context(tx,organizationId,userId,contractId,true);
 if(!ctx.canWrite)throw new EnterpriseDomainError("NGO_IN_KIND_ACCESS_DENIED",403);
 const quantity=new Prisma.Decimal(input.quantity),estimatedValue=input.estimatedValue===null?null:new Prisma.Decimal(input.estimatedValue),currencyCode=estimatedValue?ctx.contract.currency:null;
 if(estimatedValue&&!/^[A-Z]{3}$/.test(currencyCode??""))throw new EnterpriseDomainError("NGO_IN_KIND_ESTIMATE_INVALID",409);
 const prior=await tx.enterpriseNgoInKindReceipt.findUnique({where:{organizationId_idempotencyKey:{organizationId,idempotencyKey:input.idempotencyKey}}});
 if(prior){
  if(prior.contractId!==contractId||prior.createdByUserId!==userId||prior.balanceId!==(input.balanceId??null)||(!input.balanceId&&(prior.stockLotId!==(input.newLotId??null)||(input.newPosition&&(prior.inventoryItemId!==input.newPosition.inventoryItemId||prior.warehouseId!==input.newPosition.warehouseId||prior.storageLocationId!==null))))||!prior.quantity.eq(quantity)||prior.deliveryReference!==input.deliveryReference||prior.valuationBasis!==input.valuationBasis||prior.currencyCode!==currencyCode||(prior.estimatedValue===null?estimatedValue!==null:estimatedValue===null||!prior.estimatedValue.eq(estimatedValue)))throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  return {id:prior.id,idempotent:true};
 }
 if(!scheduleWritable(ctx.contract.status))throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID",409);
 const row=input.balanceId?await validatePosition(tx,organizationId,input.balanceId,quantity):input.newLotId?await validateFirstLot(tx,organizationId,input.newLotId,quantity,true):await validateNewPosition(tx,organizationId,input.newPosition!.inventoryItemId,input.newPosition!.warehouseId,quantity,true);
 const receipt=await tx.enterpriseNgoInKindReceipt.create({data:{organizationId,contractId,balanceId:row.id,inventoryItemId:row.inventoryItemId,warehouseId:row.warehouseId,storageLocationId:row.storageLocationId,stockLotId:row.stockLotId,unitOfMeasureId:row.inventoryItem.catalogItem.unitOfMeasureId,quantity,estimatedValue,currencyCode,valuationBasis:input.valuationBasis,deliveryReference:input.deliveryReference,reference:"DON-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,createdByUserId:userId}});
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoInKindReceipt",entityId:receipt.id,action:"ENTERPRISE_NGO_IN_KIND_REQUESTED",afterJson:{contractId,quantity:quantity.toFixed(),estimatedValue:estimatedValue?.toFixed(2)??null,currencyCode,status:"REQUESTED"}}});
 return {id:receipt.id,idempotent:false};
}
export async function decideInKindReceipt(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof inKindDecisionSchema>){
 const ctx=await context(tx,organizationId,userId,contractId,true);
 if(!ctx.canDecide)throw new EnterpriseDomainError("NGO_IN_KIND_ACCESS_DENIED",403);
 const row=await tx.enterpriseNgoInKindReceipt.findFirst({where:{organizationId,contractId,id:input.receiptId}});
 if(!row||row.status!=="REQUESTED"||row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(row.createdByUserId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
 let movementId:string|null=null;
 if(input.decision==="RECEIVE"){
  if(!scheduleWritable(ctx.contract.status))throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID",409);
  if(row.currencyCode&&row.currencyCode!==ctx.contract.currency)throw new EnterpriseDomainError("NGO_IN_KIND_ESTIMATE_INVALID",409);
  const current=row.balanceId?await validatePosition(tx,organizationId,row.balanceId,row.quantity):row.stockLotId?await validateFirstLot(tx,organizationId,row.stockLotId,row.quantity,false):await validateNewPosition(tx,organizationId,row.inventoryItemId,row.warehouseId,row.quantity,false);
  if(current.inventoryItemId!==row.inventoryItemId||current.warehouseId!==row.warehouseId||current.stockLotId!==row.stockLotId||current.storageLocationId!==row.storageLocationId||current.inventoryItem.catalogItem.unitOfMeasureId!==row.unitOfMeasureId)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
  const result=await applyStockMovementTx(tx,organizationId,userId,{inventoryItemId:row.inventoryItemId,warehouseId:row.warehouseId,storageLocationId:row.storageLocationId,stockLotId:row.stockLotId,quantity:row.quantity,direction:"IN",movementType:"NGO_IN_KIND_RECEIPT",sourceEntityType:"EnterpriseNgoInKindReceipt",sourceEntityId:row.id,idempotencyKey:`ngo-in-kind:${row.id}`,reason:"In-kind donation receipt"},{ngoInKindReceiptId:row.id});
  if(result.idempotent)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  movementId=result.movement.id;
 }
 const status=input.decision==="RECEIVE"?"RECEIVED":"REJECTED";
 const updated=await tx.enterpriseNgoInKindReceipt.updateMany({where:{organizationId,contractId,id:row.id,status:"REQUESTED",revision:row.revision},data:{status,stockMovementId:movementId,decidedAt:new Date(),decidedByUserId:userId,decisionReason:input.reason,revision:{increment:1}}});
 if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoInKindReceipt",entityId:row.id,action:"ENTERPRISE_NGO_IN_KIND_DECIDED",beforeJson:{status:"REQUESTED"},afterJson:{status,movementId,revision:row.revision+1}}});
 return {status,revision:row.revision+1};
}

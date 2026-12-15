import {randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";
import {exactInventoryQuantity,requireInventoryQuantity} from "@/lib/enterprise/inventory/quantity-policy";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
const id=z.string().trim().min(1).max(191);
export const distributionCreateSchema=z.object({action:z.literal("REQUEST_DISTRIBUTION"),enrollmentId:id,balanceId:id,quantity:z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/),idempotencyKey:z.string().uuid()}).strict();
export const distributionDecisionSchema=z.object({action:z.literal("DECIDE_DISTRIBUTION"),distributionId:id,revision:z.number().int().positive(),decision:z.enum(["DISTRIBUTE","REJECT"]),reason:z.string().trim().min(3).max(500)}).strict();
async function access(tx:Prisma.TransactionClient,organizationId:string,userId:string,action:"read"|"write"|"manage"){
 const beneficiary=await assertBeneficiaryAccess(tx,organizationId,userId,action);
 const stock=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"});
 const canWrite=beneficiary.canWrite&&stock.canRead&&stock.canWrite,canManage=beneficiary.canManage&&stock.canRead&&stock.canManage;
 if(!stock.canRead||(action==="write"&&!canWrite)||(action==="manage"&&!canManage))throw new EnterpriseDomainError("NGO_DISTRIBUTION_ACCESS_DENIED",403);
 return {canWrite,canManage};
}
async function enrollment(tx:Prisma.TransactionClient,organizationId:string,enrollmentId:string){
 const row=await tx.enterpriseNgoBeneficiaryEnrollment.findFirst({where:{organizationId,id:enrollmentId},select:{status:true,beneficiary:{select:{status:true,party:{select:{status:true,archivedAt:true}}}},project:{select:{status:true,archivedAt:true,projectType:true}}}});
 if(!row)throw new EnterpriseDomainError("NGO_INTERVENTION_ENROLLMENT_INVALID",404);
 return row.status==="ACTIVE"&&row.beneficiary.status==="ACTIVE"&&row.beneficiary.party.status==="ACTIVE"&&!row.beneficiary.party.archivedAt&&!row.project.archivedAt&&isNonprofitProjectType(row.project.projectType)&&["ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"].includes(row.project.status);
}
const balanceSelect={id:true,inventoryItemId:true,warehouseId:true,storageLocationId:true,stockLotId:true,quantityOnHand:true,quantityReserved:true,inventoryItem:{select:{lotTracking:true,expiryTracking:true,catalogItem:{select:{code:true,name:true,unitOfMeasureId:true,unitOfMeasure:{select:{name:true,decimalScale:true}}}}}},warehouse:{select:{code:true,name:true}},storageLocation:{select:{code:true}},stockLot:{select:{lotNumber:true,expiryDate:true,storageLocationId:true}}} satisfies Prisma.EnterpriseInventoryBalanceSelect;
function stockScope(organizationId:string,search:string):Prisma.EnterpriseInventoryBalanceWhereInput{
 return {organizationId,quantityOnHand:{gt:0},inventoryItem:{status:"ACTIVE",archivedAt:null,catalogItem:{trackInventory:true,archivedAt:null,...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{})}},warehouse:{status:"ACTIVE",archivedAt:null},AND:[{OR:[{stockLotId:null},{stockLot:{status:"AVAILABLE",archivedAt:null,recallReference:null}}]},{OR:[{storageLocationId:null},{storageLocation:{status:"ACTIVE",archivedAt:null}}]}]};
}
async function eligibleBalance(tx:Prisma.TransactionClient,organizationId:string,balanceId:string,quantity:Prisma.Decimal){
 const row=await tx.enterpriseInventoryBalance.findFirst({where:{...stockScope(organizationId,""),id:balanceId},select:balanceSelect});
 if(!row)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 requireInventoryQuantity(quantity,row.inventoryItem.catalogItem.unitOfMeasure.decimalScale,{positive:true});
 const lot=row.stockLot;
 if((row.inventoryItem.lotTracking&&!lot)||(row.inventoryItem.expiryTracking&&!lot?.expiryDate)||(lot?.storageLocationId&&lot.storageLocationId!==row.storageLocationId))throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 if(lot?.expiryDate){const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);if(formatEnterpriseBusinessDate(lot.expiryDate,"UTC")<formatEnterpriseBusinessDate(new Date(),timezone))throw new EnterpriseDomainError("STOCK_LOT_EXPIRED",409);}
 if(lot&&await tx.enterpriseStockLot.count({where:{organizationId,inventoryItemId:row.inventoryItemId,lotNumber:lot.lotNumber,recallReference:{not:null}}}))throw new EnterpriseDomainError("STOCK_LOT_RECALLED",409);
 if(exactInventoryQuantity(row.quantityOnHand).minus(row.quantityReserved).lt(quantity))throw new EnterpriseDomainError("NEGATIVE_STOCK_FORBIDDEN",409);
 return row;
}
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
export async function listDistributions(tx:Prisma.TransactionClient,organizationId:string,userId:string,enrollmentId:string,page:number,search:string,candidates:boolean){
 const rights=await access(tx,organizationId,userId,"read"),active=await enrollment(tx,organizationId,enrollmentId);
 if(candidates){
  if(!rights.canWrite||!active)return {items:[],pagination:pagination(page,0)};
  const where=stockScope(organizationId,search);
  const [items,total]=await Promise.all([tx.enterpriseInventoryBalance.findMany({where,select:balanceSelect,orderBy:[{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseInventoryBalance.count({where})]);
  return {items:items.map(row=>({...row,physicalFree:exactInventoryQuantity(row.quantityOnHand).minus(row.quantityReserved).toFixed()})),pagination:pagination(page,total)};
 }
 const scope={organizationId,enrollmentId},where={...scope,...(search?{reference:{contains:search,mode:"insensitive" as const}}:{})};
 const [rows,total,requested,distributed,rejected]=await Promise.all([
  tx.enterpriseNgoDistribution.findMany({where,select:{id:true,reference:true,status:true,revision:true,quantity:true,createdAt:true,decidedAt:true,createdByUserId:true,decisionReason:true,stockMovementId:true,decidedByUserId:true,inventoryItemId:true,warehouseId:true,storageLocationId:true,stockLotId:true,inventoryItem:{select:{catalogItem:{select:{code:true,name:true,unitOfMeasure:{select:{name:true}}}}}},warehouse:{select:{code:true,name:true}},stockLot:{select:{lotNumber:true}}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoDistribution.count({where}),tx.enterpriseNgoDistribution.count({where:{...scope,status:"REQUESTED"}}),tx.enterpriseNgoDistribution.count({where:{...scope,status:"DISTRIBUTED"}}),tx.enterpriseNgoDistribution.count({where:{...scope,status:"REJECTED"}}),
 ]);
 const movementIds=rows.flatMap(row=>row.stockMovementId?[row.stockMovementId]:[]);
 const movements=movementIds.length?await tx.enterpriseStockMovement.findMany({where:{organizationId,id:{in:movementIds}},select:{id:true,movementType:true,direction:true,sourceEntityType:true,sourceEntityId:true,idempotencyKey:true,inventoryItemId:true,warehouseId:true,storageLocationId:true,stockLotId:true,quantity:true,createdByUserId:true}}):[];
 const byId=new Map(movements.map(row=>[row.id,row]));
 return {items:rows.map(({createdByUserId,decidedByUserId,inventoryItemId,warehouseId,storageLocationId,stockLotId,...row})=>{
  const m=row.stockMovementId?byId.get(row.stockMovementId):undefined;
  const physicalProof=row.status!=="DISTRIBUTED"?"NOT_APPLICABLE":m&&m.movementType==="NGO_DISTRIBUTION_OUT"&&m.direction==="OUT"&&m.sourceEntityType==="EnterpriseNgoDistribution"&&m.sourceEntityId===row.id&&m.idempotencyKey==="ngo-distribution:"+row.id&&m.inventoryItemId===inventoryItemId&&m.warehouseId===warehouseId&&m.storageLocationId===storageLocationId&&m.stockLotId===stockLotId&&m.quantity.eq(row.quantity)&&m.createdByUserId===decidedByUserId?"CONSISTENT":"DISPUTED";
  return {...row,physicalProof,canDecide:rights.canManage&&createdByUserId!==userId&&row.status==="REQUESTED",canDistribute:rights.canManage&&active&&createdByUserId!==userId&&row.status==="REQUESTED"};}),pagination:pagination(page,total),metrics:{requested,distributed,rejected},canWrite:rights.canWrite&&active,canManage:rights.canManage};
}
export async function requestDistribution(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof distributionCreateSchema>){
 await access(tx,organizationId,userId,"write");
 const quantity=new Prisma.Decimal(input.quantity);
 const prior=await tx.enterpriseNgoDistribution.findUnique({where:{organizationId_idempotencyKey:{organizationId,idempotencyKey:input.idempotencyKey}}});
 if(prior){
  if(prior.createdByUserId!==userId||prior.enrollmentId!==input.enrollmentId||prior.balanceId!==input.balanceId||!prior.quantity.eq(quantity))throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  return {id:prior.id,idempotent:true};
 }
 if(!await enrollment(tx,organizationId,input.enrollmentId))throw new EnterpriseDomainError("NGO_INTERVENTION_ENROLLMENT_INVALID",409);
 const balance=await eligibleBalance(tx,organizationId,input.balanceId,quantity);
 const row=await tx.enterpriseNgoDistribution.create({data:{organizationId,enrollmentId:input.enrollmentId,balanceId:balance.id,inventoryItemId:balance.inventoryItemId,warehouseId:balance.warehouseId,storageLocationId:balance.storageLocationId,stockLotId:balance.stockLotId,unitOfMeasureId:balance.inventoryItem.catalogItem.unitOfMeasureId,quantity,reference:"DST-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,createdByUserId:userId}});
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_DISTRIBUTION_REQUESTED",entity:"EnterpriseNgoDistribution",entityId:row.id,afterJson:{quantity:quantity.toFixed(),status:"REQUESTED"}}});
 return {id:row.id,idempotent:false};
}
export async function prepareDistributionDecision(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof distributionDecisionSchema>){
 await access(tx,organizationId,userId,"manage");
 const row=await tx.enterpriseNgoDistribution.findFirst({where:{organizationId,id:input.distributionId}});
 if(!row)throw new EnterpriseDomainError("NGO_DISTRIBUTION_NOT_FOUND",404);
 if(row.status!=="REQUESTED"||row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(row.createdByUserId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
 if(input.decision==="DISTRIBUTE"){
  if(!await enrollment(tx,organizationId,row.enrollmentId))throw new EnterpriseDomainError("NGO_INTERVENTION_ENROLLMENT_INVALID",409);
  const current=await eligibleBalance(tx,organizationId,row.balanceId,row.quantity);
  if(current.inventoryItemId!==row.inventoryItemId||current.warehouseId!==row.warehouseId||current.stockLotId!==row.stockLotId||current.storageLocationId!==row.storageLocationId||current.inventoryItem.catalogItem.unitOfMeasureId!==row.unitOfMeasureId)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 }
 return row;
}
export async function finalizeDistributionDecision(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof distributionDecisionSchema>,movementId:string|null){
 const status=input.decision==="DISTRIBUTE"?"DISTRIBUTED":"REJECTED";
 if((status==="DISTRIBUTED")!==!!movementId)throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 if(movementId){
  const request=await tx.enterpriseNgoDistribution.findFirst({where:{organizationId,id:input.distributionId,status:"REQUESTED",revision:input.revision}});
  if(!request||!await tx.enterpriseStockMovement.findFirst({where:{organizationId,id:movementId,movementType:"NGO_DISTRIBUTION_OUT",direction:"OUT",sourceEntityType:"EnterpriseNgoDistribution",sourceEntityId:request.id,idempotencyKey:"ngo-distribution:"+request.id,inventoryItemId:request.inventoryItemId,warehouseId:request.warehouseId,stockLotId:request.stockLotId,storageLocationId:request.storageLocationId,quantity:request.quantity,createdByUserId:userId}}))throw new EnterpriseDomainError("NGO_DISTRIBUTION_STOCK_INVALID",409);
 }
 const updated=await tx.enterpriseNgoDistribution.updateMany({where:{organizationId,id:input.distributionId,status:"REQUESTED",revision:input.revision,createdByUserId:{not:userId}},data:{status,stockMovementId:movementId,decidedAt:new Date(),decidedByUserId:userId,decisionReason:input.reason,revision:{increment:1}}});
 if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_DISTRIBUTION_DECIDED",entity:"EnterpriseNgoDistribution",entityId:input.distributionId,beforeJson:{status:"REQUESTED"},afterJson:{status,movementId,revision:input.revision+1}}});
 return {status,revision:input.revision+1};
}

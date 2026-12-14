import type {Prisma} from "@prisma/client";
import type {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {applyStockMovementTx} from "@/lib/enterprise/inventory/service";
import {distributionDecisionSchema,prepareDistributionDecision,finalizeDistributionDecision} from "@/lib/enterprise/ngo/distributions";
export async function decideDistribution(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof distributionDecisionSchema>){
 const row=await prepareDistributionDecision(tx,organizationId,userId,input);
 let movementId:string|null=null;
 if(input.decision==="DISTRIBUTE"){
  const result=await applyStockMovementTx(tx,organizationId,userId,{inventoryItemId:row.inventoryItemId,warehouseId:row.warehouseId,storageLocationId:row.storageLocationId,stockLotId:row.stockLotId,quantity:row.quantity,direction:"OUT",movementType:"NGO_DISTRIBUTION_OUT",sourceEntityType:"EnterpriseNgoDistribution",sourceEntityId:row.id,idempotencyKey:`ngo-distribution:${row.id}`,reason:"Free distribution"},{ngoDistributionId:row.id});
  if(result.idempotent)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  movementId=result.movement.id;
 }
 return finalizeDistributionDecision(tx,organizationId,userId,input,movementId);
}

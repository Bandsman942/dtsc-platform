import type {Prisma} from "@prisma/client";
// Candidate-page advisory only. Mutations recheck capacity in their transaction.
// Scope to authorized IDs already selected by the calling service.
export async function projectCandidateCapacity(tx:Prisma.TransactionClient,organizationId:string,ids:string[]){
 if(!ids.length)return new Map<string,number>();
 const [offers,counts]=await Promise.all([
  tx.enterpriseNgoAdmissionOffer.findMany({where:{organizationId,projectId:{in:ids}},select:{projectId:true,capacity:true}}),
  tx.enterpriseNgoBeneficiaryEnrollment.groupBy({by:["projectId"],where:{organizationId,projectId:{in:ids},status:"ACTIVE"},_count:{_all:true}}),
 ]);
 const active=new Map(counts.map(row=>[row.projectId,row._count._all]));
 return new Map(offers.flatMap(row=>row.projectId===null?[]:[[row.projectId,Math.max(0,row.capacity-(active.get(row.projectId)??0))] as const]));
}
export async function programCandidateCapacity(tx:Prisma.TransactionClient,organizationId:string,ids:string[]){
 if(!ids.length)return new Map<string,number>();
 const [offers,counts]=await Promise.all([
  tx.enterpriseNgoAdmissionOffer.findMany({where:{organizationId,programId:{in:ids}},select:{programId:true,capacity:true}}),
  tx.enterpriseNgoProgramEnrollment.groupBy({by:["programId"],where:{organizationId,programId:{in:ids},status:"ACTIVE"},_count:{_all:true}}),
 ]);
 const active=new Map(counts.map(row=>[row.programId,row._count._all]));
 return new Map(offers.flatMap(row=>row.programId===null?[]:[[row.programId,Math.max(0,row.capacity-(active.get(row.programId)??0))] as const]));
}

import type { UserRole } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { requireAdminBlockAccess } from "@/lib/admin-api";
import { normalizePositionCode } from "@/lib/business-roles";
import { DTSC_SPECIAL_PERMISSIONS, resolveDtscIndividualPermissions } from "@/lib/dtsc-individual-permissions";
import { DTSC_INTERNAL_ORGANIZATION_ID, isDtscInternalSession, requireActiveOrganizationMembership } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

export async function activeInternalMember(userId: string) {
  const session = await getSession();
  if (!session || session.userId !== userId || !isDtscInternalSession(session)) return false;
  const member = await requireActiveOrganizationMembership(session, DTSC_INTERNAL_ORGANIZATION_ID);
  return member?.organization.organizationType === "DTSC_INTERNAL";
}

export async function activityScope(user:{id:string;role:UserRole}) {
  if (!await activeInternalMember(user.id)) return null;
  const employee = await prisma.hrcfoEmployee.findFirst({
    where:{userId:user.id,status:{not:"EXITED"}},
    select:{id:true,positionCode:true,position:{select:{code:true}}},
  });
  if (!employee) return null;
  // Never derive a supervisor's scope from an editable job title.
  const position = normalizePositionCode(employee.position?.code || employee.positionCode);
  const executive = position==="CEO" || position==="COO";
  const [permissions,coo] = await Promise.all([
    resolveDtscIndividualPermissions(user.id),requireAdminBlockAccess("coo"),
  ]);
  return {
    id:employee.id, userId:user.id, position, executive,
    manage:executive || permissions.has(DTSC_SPECIAL_PERMISSIONS.CHANGE_ANY_OPERATION_STATUS),
    review: !!coo.session && position==="COO",
  };
}
export type Scope = NonNullable<Awaited<ReturnType<typeof activityScope>>>;

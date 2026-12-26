import type { Prisma } from "@prisma/client";
import { adminBlocks, type AdminBlockId } from "@/lib/admin-access";
import { buildDtscPermissionGrantKey } from "@/lib/dtsc-individual-permissions";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;

export type IndividualPermissionInput = {
  userId: string;
  employeeId: string;
  permissionCode: string;
  scopeType: "GLOBAL" | "MODULE" | "SUBMODULE";
  scopeValue: string | null;
  effect: "ALLOW" | "DENY";
  reason: string;
  validUntil: string | null;
};

export async function saveIndividualPermission(input: IndividualPermissionInput, grantedById: string, db: Db = prisma) {
  const grantKey = buildDtscPermissionGrantKey(input);
  const decision = { employeeId: input.employeeId, effect: input.effect, reason: input.reason, validUntil: input.validUntil ? new Date(input.validUntil) : null, grantedById };
  return db.dtscIndividualPermissionGrant.upsert({
    where: { grantKey },
    update: { ...decision, validFrom: new Date(), revokedAt: null, revokedById: null },
    create: { ...decision, grantKey, userId: input.userId, permissionCode: input.permissionCode, scopeType: input.scopeType, scopeValue: input.scopeValue },
  });
}

export async function revokeIndividualPermission(id: string, reason: string, revokedById: string, db: Db = prisma) {
  const existing = await db.dtscIndividualPermissionGrant.findUniqueOrThrow({ where: { id }, select: { reason: true } });
  return db.dtscIndividualPermissionGrant.update({
    where: { id },
    data: { revokedAt: new Date(), revokedById, reason: `${existing.reason || ""}\nRévocation: ${reason}`.trim() },
  });
}

export type RoleBlocks = { MANAGER: AdminBlockId[]; SUPPORT: AdminBlockId[] };

export async function saveAccessMatrix({ MANAGER, SUPPORT }: RoleBlocks, db: Db = prisma) {
  const adminRoleAccess = { ADMIN: adminBlocks.map((block) => block.id), MANAGER, SUPPORT };
  const settings = await db.appSetting.upsert({
    where: { id: "global" },
    update: { adminRoleAccess },
    create: { id: "global", adminRoleAccess },
  });
  return { settings, adminRoleAccess };
}

import type { Prisma } from "@prisma/client";
import { ENTERPRISE_IDENTITY_RELATION_TYPES, isEnterpriseIdentityRelationType, type EnterpriseIdentityRelationType } from "@/lib/enterprise/identity-links/contracts";
import { getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { normalizeEnterpriseModuleCode } from "@/lib/enterprise/module-registry";
import { prisma } from "@/lib/prisma";

export type EnterpriseRelationshipCapability =
  | "RELATIONSHIP_SUMMARY"
  | "TARGETED_NOTIFICATIONS"
  | "SHARED_DOCUMENTS"
  | "CUSTOMER_SERVICES"
  | "SUPPLIER_SERVICES"
  | "EMPLOYEE_SERVICES"
  | "COLLABORATOR_SERVICES"
  | "ENTERPRISE_BENEFITS";

export type EnterpriseRelationshipAccessDecision = {
  allowed: boolean;
  code:
    | "ACTIVE_RELATIONSHIP"
    | "RELATIONSHIP_NOT_FOUND"
    | "RELATIONSHIP_NOT_ACTIVE"
    | "USER_MISMATCH"
    | "ORGANIZATION_INACTIVE";
  organizationId: string;
  identityLinkId: string | null;
  relationType: string | null;
  capabilities: EnterpriseRelationshipCapability[];
  message: string;
};

const RELATION_CAPABILITIES: Record<EnterpriseIdentityRelationType, EnterpriseRelationshipCapability[]> = {
  PROSPECT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  CUSTOMER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  CUSTOMER_CONTACT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  SUPPLIER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "SUPPLIER_SERVICES", "ENTERPRISE_BENEFITS"],
  SUPPLIER_REPRESENTATIVE: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "SUPPLIER_SERVICES", "ENTERPRISE_BENEFITS"],
  EMPLOYEE: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "EMPLOYEE_SERVICES", "ENTERPRISE_BENEFITS"],
  COLLABORATOR: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "COLLABORATOR_SERVICES", "ENTERPRISE_BENEFITS"],
  CONTRACTOR: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "COLLABORATOR_SERVICES", "ENTERPRISE_BENEFITS"],
  PARTNER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "ENTERPRISE_BENEFITS"],
  PATIENT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  STUDENT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  PARENT_GUARDIAN: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  POLICYHOLDER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  BENEFICIARY: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  DONOR: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "ENTERPRISE_BENEFITS"],
  VOLUNTEER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "COLLABORATOR_SERVICES", "ENTERPRISE_BENEFITS"],
  TENANT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  OWNER_CLIENT: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  DISTRIBUTOR: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  RESELLER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  ALUMNI: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "ENTERPRISE_BENEFITS"],
  VIP: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "SHARED_DOCUMENTS", "CUSTOMER_SERVICES", "ENTERPRISE_BENEFITS"],
  OTHER: ["RELATIONSHIP_SUMMARY", "TARGETED_NOTIFICATIONS", "ENTERPRISE_BENEFITS"],
};

function denied(
  organizationId: string,
  code: EnterpriseRelationshipAccessDecision["code"],
  message: string,
  identityLinkId: string | null = null,
  relationType: string | null = null,
): EnterpriseRelationshipAccessDecision {
  return { allowed: false, code, organizationId, identityLinkId, relationType, capabilities: [], message };
}

export async function resolveEnterpriseIdentityRelationshipAccess({
  userId,
  organizationId,
  identityLinkId,
}: {
  userId: string;
  organizationId: string;
  identityLinkId?: string | null;
}): Promise<EnterpriseRelationshipAccessDecision> {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, status: "ACTIVE", organizationType: "CLIENT", deletedAt: null },
    select: { id: true, enterpriseModules: { where: { isEnabled: true }, select: { moduleCode: true } } },
  });
  if (!organization) return denied(organizationId, "ORGANIZATION_INACTIVE", "Cette entreprise n’est pas disponible.");

  const scope = { organizationId, userId };
  const orderBy: Prisma.EnterpriseIdentityLinkOrderByWithRelationInput[] = [
    { activatedAt: { sort: "desc", nulls: "last" } },
    { createdAt: "desc" },
    { id: "desc" },
  ];
  // A caller selecting an explicit relation must never receive a different
  // relation's rights. Without a selection, prefer a fully consented active
  // relation; a pending/refused/revoked record must not mask it.
  const link = identityLinkId
    ? await prisma.enterpriseIdentityLink.findFirst({
        where: { ...scope, id: identityLinkId },
      })
    : (await prisma.enterpriseIdentityLink.findFirst({
        where: {
          ...scope,
          status: "ACTIVE",
          activatedAt: { not: null },
          userDecisionAt: { not: null },
          organizationDecisionAt: { not: null },
          requestedRelationType: { in: [...ENTERPRISE_IDENTITY_RELATION_TYPES] },
        },
        orderBy,
      })) ?? await prisma.enterpriseIdentityLink.findFirst({
        where: scope,
        orderBy,
      });
  if (!link) return denied(organizationId, "RELATIONSHIP_NOT_FOUND", "Aucune relation consentie n’a été trouvée.");
  if (link.userId !== userId) return denied(organizationId, "USER_MISMATCH", "Cette relation appartient à un autre compte.", link.id, link.requestedRelationType);
  if (link.status !== "ACTIVE" || !link.activatedAt || !link.userDecisionAt || !link.organizationDecisionAt) {
    return denied(organizationId, "RELATIONSHIP_NOT_ACTIVE", "La relation doit être active et approuvée avant d’accorder des avantages.", link.id, link.requestedRelationType);
  }

  // Unknown legacy values must never inherit OTHER and gain benefits by default.
  if (!isEnterpriseIdentityRelationType(link.requestedRelationType)) {
    return denied(organizationId, "RELATIONSHIP_NOT_ACTIVE", "Le type de cette relation ne figure pas dans le référentiel autorisé.", link.id, link.requestedRelationType);
  }

  const entitlements = await getOrganizationEntitlements(organizationId);
  const enabled = new Set(organization.enterpriseModules.map((item) => normalizeEnterpriseModuleCode(item.moduleCode)));
  const allowedEntitlements = new Set((entitlements?.modules || []).filter((item) => item.allowed).map((item) => normalizeEnterpriseModuleCode(item.moduleCode)));
  const capabilities = [...(RELATION_CAPABILITIES[link.requestedRelationType])];

  if (!enabled.has("DOCUMENTS") || !allowedEntitlements.has("DOCUMENTS")) {
    const index = capabilities.indexOf("SHARED_DOCUMENTS");
    if (index >= 0) capabilities.splice(index, 1);
  }
  if (!enabled.has("CRM_CUSTOMERS") || !allowedEntitlements.has("CRM_CUSTOMERS")) {
    const index = capabilities.indexOf("CUSTOMER_SERVICES");
    if (index >= 0) capabilities.splice(index, 1);
  }
  if (!enabled.has("RELATIONSHIP_BENEFITS") || !allowedEntitlements.has("RELATIONSHIP_BENEFITS")) {
    const index = capabilities.indexOf("ENTERPRISE_BENEFITS");
    if (index >= 0) capabilities.splice(index, 1);
  }
  if (!enabled.has("SUPPLIERS_PURCHASES") || !allowedEntitlements.has("SUPPLIERS_PURCHASES")) {
    const index = capabilities.indexOf("SUPPLIER_SERVICES");
    if (index >= 0) capabilities.splice(index, 1);
  }
  const membership = await prisma.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null },
    select: { id: true },
  });
  if (!membership) {
    for (const capability of ["EMPLOYEE_SERVICES", "COLLABORATOR_SERVICES"] as const) {
      const index = capabilities.indexOf(capability);
      if (index >= 0) capabilities.splice(index, 1);
    }
  }

  return {
    allowed: true,
    code: "ACTIVE_RELATIONSHIP",
    organizationId,
    identityLinkId: link.id,
    relationType: link.requestedRelationType,
    capabilities,
    message: "Les avantages sont résolus depuis la relation active et les services réellement activés.",
  };
}

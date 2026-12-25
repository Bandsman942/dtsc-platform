import { accountLinkStatus, accountLinkView } from "./account-status";
import { createHash, randomBytes } from "node:crypto";
import { Prisma, type EnterpriseIdentityLink } from "@prisma/client";
import { buildUrlForHostType } from "@/lib/domains";
import {
  buildEnterpriseIdentityConsentStatement,
  buildEnterpriseIdentityRevocationStatement,
  canTransitionEnterpriseIdentityLink,
  ENTERPRISE_IDENTITY_INVITATION_TTL_DAYS,
  ENTERPRISE_IDENTITY_LINK_STATUSES,
  normalizeRelationshipAccountView,
  type RelationshipAccountView,
  type EnterpriseIdentityLinkStatus,
  type EnterpriseIdentityRelationType,
} from "@/lib/enterprise/identity-links/contracts";
import type {
  EnterpriseIdentityApprovalInput,
  EnterpriseIdentityInvitationInput,
  EnterpriseIdentityUserRequestInput,
} from "@/lib/enterprise/identity-links/schemas";
import { notifyUser, notifyUsers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { sendZohoOutboundMail } from "@/lib/zoho-mail";

const PENDING_LINK_STATUSES = [
  "INVITATION_PENDING",
  "REQUEST_PENDING",
  "USER_CONSENT_REQUIRED",
  "ORGANIZATION_APPROVAL_REQUIRED",
] as const;

type DatabaseClient = Prisma.TransactionClient | typeof prisma;

type WorkspaceIdentityLinkRow = {
  actionCount: number;
  id: string;
  organizationId: string;
  status: string;
  createdAt: Date;
  organizationRecordId: string | null;
  organizationName: string | null;
  organizationLogoUrl: string | null;
};


type BusinessTarget = Pick<
  EnterpriseIdentityInvitationInput,
  "businessPartyId" | "businessPartyContactId" | "employeeId" | "supplierId" | "supplierContactId" | "displayName" | "relationType" | "roleCode"
>;

export class EnterpriseIdentityLinkError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "EnterpriseIdentityLinkError";
  }
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function assertionDigest(statement: string, version: string) {
  return digest(`${version}\n${statement}`);
}

function assertTransition(from: string, to: EnterpriseIdentityLinkStatus) {
  if (!canTransitionEnterpriseIdentityLink(from as EnterpriseIdentityLinkStatus, to)) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_LINK_INVALID_TRANSITION",
      "Cette action n’est plus disponible dans l’état actuel de la relation.",
      409,
    );
  }
}

async function requireOrganization(organizationId: string) {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true },
  });
  if (!organization) {
    throw new EnterpriseIdentityLinkError(
      "ORGANIZATION_NOT_FOUND",
      "L’entreprise demandée est introuvable ou inactive.",
      404,
    );
  }
  return organization;
}

async function validateBusinessTarget(
  db: DatabaseClient,
  organizationId: string,
  target: BusinessTarget,
) {
  if (target.relationType === "SUPPLIER" &&
      (!target.supplierId && !target.businessPartyId || target.employeeId || target.supplierContactId || target.businessPartyContactId)) {
    throw new EnterpriseIdentityLinkError("SUPPLIER_REQUIRES_PERSON", "Choisissez une fiche fournisseur de type personne physique.", 400);
  }

  if (target.supplierContactId) {
    const contact = await db.enterpriseSupplierContact.findFirst({
      where: { id: target.supplierContactId, organizationId },
      select: { id: true, name: true, email: true, phone: true, supplier: { select: { id: true, legalName: true, displayName: true } } },
    });
    if (!contact) {
      throw new EnterpriseIdentityLinkError("BUSINESS_TARGET_NOT_FOUND", "Le contact fournisseur sélectionné est introuvable dans cette entreprise.", 404);
    }
    return {
      displayName: target.displayName || contact.name,
      primaryEmail: contact.email,
      primaryPhone: contact.phone,
      businessPartyId: null,
      businessPartyContactId: null,
      employeeId: null,
      supplierId: null,
      supplierContactId: contact.id,
    };
  }

  if (target.supplierId) {
    const supplier = await db.enterpriseSupplier.findFirst({
      where: { id: target.supplierId, organizationId, archivedAt: null },
      select: { id: true, legalName: true, displayName: true, email: true, phone: true, supplierType: true },
    });
    if (!supplier) {
      throw new EnterpriseIdentityLinkError("BUSINESS_TARGET_NOT_FOUND", "La fiche fournisseur sélectionnée est introuvable dans cette entreprise.", 404);
    }
    if (target.relationType === "SUPPLIER_REPRESENTATIVE" && supplier.supplierType !== "PERSON") {
      throw new EnterpriseIdentityLinkError("SUPPLIER_REPRESENTATIVE_REQUIRES_PERSON", "Sélectionnez un contact du fournisseur personne morale, et non l’organisation elle-même.", 400);
    }
    if (target.relationType === "SUPPLIER" && supplier.supplierType !== "PERSON") {
      throw new EnterpriseIdentityLinkError("SUPPLIER_REQUIRES_PERSON", "Une organisation fournisseur doit sélectionner un représentant individuel et une relation « Représentant de fournisseur ».", 400);
    }
    return {
      displayName: target.displayName || supplier.displayName || supplier.legalName,
      primaryEmail: supplier.email,
      primaryPhone: supplier.phone,
      businessPartyId: null,
      businessPartyContactId: null,
      employeeId: null,
      supplierId: supplier.id,
      supplierContactId: null,
    };
  }

  if (target.employeeId) {
    const employee = await db.enterpriseEmployee.findFirst({
      where: { id: target.employeeId, organizationId, archivedAt: null },
      select: { id: true, displayName: true, workEmail: true, workPhone: true },
    });
    if (!employee) {
      throw new EnterpriseIdentityLinkError(
        "BUSINESS_TARGET_NOT_FOUND",
        "La fiche employé sélectionnée est introuvable dans cette entreprise.",
        404,
      );
    }
    return {
      displayName: employee.displayName,
      primaryEmail: employee.workEmail,
      primaryPhone: employee.workPhone,
      businessPartyId: null,
      businessPartyContactId: null,
      employeeId: employee.id,
      supplierId: null,
      supplierContactId: null,
    };
  }

  if (target.businessPartyContactId) {
    const contact = await db.enterpriseBusinessPartyContact.findFirst({
      where: {
        id: target.businessPartyContactId,
        archivedAt: null,
        businessParty: { organizationId, archivedAt: null },
      },
      select: {
        id: true,
        contactType: true,
        label: true,
        value: true,
        businessParty: { select: { legalName: true, displayName: true } },
      },
    });
    if (!contact) {
      throw new EnterpriseIdentityLinkError(
        "BUSINESS_TARGET_NOT_FOUND",
        "Le contact fournisseur ou client sélectionné est introuvable dans cette entreprise.",
        404,
      );
    }
    return {
      displayName: target.displayName || contact.label || contact.businessParty.displayName || contact.businessParty.legalName,
      primaryEmail: contact.contactType === "EMAIL" ? contact.value : null,
      primaryPhone: contact.contactType === "PHONE" ? contact.value : null,
      businessPartyId: null,
      businessPartyContactId: contact.id,
      employeeId: null,
      supplierId: null,
      supplierContactId: null,
    };
  }

  if (target.businessPartyId) {
    const businessParty = await db.enterpriseBusinessParty.findFirst({
      where: { id: target.businessPartyId, organizationId, archivedAt: null },
      select: {
        id: true,
        partyType: true,
        legalName: true,
        displayName: true,
        primaryEmail: true,
        primaryPhone: true,
        roles: { where: { roleCode: "SUPPLIER", status: "ACTIVE", archivedAt: null }, select: { id: true }, take: 1 },
      },
    });
    if (!businessParty) {
      throw new EnterpriseIdentityLinkError(
        "BUSINESS_TARGET_NOT_FOUND",
        "La fiche métier sélectionnée est introuvable dans cette entreprise.",
        404,
      );
    }
    if (target.relationType === "SUPPLIER" &&
        (businessParty.partyType !== "PERSON" || businessParty.roles.length === 0)) {
      throw new EnterpriseIdentityLinkError("SUPPLIER_REQUIRES_PERSON", "Choisissez un tiers personne physique disposant du rôle Fournisseur.", 400);
    }
    if (target.relationType === "SUPPLIER_REPRESENTATIVE" && businessParty.partyType !== "PERSON") {
      throw new EnterpriseIdentityLinkError(
        "SUPPLIER_REPRESENTATIVE_REQUIRES_PERSON",
        "Sélectionnez le contact autorisé du fournisseur, et non l’organisation fournisseur elle-même.",
        400,
      );
    }
    return {
      displayName: businessParty.displayName || businessParty.legalName,
      primaryEmail: businessParty.primaryEmail,
      primaryPhone: businessParty.primaryPhone,
      businessPartyId: businessParty.id,
      businessPartyContactId: null,
      employeeId: null,
      supplierId: null,
      supplierContactId: null,
    };
  }

  throw new EnterpriseIdentityLinkError(
    "BUSINESS_TARGET_REQUIRED",
    "Sélectionnez une fiche métier précise avant d’envoyer l’invitation.",
    400,
  );
}

async function findBusinessReference(
  db: DatabaseClient,
  organizationId: string,
  target: BusinessTarget,
) {
  return db.enterprisePersonBusinessReference.findFirst({
    where: {
      organizationId,
      relationType: target.relationType,
      status: "ACTIVE",
      archivedAt: null,
      OR: [
        ...(target.businessPartyId ? [{ businessPartyId: target.businessPartyId }] : []),
        ...(target.businessPartyContactId ? [{ businessPartyContactId: target.businessPartyContactId }] : []),
        ...(target.employeeId ? [{ employeeId: target.employeeId }] : []),
        ...(target.supplierId ? [{ supplierId: target.supplierId }] : []),
        ...(target.supplierContactId ? [{ supplierContactId: target.supplierContactId }] : []),
      ],
    },
  });
}

async function ensurePersonIdentityForTarget(
  db: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  target: BusinessTarget,
) {
  const validated = await validateBusinessTarget(db, organizationId, target);
  const existingReference = await findBusinessReference(db, organizationId, target);
  if (existingReference) {
    const identity = await db.enterprisePersonIdentity.findFirst({
      where: { id: existingReference.personIdentityId, organizationId, archivedAt: null },
    });
    if (!identity) {
      throw new EnterpriseIdentityLinkError(
        "PERSON_IDENTITY_INCONSISTENT",
        "La référence métier existe, mais son identité entreprise est indisponible.",
        409,
      );
    }
    return identity;
  }

  const identity = await db.enterprisePersonIdentity.create({
    data: {
      organizationId,
      displayName: target.displayName || validated.displayName,
      primaryEmail: validated.primaryEmail,
      primaryPhone: validated.primaryPhone,
      createdByUserId: actorUserId,
    },
  });
  await db.enterprisePersonBusinessReference.create({
    data: {
      organizationId,
      personIdentityId: identity.id,
      businessPartyId: validated.businessPartyId,
      businessPartyContactId: validated.businessPartyContactId,
      employeeId: validated.employeeId,
      supplierId: validated.supplierId,
      supplierContactId: validated.supplierContactId,
      relationType: target.relationType,
      roleCode: target.roleCode,
      createdByUserId: actorUserId,
    },
  });
  return identity;
}

async function attachBusinessReferenceToIdentity(
  db: Prisma.TransactionClient,
  organizationId: string,
  personIdentityId: string,
  actorUserId: string,
  target: BusinessTarget,
) {
  const validated = await validateBusinessTarget(db, organizationId, target);
  const existingReference = await findBusinessReference(db, organizationId, target);
  if (existingReference && existingReference.personIdentityId !== personIdentityId) {
    throw new EnterpriseIdentityLinkError(
      "BUSINESS_TARGET_ALREADY_LINKED",
      "Cette fiche métier est déjà rattachée à une autre identité entreprise.",
      409,
    );
  }
  if (!existingReference) {
    await db.enterprisePersonBusinessReference.create({
      data: {
        organizationId,
        personIdentityId,
        businessPartyId: validated.businessPartyId,
        businessPartyContactId: validated.businessPartyContactId,
        employeeId: validated.employeeId,
        supplierId: validated.supplierId,
        supplierContactId: validated.supplierContactId,
        relationType: target.relationType,
        roleCode: target.roleCode,
        createdByUserId: actorUserId,
      },
    });
  }
  await db.enterprisePersonIdentity.updateMany({
    where: { id: personIdentityId, organizationId, archivedAt: null },
    data: {
      displayName: target.displayName || validated.displayName,
      primaryEmail: validated.primaryEmail,
      primaryPhone: validated.primaryPhone,
      updatedByUserId: actorUserId,
      revision: { increment: 1 },
    },
  });
}

async function recordEvent(
  db: Prisma.TransactionClient,
  input: {
    organizationId: string;
    identityLinkId: string;
    eventType: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    actorUserId?: string | null;
    reason?: string | null;
    metadataJson?: Prisma.InputJsonValue;
  },
) {
  return db.enterpriseIdentityLinkEvent.create({ data: input });
}

async function updateLinkWithRevision(
  db: Prisma.TransactionClient,
  link: { id: string; revision: number; status: string },
  data: Prisma.EnterpriseIdentityLinkUncheckedUpdateManyInput,
) {
  const result = await db.enterpriseIdentityLink.updateMany({
    where: { id: link.id, revision: link.revision, status: link.status },
    data: { ...data, revision: { increment: 1 } },
  });
  if (result.count !== 1) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_LINK_CONCURRENT_UPDATE",
      "La relation a été modifiée entre-temps. Actualisez la page avant de réessayer.",
      409,
    );
  }
}

export async function createEnterpriseIdentityInvitation({
  organizationId,
  actorUserId,
  input,
}: {
  organizationId: string;
  actorUserId: string;
  input: EnterpriseIdentityInvitationInput;
}) {
  const organization = await requireOrganization(organizationId);
  const email = normalizeEmail(input.email);
  const invitationToken = randomBytes(32).toString("base64url");
  const invitationTokenDigest = digest(invitationToken);
  const invitationEmailDigest = digest(email);
  const expiresAt = new Date(Date.now() + ENTERPRISE_IDENTITY_INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, locale: true },
  });

  const created = await prisma.$transaction(async (tx) => {
    const identity = await ensurePersonIdentityForTarget(tx, organizationId, actorUserId, input);
    const duplicate = await tx.enterpriseIdentityLink.findFirst({
      where: {
        organizationId,
        personIdentityId: identity.id,
        status: { in: [...PENDING_LINK_STATUSES, "ACTIVE"] },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new EnterpriseIdentityLinkError(
        "IDENTITY_LINK_ALREADY_PENDING",
        "Une invitation ou une relation active existe déjà pour cette fiche métier.",
        409,
      );
    }

    const link = await tx.enterpriseIdentityLink.create({
      data: {
        organizationId,
        personIdentityId: identity.id,
        userId: existingUser?.id || null,
        origin: "ENTERPRISE",
        requestedRelationType: input.relationType,
        requestedRoleCode: input.roleCode,
        status: "INVITATION_PENDING",
        initiatedByUserId: actorUserId,
        // The authorized enterprise initiator explicitly requests this relation.
        // Record that decision now; the user must still consent independently.
        organizationDecisionAt: new Date(),
        purpose: input.purpose,
        consentTextVersion: input.consentTextVersion,
        invitationEmailDigest,
        invitationTokenDigest,
        expiresAt,
      },
    });
    await recordEvent(tx, {
      organizationId,
      identityLinkId: link.id,
      eventType: "INVITATION_CREATED",
      fromStatus: "DRAFT",
      toStatus: "INVITATION_PENDING",
      actorUserId,
      metadataJson: { relationType: input.relationType, expiresAt: expiresAt.toISOString() },
    });
    return link;
  });

  const targetPath = `/enterprise-links?token=${encodeURIComponent(invitationToken)}`;
  const targetUrl = buildUrlForHostType("app", targetPath);
  const registrationUrl = buildUrlForHostType(
    "account",
    `/auth/sign-up?next=${encodeURIComponent(targetUrl)}`,
  );
  const consentStatement = buildEnterpriseIdentityConsentStatement({
    organizationName: organization.name,
    relationType: input.relationType,
    purpose: input.purpose,
    locale: existingUser?.locale,
  });
  const emailResult = await sendZohoOutboundMail({
    deliveryMode: "direct",
    subject: `${organization.name} vous invite sur DTSC Platform`,
    to: [email],
    heading: "Invitation privée à relier votre compte DTSC",
    source: "enterprise-identity-link",
    message: [
      `Bonjour ${existingUser?.name || input.displayName},`,
      "",
      consentStatement,
      "",
      existingUser ? `Consulter l’invitation : ${targetUrl}` : `Créer votre compte puis consulter l’invitation : ${registrationUrl}`,
      "",
      `Cette invitation expire le ${expiresAt.toLocaleDateString("fr-FR")}. Le lien est personnel et à usage unique.`,
      "",
      "Équipe DTSC",
    ].join("\n"),
  }).catch(() => ({ sent: false, reason: "DELIVERY_FAILED" }));

  if (emailResult.sent) {
    await prisma.enterpriseIdentityLink.updateMany({
      where: { id: created.id, status: "INVITATION_PENDING" },
      data: { invitationSentAt: new Date(), revision: { increment: 1 } },
    });
  } else {
    await prisma.enterpriseIdentityLinkEvent.create({
      data: {
        organizationId,
        identityLinkId: created.id,
        eventType: "INVITATION_DELIVERY_FAILED",
        toStatus: "INVITATION_PENDING",
        actorUserId,
      },
    });
  }

  if (existingUser) {
    await notifyUser({
      userId: existingUser.id,
      organizationId,
      type: "ENTERPRISE_IDENTITY",
      title: "Invitation à relier votre compte DTSC",
      body: `${organization.name} souhaite relier votre compte à une fiche métier. Votre consentement est requis.`,
      targetUrl: targetPath,
      idempotencyKey: `enterprise-identity-invitation:${created.id}`,
    });
  }

  return {
    accepted: true,
    expiresAt,
    message: "Si l’adresse indiquée peut recevoir cette invitation, la personne sera informée par un canal privé.",
  };
}

export async function createUserInitiatedIdentityRequest({
  organizationId,
  userId,
  input,
}: {
  organizationId: string;
  userId: string;
  input: EnterpriseIdentityUserRequestInput;
}) {
  const [organization, user] = await Promise.all([
    requireOrganization(organizationId),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, locale: true } }),
  ]);
  if (!user) {
    throw new EnterpriseIdentityLinkError("USER_NOT_FOUND", "Votre compte est introuvable.", 404);
  }

  const existing = await prisma.enterpriseIdentityLink.findFirst({
    where: {
      organizationId,
      userId,
      requestedRelationType: input.relationType,
      status: { in: [...PENDING_LINK_STATUSES, "ACTIVE"] },
    },
    select: { id: true },
  });
  if (existing) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_REQUEST_ALREADY_EXISTS",
      "Une demande ou relation de ce type existe déjà avec cette entreprise.",
      409,
    );
  }

  const statement = buildEnterpriseIdentityConsentStatement({
    organizationName: organization.name,
    relationType: input.relationType,
    purpose: input.purpose,
    locale: user.locale,
  });
  const created = await prisma.$transaction(async (tx) => {
    const identity = await tx.enterprisePersonIdentity.create({
      data: {
        organizationId,
        displayName: user.name,
        createdByUserId: userId,
      },
    });
    const link = await tx.enterpriseIdentityLink.create({
      data: {
        organizationId,
        personIdentityId: identity.id,
        userId,
        origin: "USER",
        requestedRelationType: input.relationType,
        requestedRoleCode: input.roleCode,
        status: "ORGANIZATION_APPROVAL_REQUIRED",
        initiatedByUserId: userId,
        purpose: input.purpose,
        consentTextVersion: input.consentTextVersion,
        userDecisionAt: new Date(),
      },
    });
    await tx.enterpriseIdentityConsentRecord.create({
      data: {
        organizationId,
        identityLinkId: link.id,
        userId,
        action: "ACCEPT",
        purpose: input.purpose,
        consentTextVersion: input.consentTextVersion,
        statementDigest: assertionDigest(statement, input.consentTextVersion),
        metadataJson: { origin: "USER_REQUEST" },
      },
    });
    await recordEvent(tx, {
      organizationId,
      identityLinkId: link.id,
      eventType: "USER_REQUEST_CREATED",
      fromStatus: "DRAFT",
      toStatus: "ORGANIZATION_APPROVAL_REQUIRED",
      actorUserId: userId,
      metadataJson: { relationType: input.relationType },
    });
    return link;
  });

  // The transaction above already persisted the link, versioned consent
  // and lifecycle event. Notification delivery is a secondary effect and
  // must never report a committed request as failed or cause a duplicate retry.
  try {
    const administrators = await prisma.organizationMember.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        removedAt: null,
        role: { in: ["OWNER", "ADMIN_ENTREPRISE", "MANAGER"] },
      },
      select: { userId: true },
      take: 50,
    });
    await notifyUsers({
      userIds: administrators.map((membership) => membership.userId),
      organizationId,
      type: "ENTERPRISE_IDENTITY",
      title: "Nouvelle demande de relation entreprise",
      body: `${user.name} demande à être reconnu comme ${input.relationType.toLocaleLowerCase("fr")} dans ${organization.name}.`,
      targetUrl: `/enterprise-identity-admin?link=${created.id}`,
    });
  } catch {
    // Never log the free-text purpose, the identity or the notification body.
    console.warn("Enterprise identity request committed; notification delivery failed", {
      stage: "POST_COMMIT_NOTIFICATION",
    });
  }
  return created;
}

/** Keep an expired invitation and its canonical event in the same transaction. */
export async function expireIdentityInvitationForDecision(link: Pick<EnterpriseIdentityLink, "id" | "organizationId" | "revision" | "status" | "expiresAt">, actorUserId: string) {
  if (link.status !== "INVITATION_PENDING" && link.status !== "USER_CONSENT_REQUIRED") return;
  if (!link.expiresAt || link.expiresAt > new Date()) return;
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, { status: "EXPIRED", invitationTokenDigest: null });
    await recordEvent(tx, {
      organizationId: link.organizationId,
      identityLinkId: link.id,
      eventType: "INVITATION_EXPIRED",
      fromStatus: link.status,
      toStatus: "EXPIRED",
      actorUserId,
    });
  });
  throw new EnterpriseIdentityLinkError(
    "IDENTITY_INVITATION_EXPIRED",
    "Cette invitation a expiré. Demandez à l’entreprise d’en envoyer une nouvelle.",
    410,
  );
}

export async function acceptEnterpriseIdentityInvitation({
  token,
  userId,
}: {
  token: string;
  userId: string;
}) {
  const tokenDigest = digest(token);
  const [link, user] = await Promise.all([
    prisma.enterpriseIdentityLink.findUnique({ where: { invitationTokenDigest: tokenDigest } }),
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, locale: true } }),
  ]);
  if (!link || !user) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_INVITATION_INVALID",
      "Cette invitation est invalide ou n’est plus disponible.",
      404,
    );
  }
  if (link.userId && link.userId !== userId) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_INVITATION_WRONG_USER",
      "Cette invitation a été adressée à un autre compte DTSC.",
      403,
    );
  }
  if (link.invitationEmailDigest !== digest(normalizeEmail(user.email))) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_INVITATION_EMAIL_MISMATCH",
      "Connectez-vous avec l’adresse à laquelle l’invitation a été envoyée.",
      403,
    );
  }
  if (link.status === "ACTIVE" && link.userId === userId) return link;
  await expireIdentityInvitationForDecision(link, userId);
  assertTransition(link.status, "ACTIVE");

  const organization = await requireOrganization(link.organizationId);
  const statement = buildEnterpriseIdentityConsentStatement({
    organizationName: organization.name,
    relationType: link.requestedRelationType as EnterpriseIdentityRelationType,
    purpose: link.purpose,
    locale: user.locale,
  });
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, {
      userId,
      status: "ACTIVE",
      userDecisionAt: new Date(),
      activatedAt: new Date(),
      invitationTokenDigest: null,
    });
    await tx.enterpriseIdentityConsentRecord.create({
      data: {
        organizationId: link.organizationId,
        identityLinkId: link.id,
        userId,
        action: "ACCEPT",
        purpose: link.purpose,
        consentTextVersion: link.consentTextVersion,
        statementDigest: assertionDigest(statement, link.consentTextVersion),
        metadataJson: { origin: "ENTERPRISE_INVITATION" },
      },
    });
    await recordEvent(tx, {
      organizationId: link.organizationId,
      identityLinkId: link.id,
      eventType: "USER_CONSENT_ACCEPTED",
      fromStatus: link.status,
      toStatus: "ACTIVE",
      actorUserId: userId,
    });
  });
  await notifyUser({
    userId: link.initiatedByUserId,
    organizationId: link.organizationId,
    type: "ENTERPRISE_IDENTITY",
    title: "Invitation acceptée",
    body: `La personne invitée a accepté la relation avec ${organization.name}.`,
    targetUrl: `/enterprise-identity-admin?link=${link.id}`,
    idempotencyKey: `enterprise-identity-accepted:${link.id}`,
  });
  return prisma.enterpriseIdentityLink.findUnique({ where: { id: link.id } });
}

export async function refuseEnterpriseIdentityInvitation({
  token,
  userId,
  reason,
}: {
  token: string;
  userId: string;
  reason?: string;
}) {
  const link = await prisma.enterpriseIdentityLink.findUnique({
    where: { invitationTokenDigest: digest(token) },
  });
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!link || !user) {
    throw new EnterpriseIdentityLinkError("IDENTITY_INVITATION_INVALID", "Cette invitation est invalide.", 404);
  }
  if ((link.userId && link.userId !== userId) || link.invitationEmailDigest !== digest(normalizeEmail(user.email))) {
    throw new EnterpriseIdentityLinkError("IDENTITY_INVITATION_WRONG_USER", "Cette invitation ne vous appartient pas.", 403);
  }
  await expireIdentityInvitationForDecision(link, userId);
  assertTransition(link.status, "REFUSED");
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, {
      userId,
      status: "REFUSED",
      userDecisionAt: new Date(),
      refusedAt: new Date(),
      refusalReason: reason || null,
      invitationTokenDigest: null,
    });
    await recordEvent(tx, {
      organizationId: link.organizationId,
      identityLinkId: link.id,
      eventType: "USER_CONSENT_REFUSED",
      fromStatus: link.status,
      toStatus: "REFUSED",
      actorUserId: userId,
      reason,
    });
  });
  return { ok: true };
}

export async function approveUserInitiatedIdentityRequest({
  organizationId,
  linkId,
  actorUserId,
  input,
}: {
  organizationId: string;
  linkId: string;
  actorUserId: string;
  input: EnterpriseIdentityApprovalInput;
}) {
  const link = await prisma.enterpriseIdentityLink.findFirst({
    where: { id: linkId, organizationId },
  });
  if (!link || !link.userId) {
    throw new EnterpriseIdentityLinkError("IDENTITY_REQUEST_NOT_FOUND", "La demande est introuvable.", 404);
  }
  if (link.revision !== input.revision) {
    throw new EnterpriseIdentityLinkError(
      "IDENTITY_LINK_CONCURRENT_UPDATE",
      "La demande a changé. Actualisez la page avant de la traiter.",
      409,
    );
  }
  assertTransition(link.status, "ACTIVE");
  await prisma.$transaction(async (tx) => {
    await attachBusinessReferenceToIdentity(tx, organizationId, link.personIdentityId, actorUserId, {
      ...input,
      relationType: link.requestedRelationType as EnterpriseIdentityRelationType,
      roleCode: input.roleCode || link.requestedRoleCode || undefined,
    });
    await updateLinkWithRevision(tx, link, {
      status: "ACTIVE",
      reviewedByUserId: actorUserId,
      organizationDecisionAt: new Date(),
      activatedAt: new Date(),
    });
    await recordEvent(tx, {
      organizationId,
      identityLinkId: link.id,
      eventType: "ORGANIZATION_REQUEST_APPROVED",
      fromStatus: link.status,
      toStatus: "ACTIVE",
      actorUserId,
    });
  });
  await notifyUser({
    userId: link.userId,
    organizationId,
    type: "ENTERPRISE_IDENTITY",
    title: "Votre relation entreprise a été approuvée",
    body: "L’entreprise a confirmé votre demande. Les services associés sont maintenant accessibles selon vos droits.",
    targetUrl: `/enterprise-links?link=${link.id}`,
    idempotencyKey: `enterprise-identity-approved:${link.id}`,
  });
  return prisma.enterpriseIdentityLink.findUnique({ where: { id: link.id } });
}

export async function refuseUserInitiatedIdentityRequest({
  organizationId,
  linkId,
  actorUserId,
  revision,
  reason,
}: {
  organizationId: string;
  linkId: string;
  actorUserId: string;
  revision: number;
  reason?: string;
}) {
  const link = await prisma.enterpriseIdentityLink.findFirst({ where: { id: linkId, organizationId } });
  if (!link || !link.userId) {
    throw new EnterpriseIdentityLinkError("IDENTITY_REQUEST_NOT_FOUND", "La demande est introuvable.", 404);
  }
  if (link.revision !== revision) {
    throw new EnterpriseIdentityLinkError("IDENTITY_LINK_CONCURRENT_UPDATE", "La demande a changé. Actualisez la page.", 409);
  }
  assertTransition(link.status, "REFUSED");
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, {
      status: "REFUSED",
      reviewedByUserId: actorUserId,
      organizationDecisionAt: new Date(),
      refusedAt: new Date(),
      refusalReason: reason || null,
    });
    await recordEvent(tx, {
      organizationId,
      identityLinkId: link.id,
      eventType: "ORGANIZATION_REQUEST_REFUSED",
      fromStatus: link.status,
      toStatus: "REFUSED",
      actorUserId,
      reason,
    });
  });
  await notifyUser({
    userId: link.userId,
    organizationId,
    type: "ENTERPRISE_IDENTITY",
    title: "Demande de relation examinée",
    body: "L’entreprise n’a pas confirmé cette relation. Votre compte DTSC reste inchangé.",
    targetUrl: `/enterprise-links?link=${link.id}`,
    idempotencyKey: `enterprise-identity-refused:${link.id}`,
  });
  return { ok: true };
}

export async function revokeEnterpriseIdentityLink({
  linkId,
  userId,
  revision,
  reason,
  locale,
}: {
  linkId: string;
  userId: string;
  revision: number;
  reason?: string;
  locale?: string | null;
}) {
  const link = await prisma.enterpriseIdentityLink.findFirst({ where: { id: linkId, userId } });
  if (!link) {
    throw new EnterpriseIdentityLinkError("IDENTITY_LINK_NOT_FOUND", "La relation est introuvable.", 404);
  }
  if (link.revision !== revision) {
    throw new EnterpriseIdentityLinkError("IDENTITY_LINK_CONCURRENT_UPDATE", "La relation a changé. Actualisez la page.", 409);
  }
  assertTransition(link.status, "REVOKED");
  const statement = buildEnterpriseIdentityRevocationStatement(locale);
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, {
      status: "REVOKED",
      revokedAt: new Date(),
      revocationReason: reason || null,
    });
    await tx.enterpriseIdentityConsentRecord.create({
      data: {
        organizationId: link.organizationId,
        identityLinkId: link.id,
        userId,
        action: "REVOKE",
        purpose: link.purpose,
        consentTextVersion: link.consentTextVersion,
        statementDigest: assertionDigest(statement, link.consentTextVersion),
        metadataJson: { reasonProvided: Boolean(reason) },
      },
    });
    await recordEvent(tx, {
      organizationId: link.organizationId,
      identityLinkId: link.id,
      eventType: "USER_CONSENT_REVOKED",
      fromStatus: link.status,
      toStatus: "REVOKED",
      actorUserId: userId,
      reason,
    });
  });
  await notifyUser({
    userId: link.initiatedByUserId,
    organizationId: link.organizationId,
    type: "ENTERPRISE_IDENTITY",
    title: "Autorisation de relation retirée",
    body: "L’utilisateur a déconnecté son compte DTSC de la fiche métier. Les données métier conservées par l’entreprise ne sont pas supprimées automatiquement.",
    targetUrl: `/enterprise-identity-admin?link=${link.id}`,
    idempotencyKey: `enterprise-identity-revoked:${link.id}:${revision}`,
  });
  return { ok: true };
}

export async function cancelEnterpriseIdentityLink({
  organizationId,
  linkId,
  actorUserId,
  revision,
  reason,
}: {
  organizationId: string;
  linkId: string;
  actorUserId: string;
  revision: number;
  reason?: string;
}) {
  const link = await prisma.enterpriseIdentityLink.findFirst({ where: { id: linkId, organizationId } });
  if (!link) {
    throw new EnterpriseIdentityLinkError("IDENTITY_LINK_NOT_FOUND", "La relation est introuvable.", 404);
  }
  if (link.revision !== revision) {
    throw new EnterpriseIdentityLinkError("IDENTITY_LINK_CONCURRENT_UPDATE", "La relation a changé. Actualisez la page.", 409);
  }
  assertTransition(link.status, "CANCELLED");
  await prisma.$transaction(async (tx) => {
    await updateLinkWithRevision(tx, link, {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancellationReason: reason || null,
      invitationTokenDigest: null,
      reviewedByUserId: actorUserId,
    });
    await recordEvent(tx, {
      organizationId,
      identityLinkId: link.id,
      eventType: "IDENTITY_LINK_CANCELLED",
      fromStatus: link.status,
      toStatus: "CANCELLED",
      actorUserId,
      reason,
    });
  });
  return { ok: true };
}

export async function listOrganizationIdentityLinks(organizationId: string) {
  const links = await prisma.enterpriseIdentityLink.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  return hydrateOrganizationIdentityLinks(prisma, organizationId, links);
}

async function hydrateOrganizationIdentityLinks(db: DatabaseClient, organizationId: string, links: EnterpriseIdentityLink[]) {
  if (!links.length) return [];
  const personIds = [...new Set(links.map((link) => link.personIdentityId))];
  const [people, references] = await Promise.all([
    db.enterprisePersonIdentity.findMany({
      where: { organizationId, id: { in: personIds } },
      select: { id: true, displayName: true, status: true },
    }),
    db.enterprisePersonBusinessReference.findMany({
      where: { organizationId, personIdentityId: { in: personIds }, archivedAt: null },
      select: {
        id: true,
        personIdentityId: true,
        relationType: true,
        roleCode: true,
        businessPartyId: true,
        businessPartyContactId: true,
        employeeId: true,
        supplierId: true,
        supplierContactId: true,
      },
    }),
  ]);
  const personById = new Map(people.map((person) => [person.id, person]));
  return links.map((link) => ({
    ...link,
    person: personById.get(link.personIdentityId) || null,

    references: references.filter((reference) => reference.personIdentityId === link.personIdentityId),
  }));
}

/** Tenant-scoped administrative list; legacy API retains its original contract. */
export async function listOrganizationIdentityLinksPage(organizationId: string, input: { query?: unknown; status?: unknown; page?: unknown; focusedId?: unknown }) {
  const query = typeof input.query === "string" ? input.query.trim().slice(0, 120) : "";
  const status = typeof input.status === "string" && (ENTERPRISE_IDENTITY_LINK_STATUSES as readonly string[]).includes(input.status) ? input.status : "";
  const requestedPage = typeof input.page === "string" && /^\d{1,9}$/.test(input.page) ? Math.max(1, Number(input.page)) : 1;
  const focusedId = typeof input.focusedId === "string" && input.focusedId.length <= 191 ? input.focusedId : null;
  const pageSize = 20;
  const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  const source = Prisma.sql`
    FROM "EnterpriseIdentityLink" link
    LEFT JOIN "EnterprisePersonIdentity" person ON person."id" = link."personIdentityId" AND person."organizationId" = link."organizationId"
    WHERE link."organizationId" = ${organizationId}
    ${status ? Prisma.sql`AND link."status" = ${status}` : Prisma.empty}
    ${query ? Prisma.sql`AND (person."displayName" ILIKE ${pattern} OR link."purpose" ILIKE ${pattern} OR link."requestedRoleCode" ILIKE ${pattern})` : Prisma.empty}
  `;
  return prisma.$transaction(async (tx) => {
    const [count] = await tx.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`SELECT COUNT(*) AS total ${source}`);
    const total = Number(count?.total ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const keys = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT link."id" ${source} ORDER BY link."createdAt" DESC, link."id" DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `);
    const ids = keys.map((row) => row.id);
    const rows = await tx.enterpriseIdentityLink.findMany({
      where: { organizationId, id: { in: focusedId ? [...new Set([...ids, focusedId])] : ids } },
    });
    const hydrated = await hydrateOrganizationIdentityLinks(tx, organizationId, rows);
    const byId = new Map(hydrated.map((row) => [row.id, row]));
    return { links: ids.flatMap((id) => { const row = byId.get(id); return row ? [row] : []; }), focused: focusedId ? byId.get(focusedId) ?? null : null, total, page, pageCount, query, status };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function listUserIdentityLinksForWorkspace(userId: string) {
  const now = new Date();
  const rows = await prisma.$queryRaw<WorkspaceIdentityLinkRow[]>`
    WITH ranked AS (
      SELECT link."id", link."organizationId", link."createdAt",
        ${accountLinkStatus(now)} AS "status",
        ${accountLinkView("ACTION", now)} AS actionable,
        organization."id" AS "organizationRecordId",
        organization."name" AS "organizationName",
        organization."logoUrl" AS "organizationLogoUrl"
      FROM "EnterpriseIdentityLink" AS link
      LEFT JOIN "Organization" AS organization ON organization."id" = link."organizationId"
        AND organization."deletedAt" IS NULL
      WHERE link."userId" = ${userId} AND link."status" <> 'DRAFT'
    ), preview AS (
      SELECT *, (COUNT(*) FILTER (WHERE actionable) OVER ())::int AS "actionCount",
        row_number() OVER (ORDER BY "createdAt" DESC, id DESC) AS recent,
        row_number() OVER (PARTITION BY actionable ORDER BY "createdAt" DESC, id DESC) AS priority
      FROM ranked
    )
    SELECT id, "organizationId", "createdAt", status, "actionCount",
      "organizationRecordId", "organizationName", "organizationLogoUrl"
    FROM preview WHERE recent <= 6 OR (actionable AND priority <= 5)
    ORDER BY recent
  `;

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    status: row.status,
    actionCount: row.actionCount,
    createdAt: row.createdAt,
    organization: row.organizationRecordId
      ? {
          id: row.organizationRecordId,
          name: row.organizationName || "",
          logoUrl: row.organizationLogoUrl,
        }
      : null,
  }));
}

export async function listUserIdentityLinks(userId: string) {
  const links = await prisma.enterpriseIdentityLink.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  return hydrateAccountIdentityLinks(prisma, links);
}

async function hydrateAccountIdentityLinks(db: DatabaseClient, links: EnterpriseIdentityLink[]) {
  if (!links.length) return [];
  const organizationIds = [...new Set(links.map((link) => link.organizationId))];
  const personIds = [...new Set(links.map((link) => link.personIdentityId))];
  const [organizations, people] = await Promise.all([
    db.organization.findMany({
      where: { id: { in: organizationIds }, deletedAt: null },
      select: { id: true, name: true, logoUrl: true },
    }),
    db.enterprisePersonIdentity.findMany({
      where: { id: { in: personIds }, organizationId: { in: organizationIds } },
      select: { id: true, organizationId: true, displayName: true },
    }),
  ]);
  const references = personIds.length ? await db.enterprisePersonBusinessReference.findMany({
    where: {
      personIdentityId: { in: personIds },
      organizationId: { in: organizationIds },
      archivedAt: null,
      status: "ACTIVE",
      OR: [{ businessPartyId: { not: null } }, { supplierId: { not: null } }],
    },
    select: { organizationId: true, personIdentityId: true, businessPartyId: true, supplierId: true },
  }) : [];
  const partyIds = references.flatMap((ref) => ref.businessPartyId ? [ref.businessPartyId] : []);
  const supplierIds = references.flatMap((ref) => ref.supplierId ? [ref.supplierId] : []);
  const [supplierParties, personSuppliers] = await Promise.all([
    partyIds.length ? db.enterpriseBusinessParty.findMany({
      where: {
        id: { in: partyIds }, organizationId: { in: organizationIds }, partyType: "PERSON", archivedAt: null,
        roles: { some: { roleCode: "SUPPLIER", status: "ACTIVE", archivedAt: null } },
      },
      select: { id: true, organizationId: true },
    }) : Promise.resolve([]),
    supplierIds.length ? db.enterpriseSupplier.findMany({
      where: { id: { in: supplierIds }, organizationId: { in: organizationIds }, supplierType: "PERSON", archivedAt: null },
      select: { id: true, organizationId: true },
    }) : Promise.resolve([]),
  ]);
  const supplierPartySet = new Set(supplierParties.map((party) => `${party.organizationId}:${party.id}`));
  const personSupplierSet = new Set(personSuppliers.map((supplier) => `${supplier.organizationId}:${supplier.id}`));
  const supplierPersonKeys = new Set(references
    .filter((ref) => Boolean((ref.businessPartyId && supplierPartySet.has(`${ref.organizationId}:${ref.businessPartyId}`)) || (ref.supplierId && personSupplierSet.has(`${ref.organizationId}:${ref.supplierId}`))))
    .map((ref) => `${ref.organizationId}:${ref.personIdentityId}`));
  const organizationById = new Map(organizations.map((organization) => [organization.id, organization]));
  const personById = new Map(people.map(({ organizationId, ...person }) => [`${organizationId}:${person.id}`, person]));
  return links.map((link) => ({
    ...link,
    organization: organizationById.get(link.organizationId) || null,
    person: personById.get(`${link.organizationId}:${link.personIdentityId}`) || null,
    businessRoleSupplier: supplierPersonKeys.has(`${link.organizationId}:${link.personIdentityId}`),
  }));
}

/** Account-global, bounded listing. Old API consumers retain the legacy list contract. */
export async function listUserIdentityLinksPage(userId: string, input: { view?: unknown; query?: unknown; page?: unknown; focusedId?: unknown }) {
  const view = normalizeRelationshipAccountView(input.view);
  const query = typeof input.query === "string" ? input.query.trim().slice(0, 120) : "";
  const requestedPage = typeof input.page === "string" && /^\d{1,9}$/.test(input.page) ? Math.max(1, Number(input.page)) : 1;
  const focusedId = typeof input.focusedId === "string" && input.focusedId.length <= 191 ? input.focusedId : null;
  const pageSize = 20;
  const now = new Date();
  const matchesView = (value: RelationshipAccountView) => accountLinkView(value, now);
  // Wildcards are literal user input; every search term is a bound parameter.
  const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  const source = Prisma.sql`
    FROM "EnterpriseIdentityLink" link
    LEFT JOIN "Organization" org ON org."id" = link."organizationId" AND org."deletedAt" IS NULL
    LEFT JOIN "EnterprisePersonIdentity" person ON person."id" = link."personIdentityId" AND person."organizationId" = link."organizationId"
    WHERE link."userId" = ${userId}
    ${query ? Prisma.sql`AND (org."name" ILIKE ${pattern} OR person."displayName" ILIKE ${pattern} OR link."purpose" ILIKE ${pattern})` : Prisma.empty}
  `;
  return prisma.$transaction(async (tx) => {
    const [totals] = await tx.$queryRaw<Array<{ action: bigint; active: bigint; requests: bigint; history: bigint }>>(Prisma.sql`
      SELECT COUNT(*) FILTER (WHERE ${matchesView("ACTION")}) AS action,
        COUNT(*) FILTER (WHERE ${matchesView("ACTIVE")}) AS active,
        COUNT(*) FILTER (WHERE ${matchesView("REQUESTS")}) AS requests,
        COUNT(*) FILTER (WHERE ${matchesView("HISTORY")}) AS history
      ${source}
    `);
    const counts = { ACTION: Number(totals?.action ?? 0), ACTIVE: Number(totals?.active ?? 0), REQUESTS: Number(totals?.requests ?? 0), HISTORY: Number(totals?.history ?? 0) };
    const pageCount = Math.max(1, Math.ceil(counts[view] / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const keys = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT link."id" ${source} AND (${matchesView(view)})
      ORDER BY link."createdAt" DESC, link."id" DESC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `);
    const ids = keys.map((row) => row.id);
    // Deep links resolve an owned record outside the filter/page, never a foreign record.
    const rows = await tx.enterpriseIdentityLink.findMany({
      where: { userId, status: { not: "DRAFT" }, id: { in: focusedId ? [...new Set([...ids, focusedId])] : ids } },
    });
    const hydrated = await hydrateAccountIdentityLinks(tx, rows.map(row =>
      ["INVITATION_PENDING", "USER_CONSENT_REQUIRED"].includes(row.status) && row.expiresAt && row.expiresAt <= now
        ? { ...row, status: "EXPIRED" } : row));
    const byId = new Map(hydrated.map((row) => [row.id, row]));
    const links = ids.flatMap((id) => { const row = byId.get(id); return row ? [row] : []; });
    return { links, focused: focusedId ? byId.get(focusedId) ?? null : null, counts, page, pageCount, query, view };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

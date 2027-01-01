import type { PrismaClient } from "@prisma/client";
import { grantPartnerAccess, PartnerApiError, revokePartnerGrant } from "./access.ts";
import { isPartnerKeyEnvironment, type PartnerKeyEnvironment } from "./keys.ts";
import { normalizePartnerScopes, type PartnerApiScope } from "./scopes.ts";

/**
 * Establishment consent for the partner API (lot 3 of #1537).
 *
 * An organization's administrator authorizes one partner, for a purpose and
 * scopes that fit the organization's sector, under a published consent text.
 * Who may call these functions (ADMIN_DASHBOARD manage, active organization
 * context) is checked by the routes under
 * app/api/enterprise/[organizationId]/partner-access.
 */

/**
 * Published consent texts, by version. Each text is written and legally
 * reviewed before it is added here, with its own review reference in the
 * pull request. None is published yet, so every grant is refused with
 * PARTNER_CONSENT_TEXT_NOT_PUBLISHED: the mechanism exists, the consent does not.
 */
export const PARTNER_CONSENT_TEXTS: readonly { version: string; publishedOn: string }[] = [];

type ConsentTexts = readonly { version: string; publishedOn: string }[];

export function publishedConsentVersion(version: unknown, texts: ConsentTexts = PARTNER_CONSENT_TEXTS) {
  return typeof version === "string" ? texts.find((text) => text.version === version) ?? null : null;
}

/** What an establishment may grant, by sector. `partner:read` is never an establishment's to give. */
export const GRANTABLE_SCOPES_BY_SECTOR: Readonly<Record<string, readonly PartnerApiScope[]>> = {
  PHARMACY: ["pharmacy.catalog:read", "pharmacy.stock:read"],
  HEALTH_CARE: ["health.appointment-slots:read"],
};

export function grantableScopes(sectorCode: string | null | undefined): readonly PartnerApiScope[] {
  return (sectorCode && GRANTABLE_SCOPES_BY_SECTOR[sectorCode]) || [];
}

export const PARTNER_GRANT_MAX_DAYS = 366;

export type ConsentInput = {
  partnerId: string;
  environment: PartnerKeyEnvironment;
  scopes: readonly unknown[];
  purpose: string;
  consentTextVersion: string;
  expiresAt?: Date | null;
};

/** Checks that do not need the database. Throws PartnerApiError with a stable code. */
export function checkConsentInput(
  input: ConsentInput,
  sectorCode: string | null | undefined,
  now: Date = new Date(),
  texts: ConsentTexts = PARTNER_CONSENT_TEXTS,
) {
  if (!isPartnerKeyEnvironment(input.environment)) throw new PartnerApiError("PARTNER_ENVIRONMENT_INVALID");
  if (!publishedConsentVersion(input.consentTextVersion, texts)) throw new PartnerApiError("PARTNER_CONSENT_TEXT_NOT_PUBLISHED");
  const scopes = normalizePartnerScopes(input.scopes);
  const allowed = grantableScopes(sectorCode);
  if (!scopes || scopes.length === 0 || scopes.some((scope) => !allowed.includes(scope))) throw new PartnerApiError("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR");
  if (input.expiresAt) {
    if (Number.isNaN(input.expiresAt.getTime()) || input.expiresAt.getTime() <= now.getTime()) throw new PartnerApiError("PARTNER_GRANT_EXPIRY_INVALID");
    if (input.expiresAt.getTime() - now.getTime() > PARTNER_GRANT_MAX_DAYS * 24 * 60 * 60 * 1000) throw new PartnerApiError("PARTNER_GRANT_EXPIRY_TOO_FAR");
  }
  return scopes;
}

/** The organization's own view: active partners it may authorize, and its grants, newest first. */
export async function getOrganizationPartnerAccess(db: PrismaClient, organizationId: string, now: Date = new Date()) {
  const [organization, partners, grants] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { sectorCode: true } }),
    db.apiPartner.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, take: 100, select: { id: true, name: true } }),
    db.apiPartnerGrant.findMany({
      where: { organizationId },
      orderBy: { grantedAt: "desc" },
      take: 50,
      select: {
        id: true,
        environment: true,
        scopes: true,
        purpose: true,
        consentTextVersion: true,
        grantedAt: true,
        expiresAt: true,
        revokedAt: true,
        revokedReason: true,
        partner: { select: { id: true, name: true, status: true } },
        grantedByUser: { select: { name: true } },
      },
    }),
  ]);
  return {
    grantableScopes: grantableScopes(organization?.sectorCode),
    consentTexts: PARTNER_CONSENT_TEXTS,
    partners,
    grants: grants.map((grant) => ({
      id: grant.id,
      partner: { id: grant.partner.id, name: grant.partner.name },
      environment: grant.environment,
      scopes: grant.scopes,
      purpose: grant.purpose,
      consentTextVersion: grant.consentTextVersion,
      grantedAt: grant.grantedAt.toISOString(),
      grantedBy: grant.grantedByUser?.name ?? null,
      expiresAt: grant.expiresAt ? grant.expiresAt.toISOString() : null,
      revokedAt: grant.revokedAt ? grant.revokedAt.toISOString() : null,
      // Replaced by a newer consent, withdrawn, expired, or the partner suspended.
      status: grant.revokedAt
        ? grant.revokedReason === "REPLACED" ? "REPLACED" : "REVOKED"
        : grant.expiresAt && grant.expiresAt.getTime() <= now.getTime()
          ? "EXPIRED"
          : grant.partner.status !== "ACTIVE" ? "PARTNER_SUSPENDED" : "ACTIVE",
    })),
  };
}

export async function giveOrganizationConsent(
  db: PrismaClient,
  input: ConsentInput & { organizationId: string; grantedByUserId: string },
  now: Date = new Date(),
  /** Tests only: a fictitious published text. Routes always use the registry. */
  texts: ConsentTexts = PARTNER_CONSENT_TEXTS,
) {
  const organization = await db.organization.findUnique({ where: { id: input.organizationId }, select: { sectorCode: true } });
  if (!organization) throw new PartnerApiError("ORGANIZATION_INACTIVE");
  const scopes = checkConsentInput(input, organization.sectorCode, now, texts);
  return grantPartnerAccess(
    db,
    {
      partnerId: input.partnerId,
      organizationId: input.organizationId,
      environment: input.environment,
      scopes,
      purpose: input.purpose,
      consentTextVersion: input.consentTextVersion,
      grantedByUserId: input.grantedByUserId,
      expiresAt: input.expiresAt ?? null,
    },
    now,
  );
}

export async function withdrawOrganizationConsent(
  db: PrismaClient,
  input: { organizationId: string; grantId: string; revokedByUserId: string; reason: string },
  now: Date = new Date(),
) {
  return revokePartnerGrant(db, input, now);
}

/** Human messages for the establishment's administrator; the code stays in the answer. */
export const CONSENT_ERROR_MESSAGES: Record<string, { status: number; message: string }> = {
  PARTNER_CONSENT_TEXT_NOT_PUBLISHED: { status: 409, message: "Le texte de consentement n’est pas encore publié par DTSC. L’autorisation d’un partenaire sera possible après sa publication." },
  PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR: { status: 400, message: "Choisissez au moins une donnée proposée pour votre établissement." },
  PARTNER_GRANT_EXPIRY_INVALID: { status: 400, message: "La date de fin doit être dans le futur." },
  PARTNER_GRANT_EXPIRY_TOO_FAR: { status: 400, message: "Une autorisation dure au plus un an ; vous pourrez la renouveler." },
  PARTNER_GRANT_PURPOSE_INVALID: { status: 400, message: "Indiquez en une phrase à quoi servira l’accès du partenaire." },
  PARTNER_ENVIRONMENT_INVALID: { status: 400, message: "Choisissez l’environnement de test ou de production." },
  PARTNER_NOT_FOUND: { status: 404, message: "Ce partenaire n’existe pas." },
  PARTNER_INACTIVE: { status: 409, message: "Ce partenaire est suspendu par DTSC." },
  ORGANIZATION_INACTIVE: { status: 409, message: "Votre entreprise n’est pas active." },
  PARTNER_GRANT_NOT_FOUND: { status: 404, message: "Cette autorisation est introuvable ou déjà retirée." },
  PARTNER_REASON_INVALID: { status: 400, message: "Indiquez la raison du retrait." },
};

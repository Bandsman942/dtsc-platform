import type { AdminBlockId } from "@/lib/admin-access";
import { adminBlocks, isPositionAdminBlock } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { oncePerRender } from "@/lib/render-cache";
import { CONSOLE_CAPABILITIES, CONSOLE_CAPABILITY_LABELS, consoleCapabilityPermission } from "@/lib/console/console-capability-catalog";

export const DTSC_SPECIAL_PERMISSIONS = {
  SUBMIT_PAST_WORK_PERIOD: "work.past_period.submit",
  VIEW_TEAM_AVAILABILITY: "calendar.team_availability.read",
  OVERRIDE_CALENDAR_CONFLICTS: "calendar.conflicts.override",
  MANAGE_CALENDAR_RESOURCES: "calendar.resources.manage",
  MANAGE_OPERATIONAL_SLA: "operations.sla.manage",
  CHANGE_ANY_OPERATION_STATUS: "operations.status.manage_any",
  MANAGE_COMMERCIAL_MATURITY: "commercial_maturity.manage",
  PROMOTE_COMMERCIAL_READY: "commercial_maturity.promote_commercial",
  DEGRADE_COMMERCIAL_MATURITY: "commercial_maturity.degrade",
} as const;

export type DtscSpecialPermission = (typeof DTSC_SPECIAL_PERMISSIONS)[keyof typeof DTSC_SPECIAL_PERMISSIONS];

export function adminSectionPermission(blockId: AdminBlockId) {
  return `admin.section.${blockId}.read`;
}

/** Exists only for the areas held by a position; the other sections use their Console capabilities. */
export function adminSectionManagePermission(blockId: AdminBlockId) {
  return `admin.section.${blockId}.manage`;
}

const staticPermissionCatalog = [
  {
    code: DTSC_SPECIAL_PERMISSIONS.SUBMIT_PAST_WORK_PERIOD,
    label: "Soumettre une semaine de prestations passée",
    description: "La personne peut envoyer, ou renvoyer, une semaine déjà terminée.",
    category: "Prestations",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.VIEW_TEAM_AVAILABILITY,
    label: "Consulter les disponibilités de l’équipe",
    description: "Jours et heures de travail des collègues.",
    category: "Calendrier",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.OVERRIDE_CALENDAR_CONFLICTS,
    label: "Réserver malgré un conflit de calendrier",
    description: "La personne écrit un motif. Un conflit bloquant reste refusé.",
    category: "Calendrier",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.MANAGE_CALENDAR_RESOURCES,
    label: "Gérer les salles et le matériel",
    description: "Créer, archiver et réserver dans le calendrier.",
    category: "Calendrier",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.MANAGE_OPERATIONAL_SLA,
    label: "Gérer les délais de traitement",
    description: "Régler et suivre les délais de l’espace « Opérations ».",
    category: "Opérations",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.CHANGE_ANY_OPERATION_STATUS,
    label: "Changer l’état de toutes les opérations",
    description: "Y compris celles des autres. Chaque changement est gardé dans le journal.",
    category: "Opérations",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.MANAGE_COMMERCIAL_MATURITY,
    label: "Mettre à jour la maturité des modules",
    description: "Ajouter des preuves et changer d’étape, sauf la dernière.",
    category: "Maturité des modules",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.PROMOTE_COMMERCIAL_READY,
    label: "Déclarer un module prêt à la vente",
    description: "Possible seulement avec la mise en ligne, la recette du propriétaire et les preuves.",
    category: "Maturité des modules",
  },
  {
    code: DTSC_SPECIAL_PERMISSIONS.DEGRADE_COMMERCIAL_MATURITY,
    label: "Retirer un module prêt à la vente",
    description: "Après un incident ou une panne grave, avec sa preuve.",
    category: "Maturité des modules",
  },
] as const;

export const DTSC_INDIVIDUAL_PERMISSION_CATALOG = [
  ...staticPermissionCatalog,
  ...adminBlocks.flatMap((block) => isPositionAdminBlock(block.id) ? [
    {
      code: adminSectionPermission(block.id),
      label: `Consulter « ${block.label} »`,
      description: "Ouvre la consultation. Créer, modifier ou supprimer demande le poste officiel ou la permission « Gérer ».",
      category: "Rubriques de la Console",
    },
    {
      code: adminSectionManagePermission(block.id),
      label: `Gérer « ${block.label} »`,
      description: "Ouvre la consultation, la création, la modification et la suppression. Les validations de paie et de prestations restent au titulaire du poste.",
      category: "Rubriques de la Console",
    },
  ] : [{
    code: adminSectionPermission(block.id),
    label: `Ouvrir « ${block.label} »`,
    description: block.description,
    category: "Rubriques de la Console",
  }]),
  ...Object.values(CONSOLE_CAPABILITIES).map((capability) => ({
    code: consoleCapabilityPermission(capability),
    label: CONSOLE_CAPABILITY_LABELS[capability].fr,
    description: CONSOLE_CAPABILITY_LABELS[capability].fr.startsWith("Consulter") ? "Lecture seule." : "À donner avec « Consulter », qui ouvre la rubrique.",
    category: CONSOLE_CAPABILITY_LABELS[capability].category,
  })),
];

const knownPermissionCodes = new Set(DTSC_INDIVIDUAL_PERMISSION_CATALOG.map((permission) => permission.code));

export function isKnownDtscIndividualPermission(permissionCode: string) {
  return knownPermissionCodes.has(permissionCode);
}

export function buildDtscPermissionGrantKey(input: {
  userId: string;
  permissionCode: string;
  scopeType?: string | null;
  scopeValue?: string | null;
}) {
  return [input.userId, input.permissionCode, input.scopeType || "GLOBAL", input.scopeValue || "*"]
    .map((part) => part.trim().toLowerCase())
    .join(":");
}

export type DtscIndividualPermissionState = { allowed: ReadonlySet<string>; denied: ReadonlySet<string> };

/**
 * Active individual decisions. A refusal always wins, over a grant here and over a role in the callers.
 * A page reads them once, and an API route reads them every time.
 */
export const resolveDtscIndividualPermissionState = oncePerRender(async (userId: string): Promise<DtscIndividualPermissionState> => {
  const now = new Date();
  const grants = await prisma.dtscIndividualPermissionGrant.findMany({
    where: {
      userId,
      revokedAt: null,
      validFrom: { lte: now },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: [{ effect: "asc" }, { updatedAt: "desc" }],
  });

  const denied = new Set(grants.filter((grant) => grant.effect === "DENY").map((grant) => grant.permissionCode));
  const allowed = new Set(grants.filter((grant) => grant.effect === "ALLOW" && !denied.has(grant.permissionCode)).map((grant) => grant.permissionCode));
  return { allowed, denied };
});

export async function resolveDtscIndividualPermissions(userId: string) {
  return (await resolveDtscIndividualPermissionState(userId)).allowed;
}

export async function hasDtscIndividualPermission(userId: string, permissionCode: string) {
  const permissions = await resolveDtscIndividualPermissions(userId);
  return permissions.has(permissionCode);
}

/** What the person's own decisions say about opening a section; null leaves it to the role and the position. */
export function getIndividualSectionDecision(state: DtscIndividualPermissionState, blockId: AdminBlockId) {
  const code = adminSectionPermission(blockId);
  if (state.denied.has(code)) return "DENY" as const;
  // Managing an area includes reading it.
  return state.allowed.has(code) || state.allowed.has(adminSectionManagePermission(blockId)) ? "ALLOW" as const : null;
}

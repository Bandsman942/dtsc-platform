import type { UserRole } from "@prisma/client";

export const adminBlocks = [
  { id: "overview", label: "À traiter et maturité", description: "Décisions en attente, chiffres généraux et maturité des modules." },
  { id: "settings", label: "Réglages", description: "Identité de DTSC, maintenance et limites." },
  { id: "promotions", label: "Bannières", description: "Messages affichés dans l’application et les annonces. Demande aussi « Pages du site et publications »." },
  { id: "publications", label: "Pages du site et publications", description: "Contenus du site public." },
  { id: "users", label: "Comptes", description: "Création, rôles, états et limites." },
  { id: "clientOrganizations", label: "Entreprises", description: "Fiche des entreprises clientes, sans leurs données privées." },
  { id: "billing", label: "Abonnements", description: "Offres, paiements et abonnements." },
  { id: "hrCfo", label: "RH et finances", description: "Employés, budgets, dépenses, factures et paie." },
  { id: "sco", label: "Achats et logistique", description: "Fournisseurs, achats, stocks, équipements et livraisons." },
  { id: "coo", label: "Opérations", description: "Tâches, demandes, blocages et réunions." },
  { id: "ceo", label: "Direction", description: "Objectifs et suivi de la direction." },
  { id: "mpo", label: "Projets", description: "Projets, livrables et risques." },
  { id: "cto", label: "Technique", description: "Projets techniques, incidents et qualité." },
  { id: "la", label: "Juridique", description: "Dossiers, contrats, risques et litiges." },
  { id: "visits", label: "Visites", description: "Fréquentation du site public." },
  { id: "activity", label: "Support", description: "Demandes des clients." },
  { id: "audits", label: "Sécurité et journal", description: "Journal, incidents et connexions." },
] as const;

export type AdminBlockId = (typeof adminBlocks)[number]["id"];

/** Work areas held by an official DTSC position. Reading and managing are two separate permissions there. */
export const positionAdminBlocks = ["hrCfo", "sco", "coo", "ceo", "mpo", "cto", "la"] as const satisfies readonly AdminBlockId[];

export function isPositionAdminBlock(blockId: AdminBlockId) {
  return (positionAdminBlocks as readonly AdminBlockId[]).includes(blockId);
}
export type AdminRoleAccess = Record<Exclude<UserRole, "CLIENT">, AdminBlockId[]>;

const defaultAccess: AdminRoleAccess = {
  ADMIN: adminBlocks.map((block) => block.id),
  MANAGER: ["overview", "publications", "clientOrganizations", "billing", "hrCfo", "sco", "coo", "mpo", "cto", "la", "visits", "activity"],
  SUPPORT: ["overview", "activity", "audits"],
};

export function parseAdminRoleAccess(value: unknown): AdminRoleAccess {
  if (!value || typeof value !== "object") {
    return defaultAccess;
  }

  const record = value as Partial<Record<UserRole, unknown>>;
  const validBlockIds = new Set(adminBlocks.map((block) => block.id));

  return {
    ADMIN: defaultAccess.ADMIN,
    MANAGER: Array.isArray(record.MANAGER)
      ? record.MANAGER.filter((item): item is AdminBlockId => typeof item === "string" && validBlockIds.has(item as AdminBlockId))
      : defaultAccess.MANAGER,
    SUPPORT: Array.isArray(record.SUPPORT)
      ? record.SUPPORT.filter((item): item is AdminBlockId => typeof item === "string" && validBlockIds.has(item as AdminBlockId))
      : defaultAccess.SUPPORT,
  };
}

export function canAccessAdminBlock(role: UserRole, blockId: AdminBlockId, access: AdminRoleAccess) {
  if (role === "ADMIN") {
    return true;
  }
  if (role === "CLIENT") {
    return false;
  }

  return access[role].includes(blockId);
}

export function canAccessAdministration(role: UserRole) {
  return role === "ADMIN" || role === "MANAGER" || role === "SUPPORT";
}

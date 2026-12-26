import "server-only";

import { createHash } from "node:crypto";
import { ensureBillingPlans } from "@/lib/billing";
import { getPlanModuleCatalog } from "@/lib/billing/plan-catalog";
import { getPlanUsageLimits, type OrganizationUsageLimits } from "@/lib/billing/plan-limits";
import { getSaasPlanLabel, resolveSaasPlanCode, type SaasPlanCode } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";

export const BILLING_CATALOG_RELEASE = "2026.09";
export const BILLING_CATALOG_PUBLISHED_AT = "2026-09-03T00:00:00.000Z";

export const PUBLISHED_BILLING_OFFER_IDS = [
  "freemium",
  "starter",
  "growth",
  "premium",
  "org-starter",
  "org-growth",
  "org-premium",
] as const;

type PublishedBillingOfferId = (typeof PUBLISHED_BILLING_OFFER_IDS)[number];

type CommercialCopy = {
  audienceFr: string;
  aiModeFr: string;
  highlightsFr: string[];
  aiModeEn: string;
  highlightsEn: string[];
};

const COMMERCIAL_COPY: Record<PublishedBillingOfferId, CommercialCopy> = {
  freemium: {
    audienceFr: "Utilisateurs qui souhaitent découvrir DTSC avant de passer à un usage professionnel régulier.",
    aiModeFr: "Il répond à quelques questions par jour, à partir d’un document à vous.",
    highlightsFr: ["Accès individuel gratuit", "Assistant DTSC"],
    aiModeEn: "It answers a few questions a day, using one of your documents.",
    highlightsEn: ["Free individual access", "DTSC assistant"],
  },
  starter: {
    audienceFr: "Indépendants, consultants et professionnels avec des besoins IA ponctuels mais réguliers.",
    aiModeFr: "Il répond plus souvent, à partir de vos documents.",
    highlightsFr: ["Usage individuel professionnel", "Plus de questions à l’assistant"],
    aiModeEn: "It answers more often, using your documents.",
    highlightsEn: ["Professional individual use", "More questions to the assistant"],
  },
  growth: {
    audienceFr: "Professionnels qui utilisent DTSC de façon quotidienne pour l’analyse et la documentation.",
    aiModeFr: "Il analyse vos documents et vous aide chaque jour.",
    highlightsFr: ["Usage quotidien", "Analyses avancées"],
    aiModeEn: "It analyzes your documents and helps you every day.",
    highlightsEn: ["Daily use", "Advanced analysis"],
  },
  premium: {
    audienceFr: "Professionnels intensifs qui ont besoin des limites individuelles les plus hautes.",
    aiModeFr: "Il traite de grands volumes de documents, en priorité.",
    highlightsFr: ["Usage intensif", "Les limites individuelles les plus hautes"],
    aiModeEn: "It handles large volumes of documents, with priority.",
    highlightsEn: ["Intensive use", "Highest individual limits"],
  },
  "org-starter": {
    audienceFr: "Petites organisations qui centralisent leurs premières opérations et leur collaboration.",
    aiModeFr: "Il lit, cherche, résume et analyse. Il ne prépare aucune action.",
    highlightsFr: [
      "Administration, collaborateurs, postes, départements et permissions de base",
      "Demandes internes, documents, rapports, tiers, catalogue et projets",
      "Calendrier et appels collaboratifs",
      "Assistant qui lit et analyse les données de l’entreprise",
    ],
    aiModeEn: "It reads, searches, summarizes and analyzes. It does not prepare any action.",
    highlightsEn: ["Administration, staff, positions, departments and basic permissions", "Internal requests, documents, reports, contacts, catalogue and projects", "Calendar and collaborative calls", "Assistant that reads and analyzes company data"],
  },
  "org-growth": {
    audienceFr: "PME et organisations en croissance avec ventes, achats, stocks, RH, projets et finance opérationnelle.",
    aiModeFr: "Il lit, analyse et prépare des actions. Une personne autorisée les confirme.",
    highlightsFr: [
      "Tout ce que contient Essentielle",
      "Ventes, achats, stocks, RH, temps, livrables, actifs et maintenance",
      "Tâches, validations, réunions et finances courantes",
      "Assistant qui prépare des actions à confirmer",
    ],
    aiModeEn: "It reads, analyzes and prepares actions. An authorized person confirms them.",
    highlightsEn: ["Everything in Essential", "Sales, purchasing, stock, HR, time, deliverables, assets and maintenance", "Tasks, approvals, meetings and everyday finance", "Assistant that prepares actions for you to confirm"],
  },
  "org-premium": {
    audienceFr: "Organisations multisites, directions exigeantes et secteurs avancés Health/Pharmacy.",
    aiModeFr: "Il lit, prépare des actions et coordonne plusieurs étapes. Une personne autorisée confirme.",
    highlightsFr: [
      "Tout ce que contient Croissance",
      "Paie, finances et comptabilité avancées",
      "Banque, rapprochement, fiscalité, clôture et états financiers",
      "Contrôles avancés, santé et pharmacie",
    ],
    aiModeEn: "It reads, prepares actions and coordinates several steps. An authorized person confirms.",
    highlightsEn: ["Everything in Growth", "Payroll, advanced finance and accounting", "Banking, reconciliation, tax, closing and financial statements", "Advanced controls, healthcare and pharmacy"],
  },
};

export type PublishedBillingOffer = {
  id: PublishedBillingOfferId;
  name: string;
  slug: string;
  description: string;
  audience: "PERSONAL" | "ORGANIZATION";
  priceUsd: number;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
  maxKnowledgeSources: number;
  isActive: boolean;
  sortOrder: number;
  capabilityCode: SaasPlanCode;
  capabilityLabel: string;
  /** Alias de compatibilité UI : la valeur vient toujours de BillingPlan.description. */
  positioningFr: string;
  audienceFr: string;
  aiModeFr: string;
  highlightsFr: string[];
  /** Written in the Console. null: the French text is shown, declared as French (`offerText`). */
  nameEn: string | null;
  descriptionEn: string | null;
  aiModeEn: string;
  highlightsEn: string[];
  organizationLimits: OrganizationUsageLimits | null;
  moduleCatalog: ReturnType<typeof getPlanModuleCatalog> | null;
  offerVersion: number;
  updatedAt: string;
};

export type PublishedBillingCatalog = {
  release: string;
  releaseId: string;
  revision: string;
  publishedAt: string;
  offers: PublishedBillingOffer[];
};

function isPublishedOfferId(value: string): value is PublishedBillingOfferId {
  return (PUBLISHED_BILLING_OFFER_IDS as readonly string[]).includes(value);
}

function organizationLimitsForOffer(planCode: SaasPlanCode, dailyMessageLimit: number, dailyTokenLimit: number, maxKnowledgeSources: number) {
  const defaults = getPlanUsageLimits(planCode);
  return {
    ...defaults,
    maxEnterpriseAiMonthlyMessages: Math.max(1, dailyMessageLimit) * 30,
    maxEnterpriseAiMonthlyTokens: Math.max(1, dailyTokenLimit) * 30,
    maxEnterpriseAiKnowledgeSources: Math.max(0, maxKnowledgeSources),
  } satisfies OrganizationUsageLimits;
}

export async function getPublishedBillingCatalog(options: { includeInactive?: boolean; locale?: "fr" | "en" } = {}): Promise<PublishedBillingCatalog> {
  await ensureBillingPlans();
  const plans = await prisma.billingPlan.findMany({
    where: {
      id: { in: [...PUBLISHED_BILLING_OFFER_IDS] },
      ...(options.includeInactive ? {} : { isActive: true }),
    },
    orderBy: [{ sortOrder: "asc" }, { priceUsd: "asc" }],
    include: {
      versions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { version: true },
      },
    },
  });

  const offers = plans.flatMap((plan): PublishedBillingOffer[] => {
    if (!isPublishedOfferId(plan.id)) return [];
    const capabilityCode = resolveSaasPlanCode(plan);
    const copy = COMMERCIAL_COPY[plan.id];
    const maxKnowledgeSources = Math.max(0, plan.maxDocuments);
    const organizationLimits = plan.audience === "ORGANIZATION"
      ? organizationLimitsForOffer(capabilityCode, plan.dailyMessageLimit, plan.dailyTokenLimit, maxKnowledgeSources)
      : null;
    return [{
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      description: plan.description,
      audience: plan.audience === "ORGANIZATION" ? "ORGANIZATION" : "PERSONAL",
      priceUsd: Number(plan.priceUsd),
      dailyMessageLimit: plan.dailyMessageLimit,
      dailyTokenLimit: plan.dailyTokenLimit,
      maxKnowledgeSources,
      isActive: plan.isActive,
      sortOrder: plan.sortOrder,
      capabilityCode,
      capabilityLabel: getSaasPlanLabel(capabilityCode, "fr"),
      positioningFr: plan.description,
      audienceFr: copy.audienceFr,
      aiModeFr: copy.aiModeFr,
      highlightsFr: copy.highlightsFr,
      nameEn: plan.nameEn,
      descriptionEn: plan.descriptionEn,
      aiModeEn: copy.aiModeEn,
      highlightsEn: copy.highlightsEn,
      organizationLimits,
      moduleCatalog: plan.audience === "ORGANIZATION" ? getPlanModuleCatalog(capabilityCode, options.locale || "fr") : null,
      offerVersion: plan.versions[0]?.version || 0,
      updatedAt: plan.updatedAt.toISOString(),
    }];
  });

  const revisionInput = offers.map((offer) => ({
    id: offer.id,
    name: offer.name,
    nameEn: offer.nameEn,
    description: offer.description,
    descriptionEn: offer.descriptionEn,
    offerVersion: offer.offerVersion,
    updatedAt: offer.updatedAt,
    priceUsd: offer.priceUsd,
    dailyMessageLimit: offer.dailyMessageLimit,
    dailyTokenLimit: offer.dailyTokenLimit,
    maxKnowledgeSources: offer.maxKnowledgeSources,
    isActive: offer.isActive,
  }));
  const revision = createHash("sha256").update(JSON.stringify(revisionInput)).digest("hex").slice(0, 12);

  return {
    release: BILLING_CATALOG_RELEASE,
    releaseId: `${BILLING_CATALOG_RELEASE}-${revision}`,
    revision,
    publishedAt: BILLING_CATALOG_PUBLISHED_AT,
    offers,
  };
}

function storageLabel(maxStorageMb: number) {
  if (maxStorageMb >= 1024) return `${Math.round(maxStorageMb / 1024)} Go`;
  return `${maxStorageMb} Mo`;
}

export function formatPublishedBillingCatalogForAi(catalog: PublishedBillingCatalog) {
  const lines = catalog.offers.map((offer) => {
    const common = `${offer.name}: ${offer.description} ${offer.priceUsd === 0 ? "Gratuit" : `${offer.priceUsd.toFixed(2)} USD/mois`}; ${offer.dailyMessageLimit.toLocaleString("fr-FR")} messages IA/jour; ${offer.dailyTokenLimit.toLocaleString("fr-FR")} tokens/jour; ${offer.maxKnowledgeSources.toLocaleString("fr-FR")} sources de connaissance IA.`;
    const english = [offer.nameEn ? ` Nom en anglais: ${offer.nameEn}.` : "", offer.descriptionEn ? ` Description en anglais: ${offer.descriptionEn}` : ""].join("");
    if (!offer.organizationLimits) return `- ${common}${english}`;
    const limits = offer.organizationLimits;
    return `- ${common} ${limits.maxUsers.toLocaleString("fr-FR")} utilisateurs; ${storageLabel(limits.maxStorageMb)} de stockage; ${limits.maxMonthlyCallMinutes.toLocaleString("fr-FR")} min d’appels/mois; ${limits.maxActiveModules.toLocaleString("fr-FR")} modules actifs; ${limits.maxDocuments.toLocaleString("fr-FR")} documents métier. Mode IA: ${offer.aiModeFr}${english}`;
  });
  return [
    `CATALOGUE COMMERCIAL DTSC PUBLIÉ — release ${catalog.releaseId}.`,
    "Ce catalogue est l’autorité commerciale courante pour les noms d’offres, descriptions, prix et quotas. Les prix ci-dessous sont des prix d’abonnement DTSC Platform, pas des devis de prestation de conseil.",
    "Dans une réponse en anglais, cite une offre par son nom en anglais. Sans nom en anglais, garde le nom français tel quel.",
    ...lines,
    "Pour une organisation, les permissions, le rôle, les modules activés, le secteur et l’état de l’abonnement restent obligatoires même si une capacité est incluse commercialement.",
  ].join("\n");
}

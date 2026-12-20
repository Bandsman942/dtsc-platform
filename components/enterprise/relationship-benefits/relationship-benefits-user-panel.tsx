"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  CircleDollarSign,
  Clock3,
  FileText,
  Gift,
  Layers3,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { notifyToast } from "@/lib/client-toast";

type BenefitItem = {
  id: string;
  code: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  benefitType: string;
  valueType: string;
  valueDecimal: number | null;
  currencyCode: string | null;
  minimumAmount: number | null;
  actionCode: string;
  actionLabelFr: string | null;
  actionLabelEn: string | null;
  targetModuleCode: string | null;
  stackable: boolean;
  startsAt: string | null;
  endsAt: string | null;
  usable: boolean;
  totalRemaining: number | null;
  periodRemaining: number | null;
  usagePeriodDays: number | null;
  requiresBusinessContext: boolean;
  executionMode: "AUTO_RETAIL" | "REQUEST_ONLY";
};

type BenefitRequest = {
  id: string;
  benefitId: string;
  benefitNameFr: string;
  benefitNameEn: string;
  actionCode: string;
  status: string;
  note: string | null;
  organizationNote: string | null;
  requestedAt: string;
  decidedAt: string | null;
  consumedAt: string | null;
  cancelledAt: string | null;
  revision: number;
  executionMode: string;
  effectModuleCode: string | null;
  effectEntityType: string | null;
  effectEntityId: string | null;
  effectAmount: number | null;
  effectCurrencyCode: string | null;
  executedAt: string | null;
  canCancel: boolean;
};

type Snapshot = {
  access: {
    allowed: boolean;
    capabilities: string[];
    message: string;
  };
  items: BenefitItem[];
  requests: BenefitRequest[];
  historyHasMore?: boolean;
  retail: null | {
    loyalty: Array<{
      id: string;
      programNameFr: string;
      programNameEn: string;
      currencyCode: string;
      pointsBalance: number;
      lifetimeEarned: number;
      lifetimeRedeemed: number;
      tierCode: string | null;
    }>;
    storedValue: Array<{
      id: string;
      accountType: string;
      displayCode: string;
      currencyCode: string;
      balance: number;
      expiresAt: string | null;
    }>;
  };
};

const CAPABILITY_COPY: Record<string, { fr: string; en: string; icon: typeof ShieldCheck }> = {
  RELATIONSHIP_SUMMARY: { fr: "Synthèse de la relation", en: "Relationship summary", icon: ShieldCheck },
  TARGETED_NOTIFICATIONS: { fr: "Notifications ciblées", en: "Targeted notifications", icon: Layers3 },
  SHARED_DOCUMENTS: { fr: "Documents partagés", en: "Shared documents", icon: FileText },
  CUSTOMER_SERVICES: { fr: "Services client", en: "Customer services", icon: Layers3 },
  SUPPLIER_SERVICES: { fr: "Services fournisseur", en: "Supplier services", icon: Layers3 },
  EMPLOYEE_SERVICES: { fr: "Services employé", en: "Employee services", icon: Layers3 },
  COLLABORATOR_SERVICES: { fr: "Services collaborateur", en: "Collaborator services", icon: Layers3 },
  ENTERPRISE_BENEFITS: { fr: "Avantages entreprise", en: "Enterprise benefits", icon: BadgePercent },
};

function formatValue(item: BenefitItem, locale: "fr" | "en") {
  if (item.valueDecimal === null) return null;
  if (item.valueType === "PERCENT") return `${item.valueDecimal}%`;
  if (item.valueType === "AMOUNT" && item.currencyCode) {
    return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", {
      style: "currency",
      currency: item.currencyCode,
      maximumFractionDigits: 2,
    }).format(item.valueDecimal);
  }
  if (item.valueType === "POINTS") return `${item.valueDecimal} pts`;
  return String(item.valueDecimal);
}

function humanAction(item: BenefitItem, locale: "fr" | "en") {
  return locale === "en"
    ? item.actionLabelEn ||
        (item.actionCode === "BOOK"
          ? "Request booking"
          : item.actionCode === "CONTACT"
            ? "Contact"
            : item.actionCode === "CLAIM"
              ? "Request use"
              : "Request")
    : item.actionLabelFr ||
        (item.actionCode === "BOOK"
          ? "Demander une réservation"
          : item.actionCode === "CONTACT"
            ? "Contacter"
            : item.actionCode === "CLAIM"
              ? "Demander l’utilisation"
              : "Demander");
}

function requestStatus(status: string, locale: "fr" | "en") {
  const fr: Record<string, string> = {
    REQUESTED: "Demandée",
    APPROVED: "Approuvée",
    REJECTED: "Refusée",
    CONSUMED: "Appliquée",
    CANCELLED: "Annulée",
  };
  const en: Record<string, string> = {
    REQUESTED: "Requested",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    CONSUMED: "Applied",
    CANCELLED: "Cancelled",
  };
  return (locale === "en" ? en : fr)[status] || status;
}

function requestTone(status: string): StatusBadgeTone {
  if (status === "APPROVED" || status === "CONSUMED") return "success";
  if (status === "REQUESTED") return "warning";
  if (status === "REJECTED") return "danger";
  return "neutral";
}

export function RelationshipBenefitsUserPanel({
  organizationId,
  identityLinkId,
  usageOnly = false,
  timezone,
}: {
  usageOnly?: boolean;
  timezone?: string;
  organizationId: string;
  identityLinkId: string;
}) {
  const locale = useAppLocale() === "en" ? "en" : "fr";
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const generation = useRef(0);
  const mutationLock = useRef(false);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setSnapshot(null);
    setLoadError(false);
    try {
      const response = await fetch(
        `/api/account/enterprise-relationships/${encodeURIComponent(organizationId)}/benefits?identityLinkId=${encodeURIComponent(identityLinkId)}`,
        { cache: "no-store" },
      );
      const body = (await response.json().catch(() => null)) as Snapshot | { message?: string } | null;
      if (!response.ok) {
        throw new Error(
          (body as { message?: string } | null)?.message ||
            (locale === "en" ? "Benefits could not be loaded." : "Les avantages n’ont pas pu être chargés."),
        );
      }
      if (current !== generation.current) return;
      if (!body || !("access" in body)) throw new Error("Invalid response");
      setSnapshot(body as Snapshot);
    } catch (error) {
      if (current !== generation.current) return;
      setLoadError(true);
      notifyToast(
        error instanceof Error
          ? error.message
          : locale === "en"
            ? "Benefits could not be loaded."
            : "Les avantages n’ont pas pu être chargés.",
        "error",
      );
      setSnapshot(null);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [organizationId, identityLinkId, locale]);

  useEffect(() => {
    const pendingGeneration = generation;
    void load();
    return () => { pendingGeneration.current++; };
  }, [load]);

  async function requestBenefit(item: BenefitItem) {
    if (mutationLock.current || loading || !snapshot?.access.allowed || !item.usable) return;
    mutationLock.current = true;
    setBusyId(item.id);
    try {
      const response = await fetch(
        `/api/account/enterprise-relationships/${encodeURIComponent(organizationId)}/benefits`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            identityLinkId,
            benefitId: item.id,
            idempotencyKey:
              typeof crypto !== "undefined" && "randomUUID" in crypto
                ? `benefit:${crypto.randomUUID()}`
                : `benefit:${Date.now()}:${item.id}`,
          }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body?.message ||
            (locale === "en" ? "The request could not be sent." : "La demande n’a pas pu être envoyée."),
        );
      }
      notifyToast(body?.message || (locale === "en" ? "Request sent." : "Demande envoyée."), "success");
      await load();
    } catch (error) {
      notifyToast(
        error instanceof Error
          ? error.message
          : locale === "en"
            ? "The request could not be sent."
            : "La demande n’a pas pu être envoyée.",
        "error",
      );
    } finally {
      mutationLock.current = false;
      setBusyId(null);
    }
  }

  async function cancelRequest(request: BenefitRequest) {
    if (mutationLock.current || loading || !snapshot?.access.allowed || !request.canCancel) return;
    mutationLock.current = true;
    setBusyId(`request:${request.id}`);
    try {
      const response = await fetch(
        `/api/account/enterprise-relationships/${encodeURIComponent(organizationId)}/benefits`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            identityLinkId,
            usageId: request.id,
            revision: request.revision,
          }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body?.message ||
            (locale === "en" ? "The request could not be cancelled." : "La demande n’a pas pu être annulée."),
        );
      }
      notifyToast(
        body?.message || (locale === "en" ? "Benefit request cancelled." : "Demande d’avantage annulée."),
        "success",
      );
      await load();
    } catch (error) {
      notifyToast(
        error instanceof Error
          ? error.message
          : locale === "en"
            ? "The request could not be cancelled."
            : "La demande n’a pas pu être annulée.",
        "error",
      );
    } finally {
      mutationLock.current = false;
      setBusyId(null);
    }
  }

  const capabilities = useMemo(
    () =>
      (snapshot?.access.capabilities || [])
        .map((code) => ({ code, copy: CAPABILITY_COPY[code] }))
        .filter((item): item is { code: string; copy: { fr: string; en: string; icon: typeof ShieldCheck } } => Boolean(item.copy)),
    [snapshot?.access.capabilities],
  );
  const hasRetail = Boolean(
    snapshot?.retail && (snapshot.retail.loyalty.length || snapshot.retail.storedValue.length),
  );
  const empty = useMemo(
    () =>
      !loading &&
      snapshot?.access.allowed &&
      snapshot.items.length === 0 &&
      snapshot.requests.length === 0 &&
      !hasRetail,
    [hasRetail, loading, snapshot],
  );

  return (
    <section data-relationship-benefits className="min-w-0 border-y border-dtsc-border py-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.08em] text-cyan-700 dark:text-cyan-300">
            {locale === "en" ? "Relationship benefits" : "Avantages de la relation"}
          </p>
          <h3 className="mt-1 text-lg font-black text-dtsc-ink">
            {locale === "en"
              ? "Your available services and benefits"
              : "Vos services et avantages disponibles"}
          </h3>
          <p className="mt-1 text-sm leading-6 text-dtsc-muted">
            {locale === "en"
              ? "Eligibility is checked again by the server when you act."
              : "Votre éligibilité est revérifiée par le serveur au moment de chaque action."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void load()}
          aria-label={locale === "en" ? "Refresh benefits" : "Actualiser les avantages"}
          aria-busy={loading}
          disabled={loading || busyId !== null}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : locale === "en" ? (
            "Refresh"
          ) : (
            "Actualiser"
          )}
        </Button>
      </div>

      {loading ? (
        <div className="mt-5 flex min-h-28 items-center justify-center text-sm font-semibold text-dtsc-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          {locale === "en" ? "Resolving benefits…" : "Résolution des avantages…"}
        </div>
      ) : null}

      {loadError ? <p role="alert" className="mt-4 break-words text-sm text-red-700 dark:text-red-300">{locale === "en" ? "Benefits could not be loaded. Refresh to retry." : "Les avantages n’ont pas pu être chargés. Actualisez pour réessayer."}</p> : null}
      {snapshot && !snapshot.access.allowed ? <p role="status" className="mt-4 break-words text-sm text-dtsc-muted">{locale === "en" ? "This relationship does not currently grant access to benefits." : "Cette relation ne donne actuellement pas accès aux avantages."}</p> : null}
      {snapshot?.historyHasMore ? <p className="mt-4 text-xs text-dtsc-muted">{locale === "en" ? "History is limited to the latest 100 entries; quotas include the full ledger." : "Historique limité aux 100 dernières entrées ; les quotas tiennent compte de tout le registre."}</p> : null}

      {capabilities.length ? (
        <div className="mt-5">
          <h4 className="font-black text-dtsc-ink">
            {locale === "en" ? "Authorized relationship services" : "Services autorisés par la relation"}
          </h4>
          <div className="mt-3 flex min-w-0 flex-wrap gap-2">
            {capabilities.map(({ code, copy }) => {
              const Icon = copy.icon;
              return (
                <span
                  key={code}
                  className="inline-flex min-w-0 items-center gap-2 rounded-full border border-dtsc-border bg-dtsc-page/60 px-3 py-2 text-xs font-bold text-dtsc-ink"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-300" />
                  <span className="break-words">{locale === "en" ? copy.en : copy.fr}</span>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      {empty ? (
        <div className="mt-3 border-y border-dashed border-dtsc-border py-3 text-sm leading-6 text-dtsc-muted">
          {locale === "en"
            ? "No benefit is currently available for this active relationship."
            : "Aucun avantage n’est actuellement disponible pour cette relation active."}
        </div>
      ) : null}

      {usageOnly && snapshot?.access.allowed && !snapshot.requests.length && !hasRetail && !empty && <p>{locale==="en"?"No usage recorded.":"Aucune consommation enregistrée."}</p>}
      {!usageOnly && snapshot?.items.length ? (
        <div className="mt-4 grid min-w-0 gap-2">
          <h4 className="font-black text-dtsc-ink">
            {locale === "en" ? "Available benefits" : "Avantages disponibles"}
          </h4>
          {snapshot.items.map((item) => {
            const value = formatValue(item, locale);
            return (
              <article
                key={item.id}
                className="min-w-0 border-b border-dtsc-border py-3"
              >
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <BadgePercent className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                      <h5 className="break-words font-black text-dtsc-ink">
                        {locale === "en" ? item.nameEn : item.nameFr}
                      </h5>
                    </div>
                    <p className="mt-2 break-words text-sm leading-6 text-dtsc-muted">
                      {locale === "en" ? item.descriptionEn : item.descriptionFr}
                    </p>
                  </div>
                  {value ? (
                    <strong className="rounded-full bg-cyan-500/10 px-3 py-1 text-sm text-cyan-700 dark:text-cyan-300">
                      {value}
                    </strong>
                  ) : null}
                </div>
                <div className="mt-3 flex min-w-0 flex-wrap gap-2 text-xs font-semibold text-dtsc-muted">
                  {item.totalRemaining !== null ? (
                    <span>
                      {locale === "en"
                        ? `${item.totalRemaining} remaining`
                        : `${item.totalRemaining} restante(s)`}
                    </span>
                  ) : null}
                  {item.periodRemaining !== null ? (
                    <span>
                      ·{" "}
                      {locale === "en"
                        ? `${item.periodRemaining} in current period`
                        : `${item.periodRemaining} sur la période`}
                    </span>
                  ) : null}
                  {item.endsAt ? (
                    <span>
                      · {locale === "en" ? "Until" : "Jusqu’au"}{" "}
                      {new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", {
                        dateStyle: "medium", timeZone: timezone,
                      }).format(new Date(item.endsAt))}
                    </span>
                  ) : null}
                  {item.minimumAmount !== null && item.currencyCode ? (
                    <span>
                      · {locale === "en" ? "Minimum" : "Minimum"}{" "}
                      {new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", {
                        style: "currency",
                        currency: item.currencyCode,
                      }).format(item.minimumAmount)}
                    </span>
                  ) : null}
                </div>
                {item.executionMode === "AUTO_RETAIL" ? (
                  <p className="mt-2 border-l-2 border-cyan-500/50 pl-2 text-xs font-semibold leading-5 text-dtsc-muted">
                    {locale === "en"
                      ? "This benefit is applied automatically by the server at Retail POS when the transaction meets its conditions. No separate claim is required."
                      : "Cet avantage est appliqué automatiquement par le serveur au point de vente Retail lorsque l’opération respecte ses conditions. Aucune demande séparée n’est nécessaire."}
                  </p>
                ) : item.requiresBusinessContext ? (
                  <p className="mt-2 border-l-2 border-dtsc-border pl-2 text-xs font-semibold leading-5 text-dtsc-muted">
                    {locale === "en"
                      ? "Final eligibility depends on the business operation. The server checks the module, amount, currency and conditions again before execution."
                      : "L’éligibilité finale dépend de l’opération métier. Le serveur revérifie le module, le montant, la devise et les conditions avant exécution."}
                  </p>
                ) : null}
                {item.actionCode !== "NONE" ? (
                  <div data-responsive-actions className="mt-4">
                    <Button
                      type="button"
                      onClick={() => void requestBenefit(item)}
                      disabled={loading || !snapshot.access.allowed || !item.usable || busyId !== null}
                    >
                      {busyId === item.id ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="mr-2 h-4 w-4" />
                      )}
                      {item.usable
                        ? humanAction(item, locale)
                        : locale === "en"
                          ? "Limit reached"
                          : "Limite atteinte"}
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}

      {snapshot?.requests.length ? (
        <div className="mt-4 grid min-w-0 gap-2">
          <h4 className="font-black text-dtsc-ink">
            {locale === "en" ? "My benefit requests" : "Mes demandes d’avantages"}
          </h4>
          {snapshot.requests.map((request) => (
            <article
              key={request.id}
              className="min-w-0 border-b border-dtsc-border py-3"
            >
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <Clock3 className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                    <h5 className="break-words font-black text-dtsc-ink">
                      {locale === "en" ? request.benefitNameEn : request.benefitNameFr}
                    </h5>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-dtsc-muted">
                    {new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", {
                      dateStyle: "medium", timeZone: timezone,
                      timeStyle: "short",
                    }).format(new Date(request.requestedAt))}
                  </p>
                  {request.organizationNote ? (
                    <p className="mt-2 break-words text-sm leading-6 text-dtsc-muted">
                      {request.organizationNote}
                    </p>
                  ) : null}
                  {request.executionMode === "AUTO_RETAIL_OMNICHANNEL" && request.status === "REQUESTED" ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-cyan-700 dark:text-cyan-300">
                      {locale === "en"
                        ? `Discount reserved on an omnichannel order (${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}). It is not consumed until delivery is complete.`
                        : `Remise réservée sur une commande omnicanale (${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}). Elle sera consommée uniquement après livraison complète.`}
                    </p>
                  ) : null}
                  {request.executionMode === "AUTO_RETAIL_OMNICHANNEL_CASHBACK" && request.status === "REQUESTED" ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-cyan-700 dark:text-cyan-300">
                      {locale === "en"
                        ? `Omnichannel cashback reserved (${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}). Store credit is granted only after confirmed full payment and accepted delivery.`
                        : `Cashback omnicanal réservé (${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}). L’avoir sera crédité uniquement après paiement intégral confirmé et livraison acceptée.`}
                    </p>
                  ) : null}
                  {request.status === "APPROVED" && !request.executedAt ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-dtsc-muted">
                      {locale === "en"
                        ? "Approved. It will be shown as applied only after a verified business execution."
                        : "Approuvé. Il sera affiché comme appliqué uniquement après une exécution métier vérifiée."}
                    </p>
                  ) : null}
                  {["AUTO_RETAIL_CASHBACK", "AUTO_RETAIL_OMNICHANNEL_CASHBACK"].includes(request.executionMode) && request.effectEntityId && request.executedAt && ["CONSUMED", "CANCELLED"].includes(request.status) ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-cyan-700 dark:text-cyan-300">
                      {locale === "en"
                        ? `${request.status === "CANCELLED" ? "Reversed" : "Credited"}: ${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""} in store credit (not cash) · ${request.executedAt ? new Date(request.executedAt).toLocaleDateString("en-GB",{timeZone:timezone}) : ""}`
                        : `${request.status === "CANCELLED" ? "Réversé" : "Crédité"} : ${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""} en avoir magasin (pas en espèces) · ${request.executedAt ? new Date(request.executedAt).toLocaleDateString("fr-FR",{timeZone:timezone}) : ""}`}
                    </p>
                  ) : request.executionMode === "AUTO_RETAIL_LOYALTY" && request.effectEntityId && ["CONSUMED", "CANCELLED"].includes(request.status) ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-cyan-700 dark:text-cyan-300">
                      {locale === "en"
                        ? `${request.status === "CANCELLED" ? "Reversed" : "Earned"} ${request.effectAmount ?? "—"} loyalty points · ${request.executedAt ? new Date(request.executedAt).toLocaleDateString("en-GB",{timeZone:timezone}) : ""}`
                        : `${request.status === "CANCELLED" ? "Annulés" : "Gagnés"} : ${request.effectAmount ?? "—"} points de fidélité · ${request.executedAt ? new Date(request.executedAt).toLocaleDateString("fr-FR",{timeZone:timezone}) : ""}`}
                    </p>
                  ) : request.status === "CONSUMED" && request.effectEntityId ? (
                    <p className="mt-2 text-xs font-semibold leading-5 text-cyan-700 dark:text-cyan-300">
                      {locale === "en"
                        ? `Applied by ${request.effectModuleCode || "business module"} · ${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}`
                        : `Appliqué par ${request.effectModuleCode || "module métier"} · ${request.effectAmount ?? "—"} ${request.effectCurrencyCode || ""}`}
                    </p>
                  ) : null}
                </div>
                <StatusBadge tone={requestTone(request.status)}>
                  {["AUTO_RETAIL_OMNICHANNEL", "AUTO_RETAIL_OMNICHANNEL_CASHBACK"].includes(request.executionMode) && request.status === "REQUESTED"
                    ? locale === "en" ? "Reserved" : "Réservée"
                    : requestStatus(request.status, locale)}
                </StatusBadge>
              </div>
              {request.canCancel ? (
                <div data-responsive-actions className="mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void cancelRequest(request)}
                    disabled={loading || !snapshot.access.allowed || busyId !== null}
                  >
                    {busyId === `request:${request.id}` ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <X className="mr-2 h-4 w-4" />
                    )}
                    {locale === "en" ? "Cancel request" : "Annuler la demande"}
                  </Button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {snapshot?.retail?.loyalty.length ? (
        <div className="mt-4 grid min-w-0 gap-2">
          <h4 className="font-black text-dtsc-ink">
            {locale === "en" ? "Retail loyalty" : "Fidélité Retail"}
          </h4>
          {snapshot.retail.loyalty.map((account) => (
            <div
              key={account.id}
              className="min-w-0 border-b border-dtsc-border py-3"
            >
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
                <strong className="text-dtsc-ink">
                  {locale === "en" ? account.programNameEn : account.programNameFr}
                </strong>
              </div>
              <p className="mt-2 text-sm text-dtsc-muted">
                <strong className="text-dtsc-ink">{account.pointsBalance}</strong>{" "}
                {locale === "en" ? "points available" : "points disponibles"}
                {account.tierCode ? ` · ${account.tierCode}` : ""}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {snapshot?.retail?.storedValue.length ? (
        <div className="mt-4 grid min-w-0 gap-2">
          <h4 className="font-black text-dtsc-ink">
            {locale === "en" ? "Gift cards and credits" : "Cartes-cadeaux et avoirs"}
          </h4>
          {snapshot.retail.storedValue.map((account) => (
            <div
              key={account.id}
              className="min-w-0 border-b border-dtsc-border py-3"
            >
              <div className="flex items-center gap-2">
                <CircleDollarSign className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
                <strong className="text-dtsc-ink">{account.displayCode}</strong>
              </div>
              <p className="mt-2 text-sm text-dtsc-muted">
                {new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", {
                  style: "currency",
                  currency: account.currencyCode,
                }).format(account.balance)}
              </p>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

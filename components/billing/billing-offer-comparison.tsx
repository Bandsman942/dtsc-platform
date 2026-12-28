"use client";

import { useState } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translate } from "@/lib/i18n";

type Audience = "PERSONAL" | "ORGANIZATION";
type Offer = {
  id: string; name: string; nameLang?: "fr"; audience: Audience; priceUsd: number;
  dailyMessageLimit: number; dailyTokenLimit: number; maxKnowledgeSources: number;
  maxUsers: number | null; maxDocuments: number | null; maxStorageMb: number | null;
};

export function BillingOfferComparison({ offers, initialAudience, personalPlanId, organizationPlanId, organizationCheckoutAvailable }: {
  offers: Offer[]; initialAudience: Audience; personalPlanId: string | null; organizationPlanId: string | null; organizationCheckoutAvailable: boolean;
}) {
  const locale = useAppLocale();
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const numbers = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR");
  const money = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { style: "currency", currency: "USD", currencyDisplay: "code" });
  const [audience, setAudience] = useState<Audience>(initialAudience);
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const available = offers.filter(offer => offer.audience === audience);
  const currentId = audience === "PERSONAL" ? personalPlanId : organizationPlanId;
  const left = available.find(offer => offer.id === leftId) || available.find(offer => offer.id === currentId) || available[0];
  const right = available.find(offer => offer.id === rightId && offer.id !== left?.id) || available.find(offer => offer.id !== left?.id);
  const price = (offer: Offer) => offer.priceUsd === 0 ? t("free") : `${money.format(offer.priceUsd)} / ${t("month")}`;
  const value = (offer: Offer, key: keyof Offer) => {
    const raw = offer[key];
    if (raw === null || typeof raw !== "number") return t("unknown");
    return key === "maxStorageMb" ? `${numbers.format(raw >= 1024 ? raw / 1024 : raw)} ${t(raw >= 1024 ? "gb" : "mb")}` : numbers.format(raw);
  };
  return (
    <div className="min-w-0 max-w-full space-y-3">
      <div role="group" aria-label={t("compare")} className="grid min-w-0 grid-cols-2 gap-1 rounded-xl border border-dtsc-border bg-dtsc-surface p-1">
        {(["PERSONAL", "ORGANIZATION"] as const).map(item => (
          <button key={item} type="button" aria-pressed={audience === item} onClick={() => { setAudience(item); setLeftId(""); setRightId(""); }}
            className={`min-h-11 min-w-0 break-words rounded-lg border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus focus-visible:ring-offset-2 focus-visible:ring-offset-dtsc-surface ${audience === item ? "border-blue-800 bg-blue-800 text-white dark:border-sky-300 dark:bg-sky-300 dark:text-slate-950" : "border-dtsc-border bg-dtsc-surface text-dtsc-ink hover:underline underline-offset-4"}`}>{item === "PERSONAL" ? t("personal") : t("organizationPlans")}</button>
        ))}
      </div>
      {!left ? <p role="status" className="text-sm text-dtsc-muted">{t("noOffers")}</p> : <>
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:ml-[40%]">
          {[left, right].map((offer, index) => offer ? (
            <div key={index} className="min-w-0 space-y-2 border-b border-dtsc-border pb-2">
              <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">
                {index === 0 ? t("firstOffer") : t("secondOffer")}
                <select value={offer.id} onChange={event => index === 0 ? setLeftId(event.target.value) : setRightId(event.target.value)}
                  className="min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink focus-visible:ring-2 focus-visible:ring-dtsc-focus">
                  {available.filter(candidate => index === 0 || candidate.id !== left.id).map(candidate => <option key={candidate.id} value={candidate.id} lang={candidate.nameLang}>{candidate.name}</option>)}
                </select>
              </label>
              <p className="break-words text-base font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{price(offer)}</p>
              {offer.id === currentId ? <StatusBadge tone="success">{t("currentOffer")}</StatusBadge> : null}
            </div>
          ) : null)}
        </div>
        <dl className="min-w-0 divide-y divide-dtsc-border">
          {([
            ["messagesDaily", "dailyMessageLimit"], ["tokensDaily", "dailyTokenLimit"], ["sources", "maxKnowledgeSources"],
            ...(audience === "ORGANIZATION" ? [["users", "maxUsers"], ["businessDocuments", "maxDocuments"], ["storage", "maxStorageMb"]] : []),
          ] as [string, keyof Offer][]).map(([label, key]) => (
            <div key={key} className="grid min-w-0 grid-cols-2 items-center gap-2 py-2 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)]">
              <dt className="col-span-2 min-w-0 break-words text-dtsc-muted sm:col-span-1">{t(label)}</dt>
              <dd className="min-w-0 break-words text-right font-semibold tabular-nums text-dtsc-ink">{value(left, key)}</dd>
              <dd className="min-w-0 break-words text-right font-semibold tabular-nums text-dtsc-ink">{right ? value(right, key) : "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-dtsc-muted">{t("comparisonNote")}</p>
        {audience === "PERSONAL" || organizationCheckoutAvailable ? <a className="inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-dtsc-focus" href={audience === "PERSONAL" ? "#offres-renouvellement-personnel" : "#offres-renouvellement-entreprise"}>{t("viewOfferActions")}</a> : null}
      </>}
    </div>
  );
}

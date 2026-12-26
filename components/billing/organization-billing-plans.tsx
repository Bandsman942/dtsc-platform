"use client";

import { useRef, useState } from "react";
import { Building2, CheckCircle2, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastInfo } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";
import { getExperienceCopy } from "@/lib/experience-i18n";

type OrganizationPlan = {
  id: string;
  name: string;
  /** "fr" when the French text stands in for a missing translation. */
  nameLang?: "fr";
  description: string;
  descriptionLang?: "fr";
  priceUsd: number;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
  maxDocuments: number;
};

export function OrganizationBillingPlans({
  plans,
  activePlanId,
  paymentAvailable,
  canManage,
  renewablePlanId,
}: {
  plans: OrganizationPlan[];
  activePlanId?: string;
  paymentAvailable: boolean;
  canManage: boolean;
  renewablePlanId?: string;
}) {
  const locale = useAppLocale();
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const number = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR");
  const money = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { style: "currency", currency: "USD", currencyDisplay: "code" });
  const renewalCopy = getExperienceCopy(locale).renewal;
  const submitting = useRef(false);
  const [walletId, setWalletId] = useState("");
  const [provider, setProvider] = useState<"MPESA" | "AIRTEL" | "ORANGE">("MPESA");
  const [pendingPlanId, setPendingPlanId] = useState("");
  const checkoutRequestIdRef = useRef("");

  async function checkout(planId: string) {
    if (submitting.current) return;
    if (!canManage) {
      toastError(renewalCopy.noManage);
      return;
    }
    if (!paymentAvailable) {
      toastInfo(renewalCopy.onlineUnavailable);
      return;
    }
    if (!walletId.trim()) {
      toastError(t("walletRequired"));
      return;
    }
    submitting.current = true;
    setPendingPlanId(planId);
    if (!checkoutRequestIdRef.current) checkoutRequestIdRef.current = `${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    try {
      const response = await fetch("/api/billing/organization-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, walletId, provider, requestId: checkoutRequestIdRef.current }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string; error?: string; paymentReference?: string; status?: string } | null;
      if (!response.ok || !body?.paymentReference) {
        toastError(t("checkoutFailure"));
        return;
      }
      toastInfo(t(body.status === "PAID" ? "paymentAlreadyConfirmed" : "paymentInitiated") + " " + body.paymentReference);
      checkoutRequestIdRef.current = "";
    } catch {
      toastError(t("checkoutNetworkError"));
    } finally {
      submitting.current = false;
      setPendingPlanId("");
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      {paymentAvailable && canManage ? <div className="grid min-w-0 gap-3 border-b border-dtsc-border pb-3 md:grid-cols-2">
        <label className="grid min-w-0 gap-2 text-sm font-bold text-dtsc-ink">
          {t("wallet")}
          <Input value={walletId} onChange={(event) => setWalletId(event.target.value)} inputMode="tel" placeholder={t("walletExample")} disabled={!canManage} />
        </label>
        <label className="grid min-w-0 gap-2 text-sm font-bold text-dtsc-ink">
          {t("paymentProvider")}
          <select value={provider} onChange={(event) => setProvider(event.target.value as typeof provider)} disabled={!canManage} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink disabled:opacity-60">
            <option value="MPESA">M-Pesa</option>
            <option value="AIRTEL">Airtel Money</option>
            <option value="ORANGE">Orange Money</option>
          </select>
        </label>
        <p className="text-xs font-medium leading-5 text-dtsc-ink md:col-span-2">
          {t("walletHelp")}
        </p>
      </div> : <p role="status" className="rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm text-dtsc-muted">{canManage ? renewalCopy.onlineUnavailable : renewalCopy.noManage}</p>}

      {plans.length ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const active = plan.id === activePlanId;
            return (
              <article key={plan.id} className={`flex min-w-0 flex-col rounded-xl border p-3 ${active ? "border-cyan-400 bg-cyan-400/10" : "border-dtsc-border bg-dtsc-surface"}`}>
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-cyan-700 dark:text-cyan-300"><Building2 className="h-4 w-4 shrink-0" /> {t("organizationPlans")}</p>
                    <h3 className="mt-2 break-normal text-lg font-black leading-tight text-dtsc-ink" lang={plan.nameLang}>{plan.name}</h3>
                  </div>
                  {active ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : null}
                </div>
                <p className="mt-3 text-sm font-medium leading-6 text-dtsc-ink" lang={plan.descriptionLang}>{plan.description}</p>
                <p className="mt-4 text-2xl font-black text-dtsc-ink">{money.format(plan.priceUsd)} <span className="text-xs font-bold text-dtsc-ink">/ {t("month")}</span></p>
                <div className="mt-3 grid gap-1 text-xs font-semibold leading-5 text-dtsc-ink">
                  <span>{number.format(plan.dailyMessageLimit)} · {t("messagesDaily")}</span>
                  <span>{number.format(plan.dailyTokenLimit)} · {t("tokensDaily")}</span>
                  <span>{number.format(plan.maxDocuments)} · {t("sources")}</span>
                </div>
                <Button type="button" onClick={() => checkout(plan.id)} disabled={(active && renewablePlanId !== plan.id) || !canManage || Boolean(pendingPlanId) || !paymentAvailable} className="mt-3 h-auto min-h-11 whitespace-normal">
                  <CreditCard className="h-4 w-4" />
                  {active && renewablePlanId !== plan.id ? t("currentOffer") : pendingPlanId === plan.id ? t("processing") : !canManage ? t("adminOnly") : paymentAvailable ? renewablePlanId === plan.id ? t("renewOnline") : t("payOnline") : t("checkoutUnavailable")}
                </Button>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dtsc-border bg-dtsc-page p-4 text-sm font-semibold text-dtsc-ink">{t("noOffers")}</p>
      )}
    </div>
  );
}

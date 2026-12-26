"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translate } from "@/lib/i18n";
import { AlertTriangle, CheckCircle2, CreditCard, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toastError, toastInfo, toastSuccess } from "@/lib/client-toast";

type Plan = {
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

export function BillingPlans({
  plans,
  activePlanId,
  paymentAvailable,
  renewablePlanId,
}: {
  plans: Plan[];
  activePlanId?: string;
  paymentAvailable: boolean;
  renewablePlanId?: string;
}) {
  const locale = useAppLocale();
  const router = useRouter();
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const number = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR");
  const money = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { style: "currency", currency: "USD", currencyDisplay: "code" });
  const submitting = useRef(false);
  const [walletId, setWalletId] = useState("");
  const [selectedPlan, setSelectedPlan] = useState("");
  const [isPending, setIsPending] = useState(false);

  async function checkout(planId: string, priceUsd: number) {
    if (submitting.current) return;
    setSelectedPlan(planId);
    if (priceUsd > 0 && !paymentAvailable) {
      toastInfo(t("checkoutUnavailable"));
      return;
    }
    if (priceUsd > 0 && !walletId.trim()) {
      toastError(t("walletRequired"));
      return;
    }

    submitting.current = true;
    setIsPending(true);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, walletId, provider: "MPESA" }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) { toastError(t("checkoutFailure")); return; }
      if (body.free) { toastSuccess(t("freeActivated")); router.refresh(); }
      else if (typeof body.paymentReference === "string") { toastInfo(t("paymentInitiated") + " " + body.paymentReference); router.refresh(); }
      else toastError(t("checkoutFailure"));
    } catch { toastError(t("checkoutNetworkError")); }
    finally { submitting.current = false; setIsPending(false); }
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="min-w-0 space-y-2 border-b border-dtsc-border pb-3">
        {!paymentAvailable && (
          <div className="flex min-w-0 items-start gap-2 text-sm leading-6 text-dtsc-ink">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500 dark:text-amber-300" />
            <div>
              <p className="font-black">{t("checkoutUnavailable")}</p>
              <p className="font-medium text-dtsc-ink">
                {t("freeAvailable")}
              </p>
            </div>
          </div>
        )}
        {paymentAvailable ? <label className="grid min-w-0 gap-2 text-sm font-semibold text-dtsc-ink">
          {t("wallet")}
          <Input value={walletId} onChange={(event) => setWalletId(event.target.value)} placeholder={t("walletExample")} inputMode="tel" />
        </label> : null}
        <p className="mt-2 text-xs font-medium leading-5 text-dtsc-ink">
          {paymentAvailable ? t("walletHelp") : t("freeAvailable")}
        </p>
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const active = activePlanId === plan.id;
          return (
            <article
              key={plan.id}
              className={`relative flex min-h-full min-w-0 flex-col overflow-hidden rounded-xl border p-3 ${
                active
                  ? "border-cyan-400 bg-cyan-400/10 text-dtsc-ink"
                  : "border-dtsc-border bg-dtsc-surface text-dtsc-ink"
              }`}
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-black uppercase tracking-[0.12em] ${active ? "bg-cyan-400/10 text-dtsc-ink" : "bg-dtsc-soft text-dtsc-blue"}`}>
                    <Sparkles className="h-3.5 w-3.5" />
                    {active ? t("currentOffer") : t("offer")}
                  </span>
                  <h2 className={`mt-3 break-normal text-xl font-black leading-tight text-dtsc-ink`} lang={plan.nameLang}>{plan.name}</h2>
                  <p className={`mt-3 text-sm font-medium leading-6 text-dtsc-ink`} lang={plan.descriptionLang}>{plan.description}</p>
                </div>
                {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-cyan-300" />}
              </div>
              <p className={`mt-5 text-3xl font-black text-dtsc-ink`}>
                {plan.priceUsd === 0 ? t("free") : money.format(plan.priceUsd)}
                {plan.priceUsd > 0 && <span className={`text-sm font-bold text-dtsc-ink`}> / {t("month")}</span>}
              </p>
              <ul className={`mb-6 mt-5 space-y-2 text-sm font-semibold leading-6 text-dtsc-ink`}>
                <li>{number.format(plan.dailyMessageLimit)} · {t("messagesDaily")}</li>
                <li>{number.format(plan.dailyTokenLimit)} · {t("tokensDaily")}</li>
                <li>{number.format(plan.maxDocuments)} · {t("sources")}</li>
              </ul>
              <Button
                className={`mt-auto h-auto min-h-11 whitespace-normal ${active ? "bg-cyan-300 text-dtsc-on-accent hover:bg-cyan-200" : ""}`}
                disabled={isPending || (active && renewablePlanId !== plan.id) || (plan.priceUsd > 0 && !paymentAvailable)}
                onClick={() => checkout(plan.id, plan.priceUsd)}
              >
                <CreditCard className="h-4 w-4" />
                {active && renewablePlanId !== plan.id
                  ? t("currentOffer")
                  : selectedPlan === plan.id && isPending
                    ? t("processing")
                    : plan.priceUsd === 0
                      ? t("activate")
                      : paymentAvailable
                        ? renewablePlanId === plan.id ? t("renewOnline") : t("payOnline")
                        : t("checkoutUnavailable")}
              </Button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

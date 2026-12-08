"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { readEnterpriseRadar } from "@/lib/ai/enterprise-radar";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

type RadarResult = Awaited<ReturnType<typeof readEnterpriseRadar>>;
type RadarRule = RadarResult["rule"];
type RadarSettings = { enabled: boolean; available: boolean; canManageSettings: boolean };

const endpoint = "/api/enterprise/ai/settings?feature=radar";
const rules: RadarRule[] = [
  "CASH_PENDING_QUALIFICATION",
  "OVERDUE_RECEIVABLES",
  "OVERDUE_TASKS",
  "BUDGET_NEGATIVE_AVAILABLE",
  "STOCK_PHYSICAL_LOW",
];

export function EnterpriseAiRadar({ organizationId, locale }: { organizationId: string; locale: string }) {
  const t = useCallback((key: string) => translate(locale, "enterpriseAiRadar." + key), [locale]);
  const [settings, setSettings] = useState<RadarSettings | null>(null);
  const [rule, setRule] = useState<RadarRule>("CASH_PENDING_QUALIFICATION");
  const [result, setResult] = useState<RadarResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => { requestRef.current?.abort(); }, []);

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      await work(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(t("error"));
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function send(method: "GET" | "PATCH" | "POST", signal: AbortSignal, data?: Record<string, unknown>) {
    const query = method === "GET" ? "&" + new URLSearchParams({ organizationId }) : "";
    const response = await fetch(endpoint + query, {
      method,
      signal,
      cache: "no-store",
      headers: data ? { "Content-Type": "application/json" } : undefined,
      body: data ? JSON.stringify({ organizationId, ...data }) : undefined,
    });
    if (!response.ok) {
      const key = response.status === 403 ? "denied" : response.status === 429 ? "rateLimit" : "error";
      if (!signal.aborted) setError(t(key));
      return null;
    }
    const payload = await response.json();
    return signal.aborted ? null : payload;
  }

  async function load(signal: AbortSignal) {
    const data = await send("GET", signal);
    if (signal.aborted) return;
    if (data && typeof data.enabled === "boolean" && typeof data.available === "boolean" && typeof data.canManageSettings === "boolean") {
      setSettings(data);
    } else {
      setSettings(null);
    }
  }

  async function changeConsent() {
    if (!settings?.canManageSettings) return;
    const enabled = !settings.enabled;
    await run(async signal => {
      const label = t(enabled ? "enable" : "disable");
      const confirmation = await confirmSensitiveAction({
        title: label,
        description: t(enabled ? "confirmEnable" : "confirmDisable"),
        confirmLabel: label,
        cancelLabel: translate(locale, "common.cancel"),
      });
      if (!confirmation.confirmed || signal.aborted) return;
      const saved = await send("PATCH", signal, { enabled });
      if (!saved || signal.aborted) return;
      setSettings(null);
      toastSuccess(t(enabled ? "enabled" : "disabled"));
      await load(signal);
    });
  }

  return (
    <section aria-label={t("title")} className="min-w-0 max-w-full space-y-3 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-4">
      <h2 className="font-semibold text-dtsc-ink">{t("title")}</h2>
      <p className="text-sm text-dtsc-muted">{t("description")}</p>
      <div data-responsive-actions className="flex min-w-0 flex-wrap items-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => void run(load)}>{t(settings ? "refresh" : "showSettings")}</Button>
        {settings?.canManageSettings ? <Button type="button" variant="outline" disabled={busy} onClick={() => void changeConsent()}>{t(settings.enabled ? "disable" : "enable")}</Button> : null}
      </div>
      {settings ? <p role="status" className="text-sm text-dtsc-muted">{t(settings.enabled ? settings.available ? "enabled" : "unavailable" : "disabled")}</p> : null}
      {settings?.available ? (
        <div data-responsive-actions className="flex min-w-0 flex-wrap items-end gap-2">
          <label className="grid min-w-0 max-w-full flex-1 gap-1 text-sm font-semibold">
            {t("rule")}
            <select
              className="min-h-11 min-w-0 max-w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2"
              value={rule}
              disabled={busy}
              onChange={event => {
                const selected = rules.find(item => item === event.target.value);
                if (selected) { setRule(selected); setResult(null); setError(""); }
              }}
            >
              {rules.map(item => <option key={item} value={item}>{t(item)}</option>)}
            </select>
          </label>
          <Button type="button" disabled={busy} onClick={() => void run(async signal => {
            const data = await send("POST", signal, { analysis: { rule } });
            if (!signal.aborted && data?.rule === rule) setResult(data);
          })}>{t("run")}</Button>
        </div>
      ) : null}
      {busy ? <p role="status" className="text-sm text-dtsc-muted">{t("loading")}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p> : null}
      {result ? (
        <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
          <p className="text-sm font-semibold">{t(result.rule)} · {result.total.toLocaleString(locale)} {t("matches")}</p>
          <p className="text-xs text-dtsc-muted">{t("checkedAt")} {new Date(result.asOf).toLocaleString(locale)}. {t(result.scope)}</p>
          {result.truncated ? <p className="text-xs text-dtsc-muted">{t("limited")}</p> : null}
          {"totalsByCurrency" in result ? result.totalsByCurrency?.map(total => (
            <p key={total.currencyCode} className="text-sm">{total.currencyCode} · {total.amount ?? t("missing")} · {total.count.toLocaleString(locale)} {t("matches")}</p>
          )) : null}
          {result.items.length ? <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
            {result.items.map((item, index) => (
              <li key={`${item.reference}:${index}`} className="min-w-0 rounded-lg bg-dtsc-soft px-3 py-2 text-sm">
                <p className="font-semibold">{"title" in item ? item.title : item.reference}</p>
                {"amount" in item ? <p>{"direction" in item && item.direction ? t(item.direction) + " · " : ""}{item.amount} {item.currencyCode}</p> : null}
                {"available" in item ? <p>{t("availableBudget")} {item.available} {item.currencyCode}</p> : null}
                {"quantityOnHand" in item ? <p>{item.quantityOnHand} {item.unitCode} · {t("threshold")} {item.minimumQuantity} {item.unitCode}</p> : null}
                {"dueAt" in item && item.dueAt ? <p>{t("dueAt")} {new Date(item.dueAt).toLocaleString(locale)}</p> : null}
                {"dueDate" in item && item.dueDate ? <p>{t("dueAt")} {new Date(item.dueDate).toLocaleDateString(locale, { timeZone: "UTC" })}</p> : null}
              </li>
            ))}
          </ul> : null}
        </div>
      ) : null}
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

/** The rule of the second approval: what it covers, who decides, and its switch. */
export function ConsoleApprovalRule({ enabled, ceo, coo, ready }: { enabled: boolean; ceo: string[]; coo: string[]; ready: boolean }) {
  const { locale } = useConsoleCopy();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const t = (key: string) => translate(locale, `console.approvals.${key}`);

  async function change() {
    if (busy) return;
    if (!enabled) {
      const answer = await confirmSensitiveAction({
        title: t("ruleStartTitle"), description: t("ruleStartText").replace("{ceo}", ceo.join(", ")).replace("{coo}", coo.join(", ")),
        confirmLabel: t("ruleStart"), cancelLabel: t("cancel"), tone: "warning",
      });
      if (!answer.confirmed) return;
    }
    setBusy(true);
    const response = await consoleFetch("/api/admin/access", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !enabled }) }).catch(() => null);
    const body = await response?.json().catch(() => null) as { message?: string; reasonCode?: string } | null;
    setBusy(false);
    if (!response?.ok) { toastError(body?.reasonCode === "APPROVERS_MISSING" ? t("ruleMissing") : body?.message || t("outcomes.ERROR")); return; }
    if (!awaitsApproval(response) && !enabled) toastSuccess(t("ruleStarted"));
    router.refresh();
  }

  return (
    <section data-console-approval-rule aria-labelledby="console-approval-rule-title" className="min-w-0 space-y-3 border-b border-dtsc-border pb-5">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h2 id="console-approval-rule-title" className="text-heading text-dtsc-ink">{t("ruleTitle")}</h2>
        <StatusBadge tone={enabled ? "success" : "neutral"}>{t(enabled ? "ruleOn" : "ruleOff")}</StatusBadge>
      </div>
      <p className="max-w-3xl text-body text-dtsc-muted">{t("ruleText")} {t("ruleCuts")}</p>
      <dl className="flex min-w-0 flex-wrap gap-x-8 gap-y-2 text-body">
        {([["holderCeo", ceo], ["holderCoo", coo]] as const).map(([label, names]) => (
          <div key={label} className="min-w-0"><dt className="text-meta text-dtsc-muted">{t(label)}</dt><dd className="break-words font-semibold text-dtsc-ink">{names.join(", ") || t("holderNone")}</dd></div>
        ))}
      </dl>
      {!enabled && !ready ? <p role="status" className="max-w-3xl rounded-control border border-dtsc-warning bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-ink">{t("ruleMissing")}</p> : null}
      <Button type="button" variant={enabled ? "outline" : "default"} className="min-h-11" disabled={busy || (!enabled && !ready)} onClick={() => void change()}>{t(enabled ? "ruleStop" : "ruleStart")}</Button>
    </section>
  );
}

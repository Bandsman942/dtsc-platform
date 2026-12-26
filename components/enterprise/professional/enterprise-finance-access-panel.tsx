"use client";

import { useCallback, useEffect, useState } from "react";
import { FinanceDecisionDialog, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import type { FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Member = { userId: string; name: string; position: string | null; always: boolean; global: boolean; sites: string[] };
type Payload = { chosen: boolean; version: string | null; openByDefault: boolean; members: Member[] };
const ERRORS: Record<string, EnterpriseFinanceKey> = { FINANCE_ACCESS_CONFLICT: "financeAccessConflict", FINANCE_ACCESS_MEMBER_INVALID: "financeAccessConflict" };

/** The owner names who sees every shop and the central accounts (#1392). Everybody else keeps to their shops. */
export function EnterpriseFinanceAccessPanel({ organizationId, locale }: { organizationId: string; locale: FinanceLocale }) {
  const t = useCallback((key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key), [locale]);
  const endpoint = `/api/enterprise/${organizationId}/administration/finance-access`;
  const [data, setData] = useState<Payload | null>(null);
  const [hidden, setHidden] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  useToastMessage(message, "success");
  useToastMessage(error, "error");

  const load = useCallback(async (keepError = false) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      // Someone who runs the administration without owning the company does not decide this.
      if (response.status === 403) { setHidden(true); return; }
      if (!response.ok) throw new Error("FINANCE_ACCESS_READ_FAILED");
      const body = await response.json() as Payload;
      setData(body);
      setSelected(body.members.filter((member) => member.global && !member.always).map((member) => member.userId));
      if (!keepError) setError("");
    } catch { setError(t("financeAccessReadFailed")); }
  }, [endpoint, t]);
  useEffect(() => { void load(); }, [load]);

  if (hidden) return null;
  const members = (data?.members || []).filter((member) => !member.always);
  const saved = members.filter((member) => member.global).map((member) => member.userId);
  const changed = !data?.chosen || saved.length !== selected.length || selected.some((id) => !saved.includes(id));
  const blind = members.filter((member) => !selected.includes(member.userId) && !member.sites.length);

  async function save() {
    if (!data || busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ globalUserIds: selected, version: data.version }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setDecision(null); setError(t(ERRORS[body.error || ""] || "financeAccessSaveFailed")); if (body.error && ERRORS[body.error]) await load(true); return; }
      setDecision(null); await load(); setMessage(t("financeAccessSaved"));
    } catch { setError(t("financeAccessSaveFailed")); }
    finally { setBusy(false); }
  }

  const confirm = () => setDecision({
    title: t("financeAccessConfirmTitle"), confirmLabel: t("financeAccessConfirm"), consequence: t("financeAccessConsequence"),
    fields: <div className="grid min-w-0 gap-3 text-body text-dtsc-ink">
      <p><span className="font-semibold">{t("financeAccessAll")} : </span>{members.filter((member) => selected.includes(member.userId)).map((member) => member.name).join(", ") || t("financeAccessOwnersOnly")}</p>
      {blind.length ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-dtsc-warning">{t("financeAccessBlind")} {blind.map((member) => member.name).join(", ")}</p> : null}
    </div>,
    submit: save,
  });

  return <section data-finance-access aria-label={t("financeAccessTitle")} className="mt-4 grid min-w-0 max-w-full gap-4 border-t border-dtsc-border pt-4">
    <div className="min-w-0">
      <h3 className="text-heading text-dtsc-ink">{t("financeAccessTitle")}</h3>
      <p className="mt-1 max-w-3xl text-meta text-dtsc-muted">{t("financeAccessHelp")}</p>
    </div>
    {error ? <p role="alert" className="rounded-control bg-dtsc-danger-soft px-3 py-2 text-body text-dtsc-danger">{error}</p> : null}
    {!data ? error ? <Button type="button" variant="outline" className="w-fit" onClick={() => void load()}>{t("retry")}</Button> : <p role="status" className="text-meta text-dtsc-muted">{t("processing")}</p> : <>
      {!data.chosen && members.length ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t(data.openByDefault ? "financeAccessNotChosen" : "financeAccessNotChosenClosed")}</p> : null}
      <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">
        {data.members.filter((member) => member.always).map((member) => <li key={member.userId} className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
          <span className="min-w-0 break-words text-body font-medium text-dtsc-ink">{member.name}</span><StatusBadge tone="info">{t("financeAccessAlways")}</StatusBadge>
        </li>)}
        {members.map((member) => <li key={member.userId}>
          <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-2.5">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-dtsc-action" checked={selected.includes(member.userId)} disabled={busy} onChange={(event) => setSelected((current) => event.target.checked ? [...current, member.userId] : current.filter((id) => id !== member.userId))} />
            <span className="min-w-0 flex-1"><span className="block break-words text-body font-medium text-dtsc-ink">{member.name}{member.position ? <span className="font-normal text-dtsc-muted"> · {member.position}</span> : null}</span>
              <span className="mt-0.5 block break-words text-meta text-dtsc-muted">{selected.includes(member.userId) ? t("financeAccessSeesAll") : member.sites.length ? `${t("financeAccessSeesShops")} ${member.sites.join(", ")}` : t(data.openByDefault ? "financeAccessSeesAllToday" : "financeAccessSeesNothing")}</span></span>
          </label>
        </li>)}
      </ul>
      {members.length ? <Button type="button" className="w-fit" disabled={busy || !changed} onClick={confirm}>{busy ? t("processing") : t("financeAccessSave")}</Button> : <p className="text-meta text-dtsc-muted">{t("financeAccessNobody")}</p>}
    </>}
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={busy} error="" onClose={() => { if (!busy) setDecision(null); }} />
  </section>;
}

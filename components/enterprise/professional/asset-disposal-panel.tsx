"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Ban, BookOpen, Eye, Plus, ShieldCheck } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FINANCE_TEXTAREA, FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRegister, HeaderActionLabel, useFinanceLink, useFinanceRegister, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Disposal = FinanceRecord & {
  assetAccountingProfileId?: string; profile?: { id?: string }; asset?: { code?: string; name?: string } | null; reason?: string | null;
  disposalDate?: string; grossValue?: string | number; accumulatedDepreciation?: string | number; netBookValue?: string | number; proceeds?: string | number; gainLoss?: string | number;
  journalEntryId?: string | null; journalEntryNumber?: string | null;
  capabilities?: { canPost?: boolean; canCancel?: boolean };
};
type Profile = { id: string; currencyCode?: string; asset?: { code?: string; name?: string } | null; capabilities?: { canDispose?: boolean } };
type Props = { organizationId: string; organizationName?: string; locale: FinanceLocale; canManage: boolean };
const VIEW = { view: "disposals" };

/** An asset leaves the books: what it was worth, what it brought, and the result. A draft can still be abandoned. */
export function AssetDisposalPanel({ organizationId, organizationName = "", locale, canManage }: Props) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const router = useRouter();
  const { context } = useEnterpriseBusinessContext(organizationId);
  const register = useFinanceRegister();
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [detail, setDetail] = useState<Disposal | null>(null);
  /** Coming from the record of an asset: the form is open on it. */
  const asked = useSearchParams().get("dispose") || "";
  const [creating, setCreating] = useState(false);
  useEffect(() => { if (asked && canManage) setCreating(true); }, [asked, canManage]);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [profileId, setProfileId] = useState(asked);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const endpoint = `/api/enterprise/${organizationId}/asset-accounting`;
  const filters = useMemo(() => ({ ...VIEW, dateFrom: register.from, dateTo: register.to }), [register.from, register.to]);
  const collection = useOperationalFinanceCollection<Disposal>({ endpoint, page: register.page, search: register.search, status: register.view, filters, refreshKey: register.refreshKey });
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Disposal>({ params: ["disposal"], entityType: "EnterpriseAssetDisposal", soleKind: true, onFound: setDetail, onMissing: (cause) => setError(cause ? safeFinanceError(cause, missing, locale) : missing),
    load: async (id) => (await professionalRequest<{ items?: Disposal[] }>(`${endpoint}?${new URLSearchParams({ view: "disposals", recordId: id, page: "1", pageSize: "5" })}`, { fallbackCode: "FINANCE_RECORD_READ_FAILED" })).items?.[0] || null });
  const closeDetail = () => { setDetail(null); clearLink(); };

  const closeForm = () => { setCreating(false); if (asked) replaceAddress((search) => search.delete("dispose")); };
  // The assets that can leave the books are read when the form opens: the list is then the one of the moment.
  useEffect(() => {
    if (!creating) return;
    let current = true;
    setProfiles(null);
    professionalRequest<{ items?: Profile[] }>(`${endpoint}?page=1&pageSize=100&status=ACTIVE`, { fallbackCode: "FINANCE_RECORD_READ_FAILED" })
      .then((body) => { if (current) setProfiles((body.items || []).filter((profile) => profile.capabilities?.canDispose)); })
      // A list that could not be read is said as such: it does not mean that nothing can leave the books.
      .catch((cause) => { if (current) setError(safeFinanceError(cause, translateEnterpriseFinance(locale, "accountingActionFailed"), locale)); });
    return () => { current = false; };
  }, [creating, endpoint, locale, setError]);

  const nameOf = (item: { asset?: { code?: string; name?: string } | null }) => item.asset?.name || item.asset?.code || t("fixedAsset");
  const money = (value: unknown, item: Disposal) => financeMoney(value || 0, item.currencyCode, locale);
  const result = (item: Disposal) => Number(item.gainLoss) >= 0 ? t("disposalGain") : t("disposalLoss");
  const pathOf = (item: Disposal) => `${endpoint}/${item.profile?.id || item.assetAccountingProfileId}/disposals`;
  const selected = profiles?.find((profile) => profile.id === profileId);

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    void save(() => financeMutation(`${endpoint}/${selected.id}/disposals`, { disposalDate: String(form.get("disposalDate") || ""), proceedsAmount: String(form.get("proceedsAmount") || "0"), proceedsCurrencyCode: selected.currencyCode, reason: String(form.get("reason") || "").trim() }),
      () => { closeForm(); register.refresh(); return t("disposalPrepared"); }, t("disposalFailed"));
  }
  const done = (message: EnterpriseFinanceKey) => { setDecision(null); closeDetail(); register.refresh(); return t(message); };
  const actionsFor = (item: Disposal): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => { setError(""); setDetail(item); } },
    ...(item.capabilities?.canPost ? [{ id: "POST", label: t("post"), icon: ShieldCheck, onSelect: () => { setError(""); setDecision({
      title: `${t("post")} · ${nameOf(item)}`, description: `${result(item)} ${money(Math.abs(Number(item.gainLoss || 0)), item)}`, confirmLabel: t("post"), consequence: t("postDisposalHelp"),
      submit: () => save(() => financeMutation(`${pathOf(item)}/${item.id}/post`, { revision: item.revision || 1 }), () => done("disposalPosted"), t("disposalFailed")),
    }); } }] : []),
    ...(item.journalEntryId ? [{ id: "entry", label: t("openJournalEntry"), icon: BookOpen, onSelect: () => router.push(`/enterprise-modules/FINANCE_ACCOUNTING?tab=entries&entry=${encodeURIComponent(String(item.journalEntryId))}`) }] : []),
    ...(item.capabilities?.canCancel ? [{ id: "CANCEL", label: t("cancelDisposal"), icon: Ban, destructive: true, separatorBefore: true, onSelect: () => { setError(""); setDecision({
      title: `${t("cancelDisposal")} · ${nameOf(item)}`, confirmLabel: t("cancelDisposal"), destructive: true, reason: "required", consequence: t("cancelDisposalHelp"),
      submit: (form) => save(() => financeMutation(pathOf(item), { disposalId: item.id, revision: item.revision, reason: String(form.get("reason") || "").trim() }, "PATCH"), () => done("disposalCancelled"), t("disposalFailed")),
    }); } }] : []),
  ];
  const standing = (item: Disposal, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={money(item.proceeds, item)}><StatusBadge tone={financeStatusTone(item.status)}>{financeStatusLabel(item.status, locale)}</StatusBadge></RegisterStanding>;
  const columns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: (row) => String((row as Disposal).asset?.code || "") },
    { key: "asset", labelFr: "Immobilisation", labelEn: "Asset", get: (row) => nameOf(row as Disposal) },
    { key: "date", labelFr: "Date de cession", labelEn: "Disposal date", get: (row) => financeDate(row.disposalDate, locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "gross", labelFr: "Valeur brute", labelEn: "Gross value", get: (row) => String(row.grossValue ?? "") },
    { key: "depreciation", labelFr: "Amortissements cumulés", labelEn: "Accumulated depreciation", get: (row) => String(row.accumulatedDepreciation ?? "") },
    { key: "nbv", labelFr: "Valeur nette comptable", labelEn: "Net book value", get: (row) => String(row.netBookValue ?? "") },
    { key: "proceeds", labelFr: "Prix de cession", labelEn: "Proceeds", get: (row) => String(row.proceeds ?? "") },
    { key: "result", labelFr: "Gain ou perte", labelEn: "Gain or loss", get: (row) => String(row.gainLoss ?? "") },
    { key: "entry", labelFr: "Écriture", labelEn: "Entry", get: (row) => String(row.journalEntryNumber || "") },
  ];
  const detailActions = detail ? actionsFor(detail).filter((action) => action.id !== "open") : [];

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("assetDisposalsTitle")} primaryAction={canManage ? <Button className="min-w-11" aria-label={t("newDisposal")} disabled={busy} onClick={() => { setError(""); setProfileId(""); setCreating(true); }}><Plus aria-hidden="true" /><HeaderActionLabel label={t("newDisposal")} /></Button> : undefined} />
    {error && !(detail || creating || decision) ? <ProfessionalError message={error} notify={false} /> : null}

    <FinanceRegister<Disposal> id="finance-disposals-register" locale={locale} organizationName={organizationName} title={t("assetDisposalsTitle")} searchLabel={t("searchAssets")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status: register.view }}
      quickViews={["DRAFT", "POSTED"]} statuses={["DRAFT", "POSTED", "CANCELLED"]} viewName={(value) => value === "DRAFT" ? t("toPost") : financeStatusLabel(value, locale)} periodName={t("disposalDate")}
      empty={{ title: t("noDisposalYet"), help: t("noDisposalYetHelp") }} nameOf={nameOf} actionsFor={actionsFor} onOpen={(item) => { setError(""); setDetail(item); }}
      row={(item) => ({ title: nameOf(item), status: standing(item), meta: [item.asset?.code, financeDate(item.disposalDate, locale)].filter(Boolean).join(" · "), description: `${result(item)} ${money(Math.abs(Number(item.gainLoss || 0)), item)}` })} />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail?.asset?.code} actions={detailActions} next="POST" busy={busy} error={error} onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        <RecordFacts facts={[
          { label: t("disposalDate"), value: financeDate(detail.disposalDate, locale) }, { label: result(detail), value: money(Math.abs(Number(detail.gainLoss || 0)), detail) },
          { label: t("grossValue"), value: money(detail.grossValue, detail) }, { label: t("accumulatedDepreciation"), value: money(detail.accumulatedDepreciation, detail) },
          { label: t("netBookValueLabel"), value: money(detail.netBookValue, detail) }, { label: t("proceedsLabel"), value: money(detail.proceeds, detail) },
          ...(detail.journalEntryNumber ? [{ label: t("journalEntry"), value: detail.journalEntryNumber }] : []), ...(detail.reason ? [{ label: t("reason"), value: detail.reason }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>
    <FinanceFormDialog open={creating} locale={locale} title={t("newDisposal")} formId="finance-disposal-form" submitLabel={t("saveDraft")} busy={busy} error={error} disabled={!selected} className="max-w-3xl" onClose={closeForm} onSubmit={prepare}>
      <p className="text-meta text-dtsc-muted">{t("newDisposalHelp")}</p>
      <ProfessionalFormSection title={t("fixedAsset")}>
        <Field label={t("fixedAsset")} help={profiles && !profiles.length ? t("noDisposableAsset") : undefined}><NativeSelect name="profileId" value={profileId} onChange={setProfileId} required disabled={busy || !profiles} items={(profiles || []).map((profile) => ({ id: profile.id, label: [profile.asset?.code, profile.asset?.name].filter(Boolean).join(" · ") }))} /></Field>
        <Field label={t("disposalDate")}><Input name="disposalDate" type="date" defaultValue={context?.businessDate || ""} required disabled={busy} /></Field>
        <Field label={selected?.currencyCode ? `${t("proceedsLabel")} (${selected.currencyCode})` : t("proceedsLabel")} help={t("proceedsHelp")}><Input name="proceedsAmount" type="number" inputMode="decimal" min="0" step="0.01" defaultValue="0" required disabled={busy} /></Field>
      </ProfessionalFormSection>
      <Field label={t("reason")}><textarea name="reason" rows={3} minLength={3} maxLength={500} required disabled={busy} className={FINANCE_TEXTAREA} /></Field>
    </FinanceFormDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}

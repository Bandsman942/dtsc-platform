"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Ban, BookCheck, CheckCircle2, FileText, Landmark, Lock, LockOpen, Plus, Send, Undo2, XCircle } from "lucide-react";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { hrText } from "@/components/enterprise/professional/hr-parts";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { PayrollActDialog, PeriodBadge, PeriodForm, PrepareForm, type PayrollAct } from "@/components/enterprise/professional/payroll-forms";
import { NO_PAYROLL_LOOKUPS, RUN_STATUSES, RunStanding, type PayrollLookups, type PayrollPeriod, type PayrollRun } from "@/components/enterprise/professional/payroll-parts";
import { PayrollRecord } from "@/components/enterprise/professional/payroll-record";
import { professionalErpDate, professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, ProfessionalTabs, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { useAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { dayRange } from "@/components/enterprise/professional/time-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { MonetaryScopes } from "@/lib/enterprise/common/analytics";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Tab = "RUNS" | "PERIODS";
type RunExtra = Partial<MonetaryScopes>;

/** The payrolls of the company and their periods, from the preparation to the payment. */
export function EnterprisePayrollOperationsWorkspace({ organizationId, organizationName, organizationLogoUrl, definition }: { organizationId: string; organizationName: string; organizationLogoUrl?: string | null; locale?: string | null; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const router = useRouter();
  const [address, changeAddress] = useAddress();
  const tab: Tab = address.get("tab") === "PERIODS" ? "PERIODS" : "RUNS";
  const [initialView] = useState(() => address.get("view") || "");
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<PayrollLookups>(NO_PAYROLL_LOOKUPS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [detail, setDetail] = useState<PayrollRun | null>(null);
  const [form, setForm] = useState<{ kind: "period" } | { kind: "prepare"; periodId?: string } | null>(null);
  const [act, setAct] = useState<PayrollAct | null>(null);
  const [totals, setTotals] = useState<RunExtra>({});
  const [amountsOpen, setAmountsOpen] = useState(false);
  useToastMessage(message, "error");
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<PayrollLookups>>(`/api/enterprise/${organizationId}/hr-payroll-lookups?module=PAYROLL_OPERATIONS`)
      .then((body) => { if (active) { setLookups({ ...NO_PAYROLL_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : hrText(locale)("payroll.dataUnavailable")); });
    return () => { active = false; };
  }, [organizationId, locale, refreshKey]);

  const endpoint = `/api/enterprise/${organizationId}/payroll-runs`;
  const forgetRun = useAddressedRecord<PayrollRun>({ param: "payroll", entityType: "EnterprisePayrollRun", endpoint, onMissing: () => { setMessage(""); setMessage(t("common.recordUnavailable")); },
    onFound: (run) => { setDetail(run); if (tab !== "RUNS") changeAddress((params) => params.delete("tab")); } });
  const openTab = (next: Tab) => changeAddress((params) => { ["payroll", "recordId", "entityType", "view"].forEach((name) => params.delete(name)); if (next === "RUNS") params.delete("tab"); else params.set("tab", next); });

  const runActions = (run: PayrollRun): BusinessContextAction[] => [
    ...(run.canDecide ? [{ id: "approve", label: t("people.approve"), icon: CheckCircle2, onSelect: () => setAct({ kind: "APPROVE", run }) }, { id: "reject", label: t("people.refuse"), icon: XCircle, destructive: true, onSelect: () => setAct({ kind: "REJECT", run }) }] : []),
    ...(run.canSubmit ? [{ id: "submit", label: t("pr.act.submit"), icon: Send, onSelect: () => setAct({ kind: "SUBMIT", run }) }] : []),
    ...(run.canWithdraw ? [{ id: "withdraw", label: t("pr.act.withdraw"), icon: Undo2, onSelect: () => setAct({ kind: "WITHDRAW", run }) }] : []),
    ...(run.canPost ? [{ id: "post", label: t("pr.act.post"), icon: BookCheck, onSelect: () => setAct({ kind: "POST", run }) }] : []),
    ...(run.canPay ? [{ id: "pay", label: t("pr.pay"), icon: Landmark, onSelect: () => router.push(`/enterprise-modules/FINANCE_PAYMENTS?payrollRunId=${encodeURIComponent(run.id)}`) }] : []),
    ...(run.status === "REJECTED" && lookups.canWrite ? [{ id: "again", label: t("pr.again"), icon: FileText, onSelect: () => setForm({ kind: "prepare", periodId: run.payrollPeriodId }) }] : []),
    ...(run.canCancel ? [{ id: "cancel", label: t("pr.act.cancel"), icon: Ban, destructive: true, onSelect: () => setAct({ kind: "CANCEL", run }) }] : []),
  ];
  const nextStep = (run: PayrollRun) => ["approve", "submit", "post", "pay", "again"].find((id) => runActions(run).some((action) => action.id === id));
  const periodActions = (period: PayrollPeriod): BusinessContextAction[] => [
    ...(period.status === "OPEN" && lookups.canWrite ? [{ id: "prepare", label: t("payroll.prepareRun"), icon: FileText, onSelect: () => setForm({ kind: "prepare", periodId: period.id }) }] : []),
    ...(lookups.canAdminister ? [period.status === "OPEN" ? { id: "close", label: t("pr.act.close"), icon: Lock, onSelect: () => setAct({ kind: "CLOSE", period }) } : { id: "reopen", label: t("pr.act.reopen"), icon: LockOpen, onSelect: () => setAct({ kind: "REOPEN", period }) }] : []),
  ];

  const primary = tab === "RUNS" ? lookups.canWrite && { label: t("payroll.prepareRun"), start: () => setForm({ kind: "prepare" }) } : lookups.canAdminister && { label: t("payroll.newPeriod"), start: () => setForm({ kind: "period" }) };
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={primary ? <Button className="min-w-11" aria-label={primary.label} onClick={primary.start}><Plus aria-hidden="true" /><HeaderActionLabel label={primary.label} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={openTab} items={[{ id: "RUNS", label: t("payroll.runsTab") }, { id: "PERIODS", label: t("payroll.periodsTab") }]} label={t("pr.views")} />
    {error ? <ProfessionalError message={error} /> : null}
    {tab === "RUNS" ? <HrRegister<PayrollRun, RunExtra & Record<string, unknown>> kind="payroll-runs" endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey} initialView={initialView} onRead={setTotals}
      title={t("payroll.runsSection")} searchLabel={t("pr.search")} scopes={[{ id: "TO_DECIDE", label: t("hr.view.toDecide") }, { id: "TO_POST", label: t("pr.toPost") }]}
      statuses={RUN_STATUSES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "payrollStatus", id) }))} quick={["TO_DECIDE", "PREPARED", ...(lookups.canAdminister ? ["TO_POST"] : [])]}
      menu={totals.generalTotals?.length ? [{ id: "amounts", label: t("pr.amounts"), icon: Landmark, onSelect: () => setAmountsOpen(true) }] : undefined}
      empty={{ title: t("payroll.noRun"), description: t("pr.noRunHelp") }}
      item={(run) => <BusinessListItem key={run.id} title={run.payrollPeriod.name} status={<RunStanding run={run} locale={locale} />} meta={t(run.employeeCount === 1 ? "pr.onePerson" : "pr.people", { count: run.employeeCount })} description={run.reference}
        onOpen={() => setDetail(run)} openLabel={t("pr.open", { name: run.payrollPeriod.name })} actions={runActions(run).length ? <ContextActions label={t("tm.actionsFor", { name: run.reference })} actions={runActions(run)} /> : undefined} />} />
      : <HrRegister<PayrollPeriod> kind="payroll-periods" endpoint={`/api/enterprise/${organizationId}/payroll-periods`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
        title={t("payroll.periodsSection")} searchLabel={t("pr.searchPeriod")} statuses={["OPEN", "CLOSED"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "payrollStatus", id) }))} quick={["OPEN", "CLOSED"]}
        empty={{ title: t("payroll.noPeriod"), description: t("payroll.noPeriodDescription") }}
        item={(period) => <BusinessListItem key={period.id} title={period.name} status={<PeriodBadge period={period} />} meta={dayRange(locale, period.periodStart, period.periodEnd)}
          description={[t(period._count?.payrollRuns === 1 ? "pr.oneRun" : "pr.runs", { count: period._count?.payrollRuns || 0 }), period.payDate ? t("pr.payOn", { date: professionalErpDate(period.payDate, locale) }) : "", period.code].filter(Boolean).join(" · ")}
          actions={periodActions(period).length ? <ContextActions label={t("tm.actionsFor", { name: period.name })} actions={periodActions(period)} /> : undefined} />} />}
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={totals.filteredTotals || []} />
    <p className="text-meta text-dtsc-muted">{t("pr.myHrHint")} <Link href="/enterprise-modules/my-hr" className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{t("tm.myHr")}</Link></p>
    <ProfessionalHelp moduleCode="PAYROLL_OPERATIONS" />

    <PayrollRecord organizationId={organizationId} organizationName={organizationName} organizationLogoUrl={organizationLogoUrl} run={detail} actions={detail ? runActions(detail) : []} next={detail ? nextStep(detail) : undefined} onClose={() => { setDetail(null); forgetRun(); }} />
    <PayrollActDialog organizationId={organizationId} lookups={lookups} act={act} onClose={() => setAct(null)} onChanged={refresh} />
    {form?.kind === "period" ? <PeriodForm organizationId={organizationId} lookups={lookups} onClose={() => setForm(null)} onChanged={refresh} /> : null}
    {form?.kind === "prepare" ? <PrepareForm organizationId={organizationId} lookups={lookups} periodId={form.periodId} onOpenPeriod={() => setForm({ kind: "period" })} onClose={() => setForm(null)} onChanged={refresh} /> : null}
  </ModuleWorkspace>;
}

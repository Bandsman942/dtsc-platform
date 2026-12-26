"use client";

import { useEffect, useState } from "react";
import { ChevronRight, UserRound } from "lucide-react";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { RefusalNote } from "@/components/enterprise/professional/hr-contract-form";
import { ContractStanding, contractPeriod, contractTypeLabel, hrName, hrText, type HrContract, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import type { BusinessContextAction } from "@/components/workspace/context-actions";

type ContractRevision = { id: string; revisionNumber: number; savedAt: string; snapshotJson: Partial<Pick<HrContract, "contractType" | "startDate" | "endDate" | "jobTitle" | "compensationCurrency" | "payFrequency" | "terms">> & { baseCompensation?: string } };

/** One contract: where it stands, its terms, and its next step always in sight. */
export function HrContractRecord({ organizationId, contract, lookups, actions, next, onClose, onOpenEmployee }: {
  organizationId: string; contract: HrContract | null; lookups: HrLookups; actions: BusinessContextAction[]; next?: string; onClose: () => void; onOpenEmployee: (employeeId: string) => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const position = (code: string | null | undefined) => hrName(lookups.positions.find((item) => item.positionCode === code), locale, t("people.notProvided"));
  return <FinanceRecordDialog open={Boolean(contract)} locale={locale} title={contract?.employee.displayName || ""} description={contract ? `${contractTypeLabel(contract.contractType, locale)} · ${contract.reference}` : undefined} actions={actions} next={next} busy={false} error="" onClose={onClose}>
    {contract ? <>
      <ContractStanding contract={contract} locale={locale} inRecord />
      <RefusalNote contract={contract} />
      <RecordFacts facts={[
        { label: t("contracts.period"), value: contractPeriod(contract, locale) },
        ...(contract.probationEndDate ? [{ label: t("hr.probationEnd"), value: professionalErpDate(contract.probationEndDate, locale) }] : []),
        ...(contract.endReason ? [{ label: t("hr.endReason"), value: contract.endReason }] : []),
        { label: t("hr.jobTitle"), value: position(contract.jobTitle) },
        { label: t("hr.department"), value: hrName(lookups.departments.find((item) => item.id === contract.departmentId), locale, t("people.notProvided")) },
        { label: t("hr.site"), value: hrName(lookups.sites.find((item) => item.id === contract.siteId), locale, t("people.notProvided")) },
        { label: t("hr.standardHoursWeek"), value: contract.standardHoursPerWeek == null ? t("people.notProvided") : t("hr.hoursPerWeek", { value: String(contract.standardHoursPerWeek) }) },
        { label: t("hr.baseCompensation"), value: contract.baseCompensation == null ? t("hr.restricted") : `${professionalErpMoney(contract.baseCompensation, contract.compensationCurrency, locale)} · ${professionalErpEnumLabel(locale, "payFrequency", contract.payFrequency)}` },
      ]} />
      {contract.terms ? <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("hr.terms")}</h3><p className="mt-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{contract.terms}</p></section> : null}
      <Button type="button" variant="outline" className="w-fit max-w-full" onClick={() => onOpenEmployee(contract.employeeId)}><UserRound aria-hidden="true" />{t("hr.openEmployeeRecord")}</Button>
      {contract.canViewHistory ? <ContractHistory key={`${contract.id}:${contract.revision}`} organizationId={organizationId} contractId={contract.id} position={position} /> : null}
    </> : null}
  </FinanceRecordDialog>;
}

/** The terms as they stood before each change. Read when they are asked for: they hold what the person earns. */
function ContractHistory({ organizationId, contractId, position }: { organizationId: string; contractId: string; position: (code: string | null | undefined) => string }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [open, setOpen] = useState(false);
  const [contractHistory, setContractHistory] = useState<ContractRevision[] | null>(null);
  const [historySelected, setHistorySelected] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    if (!open || contractHistory) return;
    let active = true;
    setHistoryError("");
    void professionalRequest<{ items: ContractRevision[] }>(`/api/enterprise/${organizationId}/employment-contracts/${contractId}/revisions?page=1&pageSize=25`)
      .then((response) => { if (active) setContractHistory(response.items); })
      .catch((issue) => { if (active) setHistoryError(issue instanceof Error ? issue.message : hrText(locale)("hr.historyFailed")); });
    return () => { active = false; };
  }, [open, contractHistory, contractId, locale, organizationId]);

  return <details className="group min-w-0 border-t border-dtsc-border pt-2" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />{t("hr.formerVersions")}</summary>
    {historyError ? <ProfessionalError message={historyError} notify={false} /> : !contractHistory ? <ProfessionalLoading rows={2} /> : !contractHistory.length ? <p className="py-2 text-meta text-dtsc-muted">{t("hr.noFormerVersion")}</p>
      : <ul className="grid min-w-0 divide-y divide-dtsc-border">{contractHistory.map(({ id, revisionNumber, savedAt, snapshotJson: former }) => <li key={id} className="min-w-0 py-1">
        <button type="button" aria-expanded={historySelected === id} onClick={() => setHistorySelected((current) => current === id ? null : id)} className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-control px-2 text-left text-body text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <span className="min-w-0 break-words">{t("contracts.version", { revision: revisionNumber })} · {t("hr.replacedOn", { date: professionalErpDate(savedAt, locale) })}</span><ChevronRight className={`size-4 shrink-0 transition-transform${historySelected === id ? " rotate-90" : ""}`} aria-hidden="true" />
        </button>
        {historySelected === id ? <div className="grid gap-3 px-2 py-3"><RecordFacts facts={[
          { label: t("hr.contractType"), value: contractTypeLabel(former.contractType, locale) },
          { label: t("hr.jobTitle"), value: position(former.jobTitle) },
          ...(former.startDate ? [{ label: t("contracts.period"), value: contractPeriod({ startDate: former.startDate, endDate: former.endDate || null, endedAt: null }, locale) }] : []),
          ...(former.baseCompensation && former.compensationCurrency ? [{ label: t("hr.baseCompensation"), value: `${professionalErpMoney(former.baseCompensation, former.compensationCurrency, locale)}${former.payFrequency ? ` · ${professionalErpEnumLabel(locale, "payFrequency", former.payFrequency)}` : ""}` }] : []),
        ]} />{former.terms ? <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{former.terms}</p> : null}</div> : null}
      </li>)}</ul>}
  </details>;
}

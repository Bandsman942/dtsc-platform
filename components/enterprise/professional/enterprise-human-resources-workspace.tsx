"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, CheckCircle2, FilePlus2, LogOut, Pencil, Plus, RotateCcw, XCircle } from "lucide-react";
import { EmployeeCreateDialog, EnterpriseEmployeesIdentityWorkspace, type HrEmployeeRow } from "@/components/enterprise/professional/enterprise-employees-identity-workspace";
import { EnterpriseEmployeeDossierDialog } from "@/components/enterprise/professional/enterprise-employee-dossier-dialog";
import { HrContractForm, type ContractFormTarget } from "@/components/enterprise/professional/hr-contract-form";
import { HrContractRecord } from "@/components/enterprise/professional/hr-contract-record";
import { ContractActDialog, EmploymentEndDialog, HrContractsView, type ContractAct, type EndTarget, type LeavingPerson } from "@/components/enterprise/professional/hr-contracts-view";
import { HrOrganizationView } from "@/components/enterprise/professional/hr-organization-view";
import { hrText, NO_LOOKUPS, type HrContract, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, ProfessionalTabs, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { useAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { employmentContractDeadline } from "@/lib/enterprise/hr-payroll/employment-life";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

const TABS = ["PEOPLE", "CONTRACTS", "ORG"] as const;
type Tab = (typeof TABS)[number];

/** The people of the company, their contracts and where they work: three views of one module, and one dialog at a time. */
export function EnterpriseHumanResourcesWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [address, changeAddress] = useAddress();
  const asked = address.get("tab") as Tab;
  const tab: Tab = TABS.includes(asked) ? asked : "PEOPLE";
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<HrLookups>(NO_LOOKUPS);
  const [lookupsLoading, setLookupsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [focusedEmployeeId, setFocusedEmployeeId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HrContract | null>(null);
  const [form, setForm] = useState<ContractFormTarget | null>(null);
  const [act, setAct] = useState<ContractAct | null>(null);
  const [ending, setEnding] = useState<EndTarget | null>(null);
  useToastMessage(message, "error");
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<HrLookups>>(`/api/enterprise/${organizationId}/hr-payroll-lookups?module=HUMAN_RESOURCES`)
      .then((body) => { if (active) { setLookups({ ...NO_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : hrText(locale)("hr.selectorsUnavailable")); })
      .finally(() => { if (active) setLookupsLoading(false); });
    return () => { active = false; };
  }, [organizationId, refreshKey, locale]);

  const unavailable = () => { setMessage(""); setMessage(t("common.recordUnavailable")); };
  const contracts = `/api/enterprise/${organizationId}/employment-contracts`;
  const forgetContract = useAddressedRecord<HrContract>({ param: "contract", entityType: "EnterpriseEmploymentContract", endpoint: contracts, onMissing: unavailable,
    // The list behind the record is the one it belongs to.
    onFound: (contract) => { setDetail(contract); if (tab !== "CONTRACTS") changeAddress((params) => params.set("tab", "CONTRACTS")); } });
  const forgetEmployee = useAddressedRecord<{ id: string }>({ param: "employee", entityType: "EnterpriseEmployee", endpoint: `/api/enterprise/${organizationId}/employees`, onMissing: unavailable, onFound: (employee) => setFocusedEmployeeId(employee.id) });
  const closeDetail = () => { setDetail(null); forgetContract(); };
  const closeEmployee = () => { setFocusedEmployeeId(null); forgetEmployee(); };
  const openTab = (next: Tab) => changeAddress((params) => { ["contract", "employee", "recordId", "entityType"].forEach((name) => params.delete(name)); if (next === "PEOPLE") params.delete("tab"); else params.set("tab", next); });

  /** A contract as it stands now, with what this person may do with it. */
  async function readContract(contractId: string) {
    const body = await professionalRequest<{ items: HrContract[] }>(`${contracts}?${new URLSearchParams({ id: contractId, page: "1", pageSize: "5" })}`).catch(() => null);
    const contract = body?.items.find((item) => item.id === contractId);
    if (!contract) unavailable();
    return contract;
  }
  async function openContract(contractId: string) { const contract = await readContract(contractId); if (contract) setDetail(contract); }
  async function leave(person: LeavingPerson, contractId: string | null) {
    const contract = contractId ? await readContract(contractId) : null;
    if (contract !== undefined) setEnding({ person, contract, departure: true });
  }

  function contractActions(contract: HrContract): BusinessContextAction[] {
    const working = contract.employee.employmentStatus === "ACTIVE" && !contract.archivedAt;
    const running = ["ACTIVE", "ENDED"].includes(contract.status);
    return [
      ...(contract.canDecide ? [{ id: "approve", label: t("contracts.approve"), icon: CheckCircle2, onSelect: () => setAct({ kind: "APPROVE", contract }) }, { id: "reject", label: t("contracts.reject"), icon: XCircle, destructive: true, onSelect: () => setAct({ kind: "REJECT", contract }) }] : []),
      ...(contract.canEdit ? [{ id: "edit", label: t(contract.status === "DRAFT" ? "hr.correct" : "hr.edit"), icon: Pencil, onSelect: () => setForm({ editing: contract }) }] : []),
      ...(lookups.canWrite && working && running ? [{ id: "next", label: t("hr.nextContract"), icon: FilePlus2, onSelect: () => setForm({ from: contract }) }] : []),
      ...(contract.canEnd ? [{ id: "end", label: t("hr.endContract"), icon: LogOut, onSelect: () => setEnding({ person: { id: contract.employeeId, name: contract.employee.displayName, revision: 0 }, contract, departure: false }) }] : []),
      ...(contract.canArchive ? [{ id: "archive", label: t("hr.archiveTitle"), icon: Archive, onSelect: () => setAct({ kind: "ARCHIVE", contract }) }] : []),
      ...(contract.canRestore ? [{ id: "restore", label: t("hr.restoreTitle"), icon: RotateCcw, onSelect: () => setAct({ kind: "RESTORE", contract }) }] : []),
    ];
  }
  /** One step stands out: the decision, the correction, or what follows a contract that ends. */
  const nextStep = (contract: HrContract) => contract.canDecide ? "approve" : contract.status === "DRAFT" && contract.canEdit ? "edit" : employmentContractDeadline(contract) === "OVER" ? "end" : employmentContractDeadline(contract) ? "next" : undefined;
  const personActions = (employee: HrEmployeeRow): BusinessContextAction[] => employee.archivedAt || employee.employmentStatus !== "ACTIVE" ? [] : [
    ...(lookups.canWrite && !employee.contracts.length ? [{ id: "contract", label: t("hr.newContract"), icon: FilePlus2, onSelect: () => setForm({ employeeId: employee.id }) }] : []),
    ...(lookups.canAdminister ? [{ id: "departure", label: t("hr.end.recordDeparture"), icon: LogOut, onSelect: () => void leave({ id: employee.id, name: employee.displayName, revision: employee.revision, directReports: employee._count.directReports }, employee.contracts[0]?.id || null) }] : []),
  ];

  const primary = !lookups.canWrite || tab === "ORG" ? null : tab === "CONTRACTS" ? { label: t("hr.newContract"), start: () => setForm({}) } : { label: t("hr.addPerson"), start: () => setCreating(true) };
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={primary ? <Button className="min-w-11" aria-label={primary.label} onClick={primary.start}><Plus aria-hidden="true" /><HeaderActionLabel label={primary.label} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={openTab} items={[{ id: "PEOPLE", label: t("hr.peopleTab") }, { id: "CONTRACTS", label: t("hr.contractsTab") }, { id: "ORG", label: t("hr.orgTab") }]} label={t("hr.views")} />
    {error ? <ProfessionalError message={error} /> : null}
    {tab === "PEOPLE" ? <EnterpriseEmployeesIdentityWorkspace organizationId={organizationId} organizationName={organizationName} lookups={lookups} refreshKey={refreshKey} onOpen={setFocusedEmployeeId} actionsFor={personActions} /> : null}
    {tab === "CONTRACTS" ? <HrContractsView organizationId={organizationId} organizationName={organizationName} lookups={lookups} refreshKey={refreshKey} onOpen={setDetail} actionsFor={contractActions} /> : null}
    {tab === "ORG" ? <HrOrganizationView organizationId={organizationId} lookups={lookups} loading={lookupsLoading} onOpen={setFocusedEmployeeId} onChanged={refresh} /> : null}
    <ProfessionalHelp moduleCode="HUMAN_RESOURCES" />

    <EmployeeCreateDialog open={creating} organizationId={organizationId} organizationName={organizationName} lookups={lookups} onClose={() => setCreating(false)} onChanged={refresh} />
    <EnterpriseEmployeeDossierDialog organizationId={organizationId} employeeId={focusedEmployeeId} lookups={lookups} onClose={closeEmployee} onChanged={refresh}
      onOpenContract={(id) => void openContract(id)} onNewContract={(employeeId) => setForm({ employeeId })} onEnd={(person, contractId) => void leave(person, contractId)} />
    <HrContractRecord organizationId={organizationId} contract={detail} lookups={lookups} actions={detail ? contractActions(detail) : []} next={detail ? nextStep(detail) : undefined} onClose={closeDetail} onOpenEmployee={(employeeId) => { closeDetail(); setFocusedEmployeeId(employeeId); }} />
    <HrContractForm organizationId={organizationId} target={form} lookups={lookups} onClose={() => setForm(null)} onChanged={refresh} />
    <ContractActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={refresh} />
    <EmploymentEndDialog organizationId={organizationId} target={ending} onClose={() => setEnding(null)} onChanged={refresh} />
  </ModuleWorkspace>;
}

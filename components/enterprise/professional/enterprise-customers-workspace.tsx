"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Building2, Link2, Pencil, Plus, UserRound } from "lucide-react";
import { EnterpriseIdentityLinkChoice, type EnterpriseIdentityLinkChoiceValue } from "@/components/enterprise/identity-links/identity-link-choice";
import { RelationshipOverviewPanel, type RelationshipOverviewLink } from "@/components/enterprise/identity-links/relationship-overview-panel";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { BusinessPartyCommercialPanel } from "@/components/enterprise/professional/business-party-commercial-panel";
import { publishEnterpriseCrmUpdate, subscribeEnterpriseCrmUpdates } from "@/lib/enterprise/crm-sales/client-sync";
import { commercialHotfixCopy } from "@/components/enterprise/professional/commercial-hotfix-copy";
import { CommercialDesign2Connections } from "@/components/enterprise/professional/commercial-design2-controls";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import {NgoAssociationRosterPanel} from "@/components/enterprise/professional/ngo-association-roster-panel";
import { NgoBeneficiariesPanel } from "@/components/enterprise/professional/ngo-beneficiaries-panel";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpEnumLabel, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RegisterPager, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { BusinessPartyIdentityFields, type BusinessPartyIdentityLabels } from "@/components/enterprise/shared/business-party-identity-fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleSection, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Contact = { id: string; contactType: string; label: string | null; value: string; isPrimary: boolean };
type Address = { id: string; addressType: string; line1: string; line2: string | null; city: string | null; stateProvince: string | null; postalCode: string | null; countryCode: string | null; isPrimary: boolean };
type Party = { id: string; code: string; partyType: "PERSON" | "ORGANIZATION"; legalName: string; displayName: string | null; primaryEmail: string | null; primaryPhone: string | null; taxIdentifier: string | null; registrationId: string | null; status: string; notes: string | null; revision: number; roles: Array<{ id: string; roleCode: string }>; contacts: Contact[]; addresses: Address[]; identityLink: RelationshipOverviewLink | null; identityLinks?: RelationshipOverviewLink[] };
type DuplicateCandidate = Pick<Party, "id" | "code" | "partyType" | "legalName" | "displayName" | "primaryEmail" | "primaryPhone" | "status">;

const CONTACT_LINK = "inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const ROLES = ["PROSPECT", "CUSTOMER", "SUPPLIER", "PARTNER", "CONTRACTOR"] as const;
function roleFilter(tab: string) { return ["PROSPECT", "CUSTOMER", "PARTNER", "CONTRACTOR", "SUPPLIER", "DONOR"].includes(tab) ? tab : ""; }
function relationForRoles(roles: string[]) { if (roles.includes("CUSTOMER")) return "CUSTOMER"; if (roles.includes("PROSPECT")) return "PROSPECT"; if (roles.includes("PARTNER")) return "PARTNER"; if (roles.includes("CONTRACTOR")) return "CONTRACTOR"; if (roles.includes("SUPPLIER")) return "SUPPLIER"; return "OTHER"; }
/** The main e-mail and phone are already at the top of the record. */
function otherContacts(party: Party) { return party.contacts.filter((contact) => contact.value !== party.primaryEmail && contact.value !== party.primaryPhone); }
function identityTone(status?: string | null) { if (status === "ACTIVE") return "success" as const; if (["INVITATION_PENDING", "REQUEST_PENDING", "USER_CONSENT_REQUIRED", "ORGANIZATION_APPROVAL_REQUIRED"].includes(status || "")) return "warning" as const; if (["REFUSED", "EXPIRED", "REVOKED", "CANCELLED"].includes(status || "")) return "danger" as const; return "neutral" as const; }

export function EnterpriseCustomersWorkspace({ organizationId, organizationName, definition, sectorCode }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition; sectorCode?: string | null }) {
  const router = useRouter();
  const locale = useProfessionalErpLocale();
  const hotfix = commercialHotfixCopy(locale);
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const nonprofit = sectorCode === "NGO_ASBL";
  const directoryTitle = t(nonprofit ? "customers.ngoTitle" : "customers.title");
  const directoryRoles = nonprofit ? ["DONOR", "PARTNER", "OTHER", ...ROLES.filter(role => role !== "PARTNER")] : ROLES;
  const initialRole = nonprofit ? "PARTNER" : "PROSPECT";
  const identityLabels: BusinessPartyIdentityLabels = {
    identityTitle: t("customers.identityTitle"),
    identityDescription: t("customers.identityDescription"),
    contactTitle: t("customers.contactTitle"),
    contactDescription: t("customers.contactDescription"),
    partyType: t("customers.recordType"),
    personType: professionalErpEnumLabel(locale, "partyType", "PERSON"),
    organizationType: professionalErpEnumLabel(locale, "partyType", "ORGANIZATION"),
    legalNamePerson: t("customers.fullName"),
    legalNameOrganization: t("customers.legalName"),
    displayName: t("customers.displayName"),
    taxIdentifier: t("customers.taxIdentifier"),
    registrationId: t("customers.registrationId"),
    primaryEmail: t("customers.primaryEmail"),
    primaryPhone: t("customers.primaryPhone"),
    addressLine1: t("customers.address"),
    addressLine2: t("customers.addressLine2"),
    city: t("customers.city"),
    stateProvince: t("customers.stateProvince"),
    postalCode: t("customers.postalCode"),
    countryCode: t("customers.countryCode"),
  };
  const [tab, setTab] = useState("ALL");
  const [search, setSearch] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [navigationStateReady, setNavigationStateReady] = useState(false);
  // Preserve the CRM list context in the URL for contextual return and browser navigation.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const restoredTab = params.get("listTab");
    if (restoredTab && (["ALL", "PROSPECT", "CUSTOMER", "ORGANIZATION", "PERSON", "PARTNER", "CONTRACTOR", "SUPPLIER"].includes(restoredTab) || (nonprofit && restoredTab === "DONOR"))) setTab(restoredTab);
    if (params.has("listSearch")) setSearch(params.get("listSearch") || "");
    const restoredPage = Number(params.get("listPage"));
    if (Number.isInteger(restoredPage) && restoredPage > 0 && restoredPage <= 10000) setPage(restoredPage);
    setNavigationStateReady(true);
  }, [organizationId, nonprofit]);
  useEffect(() => {
    if (!navigationStateReady) return;
    const url = new URL(window.location.href);
    if (tab !== "ALL") url.searchParams.set("listTab", tab);
    else url.searchParams.delete("listTab");
    if (search.trim()) url.searchParams.set("listSearch", search.trim());
    else url.searchParams.delete("listSearch");
    if (page > 1) url.searchParams.set("listPage", String(page));
    else url.searchParams.delete("listPage");
    const updated = url.pathname + url.search + url.hash;
    if (updated !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, "", updated);
    }
  }, [navigationStateReady, tab, search, page]);
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => subscribeEnterpriseCrmUpdates(organizationId, () => setRefreshKey((value) => value + 1)), [organizationId]);
  const [createOpen, setCreateOpen] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") === "create") setCreateOpen(true);
  }, [organizationId]);
  const [detail, setDetail] = useState<Party | null>(null);
  const [edit, setEdit] = useState<Party | null>(null);
  const [identityChoice, setIdentityChoice] = useState<EnterpriseIdentityLinkChoiceValue>("MANUAL_ONLY");
  const [partyType, setPartyType] = useState<"PERSON" | "ORGANIZATION">("PERSON");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([initialRole]);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  useToastMessage(message, "error");
  useToastMessage(success, "success");
  useToastMessage(warning, "warning");

  const params = useMemo(() => { const value = new URLSearchParams({ page: String(page), pageSize: "20" }); if (search.trim()) value.set("search", search.trim()); const role = roleFilter(tab); if (role) value.set("role", role); if (tab === "PERSON" || tab === "ORGANIZATION") value.set("partyType", tab); if (recordStatus) value.set("status", recordStatus); if (dateFrom) value.set("dateFrom", dateFrom); if (dateTo) value.set("dateTo", dateTo); return value; }, [page, search, tab, recordStatus, dateFrom, dateTo]);
  const collection = useProfessionalCollection<Party, { viewTotals?: Record<string, number> }>({ endpoint: `/api/enterprise/${organizationId}/business-parties`, params, refreshKey });

  function resetForm() { setIdentityChoice("MANUAL_ONLY"); setPartyType("PERSON"); setSelectedRoles([tab === "DONOR" && nonprofit ? "DONOR" : initialRole]); setDuplicates([]); setMessage(""); }
  function resetFeedback() { setMessage(""); setSuccess(""); setWarning(""); }

  async function checkDuplicates(form: FormData) {
    const legalName = String(form.get("legalName") || "").trim(); if (legalName.length < 2) return [];
    const query = new URLSearchParams({ legalName }); const email = String(form.get("primaryEmail") || "").trim(); const phone = String(form.get("primaryPhone") || "").trim(); if (email) query.set("primaryEmail", email); if (phone) query.set("primaryPhone", phone);
    const response = await fetch(`/api/enterprise/${organizationId}/business-parties/duplicates?${query.toString()}`, { cache: "no-store" }); const body = await response.json().catch(() => ({ items: [] })); const items = response.ok && Array.isArray(body.items) ? body.items as DuplicateCandidate[] : []; setDuplicates(items); return items;
  }

  async function sendIdentityInvitation(party: Party) {
    if (!party.primaryEmail) throw new Error(t("customers.invitationEmailRequired"));
    await professionalMutation(`/api/enterprise/${organizationId}/identity-link-invitations`, { email: party.primaryEmail, displayName: party.displayName || party.legalName, businessPartyId: party.id, relationType: relationForRoles(party.roles.map((role) => role.roleCode)), purpose: t("customers.invitationPurpose", { organization: organizationName }) });
  }

  async function createParty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); resetFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try {
      const candidates = await checkDuplicates(form); if (candidates.length && form.get("duplicateConfirmed") !== "yes") { setMessage(t("customers.duplicateWarning")); return; }
      const email = String(form.get("primaryEmail") || "").trim(); const phone = String(form.get("primaryPhone") || "").trim(); const address = String(form.get("addressLine1") || "").trim();
      const result = await professionalMutation(`/api/enterprise/${organizationId}/business-parties`, {
        partyType, legalName: String(form.get("legalName") || ""), displayName: String(form.get("displayName") || "") || null,
        taxIdentifier: String(form.get("taxIdentifier") || "") || null, registrationId: String(form.get("registrationId") || "") || null,
        primaryEmail: email || null, primaryPhone: phone || null, roles: selectedRoles,
        contacts: [...(email ? [{ contactType: "EMAIL", label: t("customers.primaryEmailPayloadLabel"), value: email, isPrimary: true }] : []), ...(phone ? [{ contactType: "PHONE", label: t("customers.primaryPhonePayloadLabel"), value: phone, isPrimary: !email }] : [])],
        addresses: address ? [{ addressType: "PRIMARY", label: t("customers.primaryAddressPayloadLabel"), line1: address, line2: String(form.get("addressLine2") || "") || null, city: String(form.get("city") || "") || null, stateProvince: String(form.get("stateProvince") || "") || null, postalCode: String(form.get("postalCode") || "") || null, countryCode: String(form.get("countryCode") || "") || null, isPrimary: true }] : [],
        notes: String(form.get("notes") || "") || null,
      });
      const party = result.party as Party;
      if (party && identityChoice !== "MANUAL_ONLY" && identityChoice !== "LINK_LATER") {
        try { await sendIdentityInvitation({ ...party, primaryEmail: email || party.primaryEmail, roles: party.roles?.length ? party.roles : selectedRoles.map((roleCode, index) => ({ id: String(index), roleCode })) }); }
        catch { setWarning(hotfix.savedPartyInvitationPending); }
      }
      setCreateOpen(false); resetForm(); setRefreshKey((value) => value + 1); setSuccess(hotfix.savedParty);
      publishEnterpriseCrmUpdate(organizationId, party.id);
      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      if (returnTo && new RegExp("^/enterprise-identity-admin(?:[?]link=[A-Za-z0-9_-]+)?$").test(returnTo)) {
        router.push(`${returnTo}${returnTo.includes("?") ? "&" : "?"}createdParty=${encodeURIComponent(party.id)}`);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.createFailed")); }
    finally { setBusy(false); }
  }

  async function retryIdentityInvitation(party: Party) {
    resetFeedback(); setBusy(true);
    try { await sendIdentityInvitation(party); setDetail(null); setRefreshKey((value) => value + 1); setSuccess(t("customers.relationshipTitle")); }
    catch (error) { setMessage(error instanceof Error ? error.message : t("common.createFailed")); }
    finally { setBusy(false); }
  }

  async function updateParty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!edit) return; resetFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try { await professionalMutation(`/api/enterprise/${organizationId}/business-parties`, { partyId: edit.id, displayName: String(form.get("displayName") || "") || null, primaryEmail: String(form.get("primaryEmail") || "") || null, primaryPhone: String(form.get("primaryPhone") || "") || null, primaryAddress: String(form.get("addressLine1") || "").trim() ? { addressType: "PRIMARY", line1: String(form.get("addressLine1") || "").trim(), line2: String(form.get("addressLine2") || "") || null, city: String(form.get("city") || "") || null, stateProvince: String(form.get("stateProvince") || "") || null, postalCode: String(form.get("postalCode") || "") || null, countryCode: String(form.get("countryCode") || "") || null, isPrimary: true } : null, notes: String(form.get("notes") || "") || null, status: String(form.get("status") || edit.status), revision: edit.revision }, "PATCH"); setEdit(null); setRefreshKey((value) => value + 1); setSuccess(hotfix.savedParty); publishEnterpriseCrmUpdate(organizationId, edit.id); }
    catch (error) { setMessage(error instanceof Error ? error.message : t("common.updateFailed")); } finally { setBusy(false); }
  }

  function openEdit(party: Party) { resetFeedback(); setDetail(null); setEdit(party); }
  const exportColumns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code tiers", labelEn: "Party code", get: row => String(row.code || "") },
    { key: "name", labelFr: "Nom / raison sociale", labelEn: "Person / organization", get: row => String(row.displayName || row.legalName || "") },
    { key: "type", labelFr: "Nature", labelEn: "Kind", get: row => professionalErpEnumLabel(locale, "partyType", String(row.partyType || "")) },
    { key: "roles", labelFr: "Rôles", labelEn: "Roles", get: row => (Array.isArray(row.roles) ? row.roles : []).map(role => professionalErpEnumLabel(locale, "role", String((role as { roleCode?: string }).roleCode || ""))).join(" · ") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: row => professionalErpEnumLabel(locale, "status", String(row.status || "")) },
    { key: "email", labelFr: "Email", labelEn: "Email", get: row => String(row.primaryEmail || "") },
    { key: "phone", labelFr: "Téléphone", labelEn: "Phone", get: row => String(row.primaryPhone || "") },
    { key: "created", labelFr: "Création", labelEn: "Created", get: row => String(row.createdAt || "").slice(0, 10) },
  ];
  const exportFilters = { search, role: roleFilter(tab), partyType: tab === "PERSON" || tab === "ORGANIZATION" ? tab : "", status: recordStatus, dateFrom, dateTo };
  // The server counts every view with the filters of the list: a total is that of the list it opens.
  const viewTotals = collection.extra.viewTotals || {};
  const viewTotal = (view: string) => knownTotal(collection, viewTotals[view] ?? 0);
  const tabs = [{ id: "ALL", label: t("customers.tabAll") }, ...(nonprofit ? [{ id: "DONOR", label: t("customers.tabDonors") }] : []), { id: "PROSPECT", label: t("customers.tabProspects") }, { id: "CUSTOMER", label: t("customers.tabCustomers") }, { id: "ORGANIZATION", label: t("customers.tabOrganizations") }, { id: "PERSON", label: t("customers.tabPeople") }, { id: "PARTNER", label: t("customers.tabPartners") }]
    .map((view) => ({ ...view, count: viewTotal(view.id) }));
  const canWrite = collection.canWrite || collection.canManage;
  const statusLabel = (value: string) => professionalErpEnumLabel(locale, "status", value);
  const roleLabels = (party: Party) => party.roles.map((role) => professionalErpEnumLabel(locale, "role", role.roleCode)).join(" · ") || t("common.noRole");
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(recordStatus && recordStatus !== "INACTIVE" ? [{ key: "status", label: statusLabel(recordStatus), onRemove: () => { setRecordStatus(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || recordStatus || dateFrom || dateTo || tab !== "ALL");
  const pendingIdentity = knownTotal(collection, collection.metrics.pendingIdentity) || 0;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={directoryTitle} primaryAction={canWrite ? <Button className="min-w-11" onClick={() => { resetForm(); resetFeedback(); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("customers.newRecord")}</span></Button> : undefined} />
    {nonprofit ? <><NgoBeneficiariesPanel organizationId={organizationId} locale={locale} /><NgoAssociationRosterPanel organizationId={organizationId} locale={locale} /></> : null}
    <ProfessionalTabs value={tab} onChange={(value) => { setTab(value); setPage(1); }} items={tabs} label={t("customers.viewsLabel")} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("customers.searchPlaceholder")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={directoryTitle}
        subtitleFr="DTSC Platform · Gestion commerciale & traçabilité" subtitleEn="DTSC Platform · Business operations & traceability"
        endpoint={`/api/enterprise/${organizationId}/business-parties`} filters={exportFilters} columns={exportColumns}
        reportFilters={[
          ...(search.trim() ? [{ label: t("common.reportSearch"), value: search.trim() }] : []),
          ...(tab !== "ALL" ? [{ label: t("common.reportView"), value: tabs.find((view) => view.id === tab)?.label || tab }] : []),
          ...(recordStatus ? [{ label: t("customers.status"), value: statusLabel(recordStatus) }] : []),
          ...(periodLabel ? [{ label: t("common.reportPeriod"), value: periodLabel }] : []),
        ]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        status={recordStatus} onStatusChange={(next) => { setRecordStatus(next); setPage(1); }}
        statuses={[{ id: "", label: t("common.allStatuses") }, { id: "ACTIVE", label: statusLabel("ACTIVE") }, { id: "INACTIVE", label: statusLabel("INACTIVE") }]}
        folded={{
          applied, onReset: () => { setRecordStatus(""); setDateFrom(""); setDateTo(""); setPage(1); }, resultCount: collection.pagination.total,
          quick: <FilterChip active={recordStatus === "INACTIVE"} onSelect={() => { setRecordStatus(recordStatus === "INACTIVE" ? "" : "INACTIVE"); setPage(1); }}>{t("customers.inactiveOnly")}</FilterChip>,
        }} />} />
    {message && !createOpen && !edit && !detail ? <ProfessionalError message={message} /> : null}
    <ErpDesign2RegisterSection id="customer-records" hideHeading title={directoryTitle}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading /> : collection.items.length ? <BusinessList ariaLabel={t("customers.listAria")}>{collection.items.map((item) => <BusinessListItem key={item.id}
        title={item.displayName || item.legalName}
        leading={item.partyType === "PERSON" ? <UserRound aria-hidden="true" className="size-5 text-dtsc-muted" /> : <Building2 aria-hidden="true" className="size-5 text-dtsc-muted" />}
        status={item.status !== "ACTIVE" || item.identityLink ? <RegisterStanding>
          {item.status !== "ACTIVE" ? <StatusBadge>{statusLabel(item.status)}</StatusBadge> : null}
          {item.identityLink ? <StatusBadge tone={identityTone(item.identityLink.status)}>{professionalErpEnumLabel(locale, "identityStatus", item.identityLink.status)}</StatusBadge> : null}
        </RegisterStanding> : undefined}
        meta={`${roleLabels(item)} · ${item.code}`}
        description={[item.primaryEmail, item.primaryPhone, item.addresses[0]?.city].filter(Boolean).join(" · ") || t("common.contactToComplete")}
        onOpen={() => { resetFeedback(); setDetail(item); }} openLabel={t("customers.openRecord", { name: item.displayName || item.legalName })} />)}</BusinessList>
        : <EmptyState compact title={filtered ? t("customers.noMatch") : t("customers.emptyTitle")} description={filtered ? t("common.noMatchHelp") : t("customers.emptyDescription")} />}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
    <p className="text-meta text-dtsc-muted">{nonprofit ? t("customers.ngoDescription") : locale === "en" ? definition.descriptionEn : definition.descriptionFr}{pendingIdentity > 0 ? ` ${t("customers.pendingIdentityNote", { count: pendingIdentity, suffix: pendingIdentity === 1 ? "" : "s" })}` : ""}</p>
    <CommercialDesign2Connections locale={locale} items={[{ module: "CRM_PIPELINE", labelFr: "Opportunités", labelEn: "Opportunities" }, { module: "SALES_QUOTES_ORDERS", labelFr: "Devis et commandes", labelEn: "Quotes and orders" }, { module: "CONTRACTS", labelFr: "Contrats", labelEn: "Contracts" }]} />
    <ProfessionalHelp moduleCode="CRM_CUSTOMERS" />

    <Dialog open={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} title={t("customers.createDialogTitle")} description={t("customers.createDialogDescription")} className="h-[94dvh] max-w-5xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button><Button type="submit" form="customer-create-form" disabled={busy || !selectedRoles.length}>{busy ? t("common.saving") : t("customers.saveRecord")}</Button></>}>
      <form id="customer-create-form" onSubmit={createParty} className="grid gap-6 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<ProfessionalFormSection title={t("customers.typeRolesTitle")} description={t("customers.typeRolesDescription")}><div className="grid gap-2 md:col-span-2 sm:grid-cols-2 lg:grid-cols-5">{directoryRoles.map((role) => <label key={role} className="flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border px-3 text-sm font-semibold"><input type="checkbox" checked={selectedRoles.includes(role)} onChange={(event) => setSelectedRoles((current) => event.target.checked ? [...new Set([...current, role])] : current.filter((item) => item !== role))} />{professionalErpEnumLabel(locale, "role", role)}</label>)}</div></ProfessionalFormSection><BusinessPartyIdentityFields partyType={partyType} onPartyTypeChange={setPartyType} labels={identityLabels} />{partyType === "PERSON" ? <ProfessionalFormSection title={t("customers.relationshipTitle")} description={t("customers.relationshipDescription")}><div className="md:col-span-2"><EnterpriseIdentityLinkChoice value={identityChoice} onChange={setIdentityChoice} helper={t("customers.relationshipHelper")} /></div></ProfessionalFormSection> : null}<ProfessionalFormSection title={t("customers.notesDuplicatesTitle")}><Field label={t("customers.notes")}><textarea name="notes" rows={4} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2" /></Field><label className="flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border px-3 text-sm font-semibold"><input type="checkbox" name="duplicateConfirmed" value="yes" />{t("customers.forceDuplicate")}</label>{duplicates.length ? <div className="md:col-span-2 rounded-xl border border-dtsc-warning/40 bg-dtsc-warning-soft p-4"><p className="font-semibold">{t("customers.duplicatesTitle")}</p>{duplicates.map((candidate) => <p key={candidate.id} className="mt-2 text-sm">{candidate.code} · {candidate.displayName || candidate.legalName} · {candidate.primaryEmail || candidate.primaryPhone || t("common.noContactValue")}</p>)}</div> : null}</ProfessionalFormSection></form>
    </Dialog>

    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.displayName || detail?.legalName || t("customers.detailFallbackTitle")} description={detail ? `${professionalErpEnumLabel(locale, "partyType", detail.partyType)} · ${detail.code}` : undefined} className="max-w-3xl"
      footer={detail && canWrite ? <Button variant="outline" onClick={() => openEdit(detail)}><Pencil aria-hidden="true" />{t("customers.editRecord")}</Button> : undefined}>
      {detail ? <div className="grid min-w-0 gap-6">
        {message ? <ProfessionalError message={message} /> : null}
        <RecordFacts facts={[
          { label: t("customers.roles"), value: roleLabels(detail) },
          { label: t("customers.status"), value: <StatusBadge tone={detail.status === "ACTIVE" ? "success" : "neutral"}>{statusLabel(detail.status)}</StatusBadge> },
          { label: t("customers.email"), value: detail.primaryEmail ? <a className={CONTACT_LINK} href={`mailto:${detail.primaryEmail}`}>{detail.primaryEmail}</a> : t("common.notProvided") },
          { label: t("customers.phone"), value: detail.primaryPhone ? <a className={CONTACT_LINK} href={`tel:${detail.primaryPhone.replace(/[^\d+]/g, "")}`}>{detail.primaryPhone}</a> : t("common.notProvided") },
          ...(detail.notes ? [{ label: t("customers.notes"), value: <span className="whitespace-pre-wrap">{detail.notes}</span> }] : []),
        ]} />
        {otherContacts(detail).length ? <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("customers.contacts")}</h3><BusinessList ariaLabel={t("customers.contactsAria")}>{otherContacts(detail).map((contact) => <BusinessListItem key={contact.id} title={contact.value} meta={contact.label || undefined} />)}</BusinessList></section> : null}
        {detail.addresses.length ? <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("customers.addresses")}</h3><BusinessList ariaLabel={t("customers.addressesAria")}>{detail.addresses.map((address) => <BusinessListItem key={address.id} title={address.line1} meta={[address.line2, address.postalCode, address.city, address.countryCode].filter(Boolean).join(" · ")} />)}</BusinessList></section> : null}
        <BusinessPartyCommercialPanel organizationId={organizationId} businessPartyId={detail.id} locale={locale} />
        <ModuleSection title={t("customers.relationshipSection")} description={t("customers.relationshipSectionDescription")}>{detail.code.startsWith("SYS-GAMING-WALKIN-") ? <p className="text-sm text-dtsc-muted">{t("customers.systemWalkInNoRelationship")}</p> : (detail.identityLinks?.length || detail.identityLink) ? <RelationshipOverviewPanel key={detail.id} organizationId={organizationId} partyId={detail.id} links={detail.identityLinks?.length ? detail.identityLinks : detail.identityLink ? [detail.identityLink] : []} /> : <div className="grid gap-3"><EmptyState compact title={t("customers.noRelationshipTitle")} description={t("customers.noRelationshipDescription")} />{detail.partyType === "PERSON" && detail.primaryEmail && canWrite ? <Button disabled={busy} onClick={() => void retryIdentityInvitation(detail)}><Link2 aria-hidden="true" />{t("customers.invite")}</Button> : null}</div>}</ModuleSection>
      </div> : null}
    </Dialog>

    <Dialog open={Boolean(edit)} onClose={() => { if (!busy) setEdit(null); }} title={t("customers.editDialogTitle")} className="h-[90dvh] max-w-3xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => setEdit(null)}>{t("common.cancel")}</Button><Button type="submit" form="customer-edit-form" disabled={busy}>{busy ? t("common.saving") : t("common.save")}</Button></>}>
      {edit ? <form id="customer-edit-form" onSubmit={updateParty} className="grid gap-6 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<ProfessionalFormSection title={t("customers.editableInformation")}><Field label={t("customers.displayName")}><Input name="displayName" defaultValue={edit.displayName || ""} /></Field><Field label={t("customers.primaryEmail")}><Input name="primaryEmail" type="email" defaultValue={edit.primaryEmail || ""} /></Field><Field label={t("customers.primaryPhone")}><Input name="primaryPhone" defaultValue={edit.primaryPhone || ""} /></Field><Field label={t("customers.status")}><NativeSelect name="status" defaultValue={edit.status} items={[{ id: "ACTIVE", label: professionalErpEnumLabel(locale, "status", "ACTIVE") }, { id: "INACTIVE", label: professionalErpEnumLabel(locale, "status", "INACTIVE") }]} /></Field><Field label={t("customers.notes")}><textarea name="notes" defaultValue={edit.notes || ""} rows={5} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2" /></Field></ProfessionalFormSection>
        <ProfessionalFormSection title={t("customers.address")}>
          <Field label={t("customers.address")}><Input name="addressLine1" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.line1 || ""} /></Field>
          <Field label={t("customers.addressLine2")}><Input name="addressLine2" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.line2 || ""} /></Field>
          <Field label={t("customers.city")}><Input name="city" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.city || ""} /></Field>
          <Field label={t("customers.stateProvince")}><Input name="stateProvince" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.stateProvince || ""} /></Field>
          <Field label={t("customers.postalCode")}><Input name="postalCode" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.postalCode || ""} /></Field>
          <Field label={t("customers.countryCode")}><Input name="countryCode" defaultValue={(edit.addresses.find((entry) => entry.isPrimary) || edit.addresses[0])?.countryCode || ""} maxLength={3} /></Field>
        </ProfessionalFormSection></form> : null}
    </Dialog>
  </ModuleWorkspace>;
}

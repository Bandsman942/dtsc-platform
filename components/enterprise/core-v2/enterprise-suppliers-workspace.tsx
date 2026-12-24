"use client";

import { Archive, CheckCircle2, Eye, PauseCircle, Plus, UserPlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { EnterpriseIdentityLinkChoice, type EnterpriseIdentityLinkChoiceValue } from "@/components/enterprise/identity-links/identity-link-choice";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading, ProfessionalSearch } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, replaceAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { BusinessPartyIdentityFields, type BusinessPartyIdentityLabels } from "@/components/enterprise/shared/business-party-identity-fields";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { ModuleHeader, ModuleSection, ModuleToolbar } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { Field, formatEnterpriseAmount, NativeSelect, statusLabel, statusTone } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseV2Mutation, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";
import { enterpriseCoreT, type EnterpriseCoreKey } from "@/lib/enterprise-core-i18n";
import { ENTERPRISE_SUPPLIER_CATEGORIES } from "@/lib/enterprise/procurement/constants";
import { publishEnterpriseCrmUpdate } from "@/lib/enterprise/crm-sales/client-sync";

type IdentityLink = { id: string; status: string; requestedRelationType: string; activatedAt: string | null; expiresAt: string | null };
type SupplierContact = { id: string; name: string; title: string | null; email: string | null; phone: string | null; isPrimary: boolean; identityLink: IdentityLink | null };
type SupplierItem = { id: string; legalName: string; displayName: string | null; supplierType: string | null; category: string | null; status: string; email: string | null; phone: string | null; website: string | null; addressLine: string | null; city: string | null; country: string | null; taxIdentifier: string | null; registrationId: string | null; notes: string | null; revision: number; contacts: SupplierContact[]; identityLink: IdentityLink | null; _count: { purchases: number } };
type LegacyRecord = { id: string; title: string; description: string | null; status: string; updatedAt: string };
type PartyOption = { id: string; code: string; partyType: "PERSON" | "ORGANIZATION"; legalName: string; displayName: string | null; primaryEmail: string | null; primaryPhone: string | null; taxIdentifier: string | null; registrationId: string | null; roles: Array<{ roleCode: string; status: string }>; supplierId: string | null; supplierLinkArchived: boolean };

type SupplierPurchase = { id: string; reference: string; title: string; status: string; currency: string; totalAmount: string | number; createdAt: string };
type SupplierDecision = { item: SupplierItem; action: "SUSPEND" | "ARCHIVE" };

const supplierStatuses = ["PROSPECT", "ACTIVE", "SUSPENDED", "INACTIVE"];
const quickStatuses = ["ACTIVE", "PROSPECT", "SUSPENDED"];

function identityTone(status?: string | null) {
  return status === "ACTIVE" ? "success" as const : ["REFUSED", "EXPIRED", "REVOKED", "CANCELLED"].includes(status || "") ? "danger" as const : status ? "warning" as const : "neutral" as const;
}
function identityStatusLabel(locale: string | null | undefined, status: string) { return enterpriseCoreT(locale, `suppliers.identity.${status}` as EnterpriseCoreKey); }
function supplierTypeLabel(locale: string | null | undefined, supplierType?: string | null) { return enterpriseCoreT(locale, `suppliers.type.${supplierType === "PERSON" ? "PERSON" : "ORGANIZATION"}` as EnterpriseCoreKey); }
function supplierCategoryLabel(locale: string | null | undefined, category: string | null) {
  if (!category) return enterpriseCoreT(locale, "suppliers.category.uncategorized");
  return ENTERPRISE_SUPPLIER_CATEGORIES.some((code) => code === category) ? enterpriseCoreT(locale, `suppliers.category.${category}` as EnterpriseCoreKey) : category;
}

export function EnterpriseSuppliersWorkspace({ organizationId, organizationName = "Entreprise", canWrite, canManage, locale, tabs, legacyRecords = [] }: { organizationId: string; organizationName?: string; /** Create a supplier and its contacts. */ canWrite: boolean; /** Activate, suspend, archive. */ canManage: boolean; /** The views of the module, under its title. */ tabs?: ReactNode; locale?: string | null; legacyRecords?: LegacyRecord[] }) {
  const t = (key: EnterpriseCoreKey, vars?: Record<string, string | number>) => enterpriseCoreT(locale, key, vars);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [country, setCountry] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [decision, setDecision] = useState<SupplierDecision | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [purchases, setPurchases] = useState<{ id: string; items: SupplierPurchase[] } | "error" | null>(null);
  const displayLocale: "fr" | "en" = locale === "en" ? locale : "fr";
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [detail, setDetail] = useState<SupplierItem | null>(null);
  const [contactTarget, setContactTarget] = useState<SupplierItem | null>(null);
  const [feedback, setFeedback] = useState("");
  const [createError, setCreateError] = useState("");
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<"EXISTING" | "NEW">("EXISTING");
  const [partyType, setPartyType] = useState<"PERSON" | "ORGANIZATION">("ORGANIZATION");
  const [partySearch, setPartySearch] = useState("");
  const [partyOptions, setPartyOptions] = useState<PartyOption[]>([]);
  const [partyLoading, setPartyLoading] = useState(false);
  const [partyLoadError, setPartyLoadError] = useState("");
  const [businessPartyId, setBusinessPartyId] = useState("");
  const [category, setCategory] = useState("");
  const [supplierStatus, setSupplierStatus] = useState("PROSPECT");
  const [website, setWebsite] = useState("");
  const [supplierIdentityChoice, setSupplierIdentityChoice] = useState<EnterpriseIdentityLinkChoiceValue>("MANUAL_ONLY");
  const [contactIdentityChoice, setContactIdentityChoice] = useState<EnterpriseIdentityLinkChoiceValue>("MANUAL_ONLY");

  useToastMessage(feedback, "success");
  useToastMessage(actionError, "error");
  /** A technical code never reaches the person. */
  const readable = (error: unknown) => error instanceof Error && error.message && !/^[A-Z][A-Z_]+$/.test(error.message) ? error.message : t("purchases.failed");
  useToastMessage(createError, "error");
  useToastMessage(warning, "warning");

  const params = useMemo(() => { const value = new URLSearchParams({ page: String(page), pageSize: "20" }); if (search.trim()) value.set("search", search.trim()); if (statusFilter) value.set("status", statusFilter); if (country.trim()) value.set("country", country.trim()); if (categoryFilter) value.set("category", categoryFilter); if (dateFrom) value.set("dateFrom", dateFrom); if (dateTo) value.set("dateTo", dateTo); return value; }, [page, search, statusFilter, country, categoryFilter, dateFrom, dateTo]);
  const collection = useEnterpriseV2Collection<SupplierItem>({ endpoint: `/api/enterprise/${organizationId}/suppliers`, params, refreshKey });
  const forgetAddress = useAddressedRecord<SupplierItem>({ param: "supplier", entityType: "EnterpriseSupplier", endpoint: `/api/enterprise/${organizationId}/suppliers`, onFound: setDetail, onMissing: () => setActionError(professionalErpT(displayLocale, "common.recordUnavailable")) });
  function closeDetail() {
    setDetail(null);
    // The link named the supplier alone: once it is closed, the person stays among the suppliers.
    replaceAddress((params) => { if (params.get("supplier") || params.get("entityType") === "EnterpriseSupplier") params.set("tab", "SUPPLIERS"); });
    forgetAddress();
  }

  // The record adds the purchases of the supplier, those that this person may read.
  const detailId = detail?.id;
  useEffect(() => {
    if (!detailId) { setPurchases(null); return; }
    const controller = new AbortController();
    void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/suppliers/${encodeURIComponent(detailId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as { supplier?: { purchases?: SupplierPurchase[] } } | null;
        if (controller.signal.aborted) return;
        setPurchases(response.ok && body?.supplier?.purchases ? { id: detailId, items: body.supplier.purchases } : "error");
      })
      .catch(() => { if (!controller.signal.aborted) setPurchases("error"); });
    return () => controller.abort();
  }, [detailId, organizationId]);

  const identityLabels: BusinessPartyIdentityLabels = {
    identityTitle: t("suppliers.onboarding.identityTitle"),
    identityDescription: t("suppliers.onboarding.identityDescription"),
    contactTitle: t("suppliers.onboarding.contactTitle"),
    contactDescription: t("suppliers.onboarding.contactDescription"),
    partyType: t("suppliers.onboarding.partyType"),
    personType: t("suppliers.type.PERSON"),
    organizationType: t("suppliers.type.ORGANIZATION"),
    legalNamePerson: t("suppliers.onboarding.legalName.person"),
    legalNameOrganization: t("suppliers.onboarding.legalName.organization"),
    displayName: t("suppliers.onboarding.displayName"),
    taxIdentifier: t("suppliers.onboarding.taxIdentifier"),
    registrationId: t("suppliers.onboarding.registrationId"),
    primaryEmail: t("suppliers.onboarding.primaryEmail"),
    primaryPhone: t("suppliers.onboarding.primaryPhone"),
    addressLine1: t("suppliers.onboarding.addressLine1"),
    addressLine2: t("suppliers.onboarding.addressLine2"),
    city: t("suppliers.onboarding.city"),
    stateProvince: t("suppliers.onboarding.stateProvince"),
    postalCode: t("suppliers.onboarding.postalCode"),
    countryCode: t("suppliers.onboarding.countryCode"),
  };

  useEffect(() => {
    if (!createOpen || mode !== "EXISTING") return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPartyLoading(true); setPartyLoadError("");
      const query = new URLSearchParams({ page: "1", pageSize: "30" });
      if (partySearch.trim()) query.set("search", partySearch.trim());
      try {
        const response = await fetch(`/api/enterprise/${organizationId}/suppliers/party-options?${query.toString()}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json().catch(() => null) as { items?: PartyOption[]; message?: string } | null;
        if (!response.ok || !body?.items) throw new Error(body?.message || t("suppliers.onboarding.loadFailed"));
        setPartyOptions(body.items);
      } catch (error) {
        if (controller.signal.aborted) return;
        setPartyLoadError(error instanceof Error ? error.message : t("suppliers.onboarding.loadFailed"));
      } finally { if (!controller.signal.aborted) setPartyLoading(false); }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [createOpen, mode, organizationId, partySearch]);

  function resetCreate() {
    setMode("EXISTING"); setPartyType("ORGANIZATION"); setPartySearch(""); setPartyOptions([]); setPartyLoadError(""); setBusinessPartyId("");
    setCategory(""); setSupplierStatus("PROSPECT"); setWebsite(""); setSupplierIdentityChoice("MANUAL_ONLY"); setCreateError(""); setWarning("");
  }

  const acting = useRef(false);

  async function createSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(""); setWarning(""); setFeedback("");
    const form = new FormData(event.currentTarget);
    if (mode === "EXISTING" && !businessPartyId) { setCreateError(t("suppliers.onboarding.choosePartyPlaceholder")); return; }
    setBusy(true);
    try {
      const base = { mode, category, status: supplierStatus, website } as const;
      const email = String(form.get("primaryEmail") || "").trim();
      const phone = String(form.get("primaryPhone") || "").trim();
      const address = String(form.get("addressLine1") || "").trim();
      const payload = mode === "EXISTING" ? { ...base, businessPartyId } : {
        ...base,
        party: {
          partyType,
          legalName: String(form.get("legalName") || ""),
          displayName: String(form.get("displayName") || "") || null,
          taxIdentifier: String(form.get("taxIdentifier") || "") || null,
          registrationId: String(form.get("registrationId") || "") || null,
          primaryEmail: email || null,
          primaryPhone: phone || null,
          contacts: [
            ...(email ? [{ contactType: "EMAIL", label: t("suppliers.onboarding.primaryEmail"), value: email, isPrimary: true }] : []),
            ...(phone ? [{ contactType: "PHONE", label: t("suppliers.onboarding.primaryPhone"), value: phone, isPrimary: !email }] : []),
          ],
          addresses: address ? [{ addressType: "PRIMARY", label: t("suppliers.onboarding.addressLine1"), line1: address, line2: String(form.get("addressLine2") || "") || null, city: String(form.get("city") || "") || null, stateProvince: String(form.get("stateProvince") || "") || null, postalCode: String(form.get("postalCode") || "") || null, countryCode: String(form.get("countryCode") || "") || null, isPrimary: true }] : [],
          notes: String(form.get("notes") || "") || null,
        },
      };
      const result = await enterpriseV2Mutation(`/api/enterprise/${organizationId}/suppliers/onboarding`, "POST", payload) as { supplier?: SupplierItem; party?: { id: string; displayName: string | null; legalName: string } };
      if (mode === "NEW" && partyType === "PERSON" && result.party && supplierIdentityChoice !== "MANUAL_ONLY" && supplierIdentityChoice !== "LINK_LATER") {
        try {
          if (!email) throw new Error(t("suppliers.invitationEmailRequired"));
          await enterpriseV2Mutation(`/api/enterprise/${organizationId}/identity-link-invitations`, "POST", { email, displayName: result.party.displayName || result.party.legalName, businessPartyId: result.party.id, relationType: "SUPPLIER", purpose: t("suppliers.invitationPurpose.individual") });
        } catch (error) { setWarning(error instanceof Error ? error.message : t("suppliers.invitationEmailRequired")); }
      }
      publishEnterpriseCrmUpdate(organizationId, result.party?.id || businessPartyId || undefined);
      setCreateOpen(false); resetCreate(); setRefreshKey((value) => value + 1); setFeedback(t("suppliers.onboarding.created"));
    } catch (error) { setCreateError(error instanceof Error ? error.message : t("suppliers.onboarding.loadFailed")); }
    finally { setBusy(false); }
  }

  async function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!contactTarget || busy) return; const form = new FormData(event.currentTarget); setFeedback(""); setActionError(""); setBusy(true);
    try {
      const result = await enterpriseV2Mutation(`/api/enterprise/${organizationId}/suppliers/${contactTarget.id}/contacts`, "POST", { ...Object.fromEntries(form.entries()), isPrimary: form.get("isPrimary") === "on" }) as { contact?: SupplierContact };
      const contact = result.contact; const email = String(form.get("email") || "").trim();
      if (contact && contactIdentityChoice !== "MANUAL_ONLY" && contactIdentityChoice !== "LINK_LATER") {
        if (!email) throw new Error(t("suppliers.invitationEmailRequired"));
        await enterpriseV2Mutation(`/api/enterprise/${organizationId}/identity-link-invitations`, "POST", { email, displayName: contact.name, supplierContactId: contact.id, relationType: "SUPPLIER_REPRESENTATIVE", purpose: t("suppliers.invitationPurpose.contact") });
      }
      setContactTarget(null); setRefreshKey((value) => value + 1); setContactIdentityChoice("MANUAL_ONLY"); setFeedback(t("suppliers.contactAdded"));
    } catch (error) { setActionError(readable(error)); }
    finally { setBusy(false); }
  }

  async function action(item: SupplierItem, actionName: string, reason = "") {
    if (acting.current) return;
    acting.current = true; setBusy(true); setActionError(""); setFeedback("");
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/suppliers/${item.id}/actions`, "POST", { action: actionName, revision: item.revision, reason }); setDecision(null); setDecisionReason(""); setRefreshKey((value) => value + 1); setFeedback(t("suppliers.updated")); }
    catch (error) { setActionError(readable(error)); }
    finally { acting.current = false; setBusy(false); }
  }
  /** Both change what the company can order: the person confirms, and says why when the server asks for it. */
  const decide = (item: SupplierItem, next: SupplierDecision["action"]) => { setActionError(""); setDecisionReason(""); setDecision({ item, action: next }); };

  const actionsFor = (item: SupplierItem): BusinessContextAction[] => [
    { id: "open", label: t("suppliers.action.open"), icon: Eye, onSelect: () => setDetail(item) },
    ...(canWrite ? [{ id: "contact", label: t("suppliers.action.addContact"), icon: UserPlus, onSelect: () => { setActionError(""); setContactTarget(item); } }] : []),
    ...(canManage ? [
      ...(item.status === "ACTIVE" ? [{ id: "suspend", label: t("suppliers.action.suspend"), icon: PauseCircle, onSelect: () => decide(item, "SUSPEND") }] : [{ id: "activate", label: t("suppliers.action.activate"), icon: CheckCircle2, onSelect: () => void action(item, "ACTIVATE") }]),
      { id: "archive", label: t("suppliers.action.archive"), icon: Archive, destructive: true, separatorBefore: true, onSelect: () => decide(item, "ARCHIVE") },
    ] : []),
  ];

  const availablePartyOptions = partyOptions.filter((party) => !party.supplierId);
  const partySelectItems = [{ id: "", label: t("suppliers.onboarding.choosePartyPlaceholder") }, ...availablePartyOptions.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}${party.primaryEmail ? ` · ${party.primaryEmail}` : ""}` }))];

  const supplierName = (item: { legalName: string; displayName: string | null }) => item.displayName || item.legalName;
  const selectStatus = (value: string) => { setStatusFilter(value); setPage(1); };
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, displayLocale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(statusFilter && !quickStatuses.includes(statusFilter) ? [{ key: "status", label: statusLabel(locale, statusFilter), onRemove: () => selectStatus("") }] : []),
    ...(categoryFilter ? [{ key: "category", label: supplierCategoryLabel(locale, categoryFilter), onRemove: () => { setCategoryFilter(""); setPage(1); } }] : []),
    ...(country.trim() ? [{ key: "country", label: country.trim(), onRemove: () => { setCountry(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || statusFilter || categoryFilter || country.trim() || dateFrom || dateTo);
  /** An active supplier is the ordinary case: only what differs from it is written on the line. */
  const standing = (item: SupplierItem, inRecord = false) => <RegisterStanding inRecord={inRecord}>
    {inRecord || item.status !== "ACTIVE" ? <StatusBadge tone={statusTone(item.status)}>{statusLabel(locale, item.status)}</StatusBadge> : null}
    {item.identityLink ? <StatusBadge tone={identityTone(item.identityLink.status)}>{identityStatusLabel(locale, item.identityLink.status)}</StatusBadge> : null}
  </RegisterStanding>;
  const reachable = (item: SupplierItem) => item.contacts[0]?.name || item.email || item.phone || "";
  const purchaseCount = (count: number) => t(count === 0 ? "suppliers.purchasesNone" : count === 1 ? "suppliers.purchasesOne" : "suppliers.purchasesCount", { count });
  /** Opens the purchase in its own view: the record of the supplier leaves its place to it. */
  const openPurchase = (id: string) => { setDetail(null); replaceAddress((params) => { ["supplier", "recordId", "entityType", "tab"].forEach((name) => params.delete(name)); params.set("purchase", id); }); };
  const dialogError = actionError ? <ProfessionalError message={actionError} notify={false} /> : null;

  return <>
    <ModuleHeader compact title={t("purchases.moduleTitle")} primaryAction={canWrite ? <Button className="min-w-11" onClick={() => { resetCreate(); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("suppliers.new")}</span></Button> : undefined} />
    {tabs}
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t("suppliers.search")} placeholder={t("suppliers.search")} />}
      controls={<ErpDesign2RegisterTools locale={displayLocale} title={t("suppliers.section.title")} organizationName={organizationName}
        endpoint={`/api/enterprise/${organizationId}/suppliers`} filters={{ search, status: statusFilter, category: categoryFilter, country, dateFrom, dateTo }}
        reportFilters={[
          ...(search.trim() ? [{ label: professionalErpT(displayLocale, "common.reportSearch"), value: search.trim() }] : []),
          ...(statusFilter ? [{ label: t("suppliers.form.status"), value: statusLabel(locale, statusFilter) }] : []),
          ...(categoryFilter ? [{ label: t("suppliers.form.category"), value: supplierCategoryLabel(locale, categoryFilter) }] : []),
          ...(country.trim() ? [{ label: t("suppliers.country"), value: country.trim() }] : []),
          ...(periodLabel ? [{ label: professionalErpT(displayLocale, "common.reportPeriod"), value: periodLabel }] : []),
        ]}
        status={statusFilter} statuses={[{ id: "", label: t("suppliers.allStatuses") }, ...supplierStatuses.map((id) => ({ id, label: statusLabel(locale, id) }))]}
        onStatusChange={selectStatus} dateFrom={dateFrom} dateTo={dateTo}
        onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        columns={[
          { key: "supplier", labelFr: "Fournisseur", labelEn: "Supplier", get: (row) => String(row.displayName || row.legalName || "") },
          { key: "category", labelFr: "Catégorie", labelEn: "Category", get: (row) => supplierCategoryLabel(locale, String(row.category || "")) },
          { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => statusLabel(locale, String(row.status || "")) },
          { key: "country", labelFr: "Pays", labelEn: "Country", get: (row) => String(row.country || "") },
          { key: "email", labelFr: "Courriel", labelEn: "Email", get: (row) => String(row.email || "") },
          { key: "phone", labelFr: "Téléphone", labelEn: "Phone", get: (row) => String(row.phone || "") },
          { key: "purchases", labelFr: "Achats", labelEn: "Purchases", get: (row) => Number((row._count as { purchases?: number } | null)?.purchases || 0) },
        ]}
        folded={{
          applied, resultCount: collection.pagination.total,
          onReset: () => { setStatusFilter(""); setCategoryFilter(""); setCountry(""); setDateFrom(""); setDateTo(""); setPage(1); },
          quick: quickStatuses.map((status) => { const count = knownTotal(collection, collection.meta.statusTotals?.[status] ?? 0); return <FilterChip key={status} active={statusFilter === status} onSelect={() => selectStatus(statusFilter === status ? "" : status)}>{t(`suppliers.view.${status}` as EnterpriseCoreKey)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          filters: <>
            <Field label={t("suppliers.form.category")}><NativeSelect value={categoryFilter} onChange={(value) => { setCategoryFilter(value); setPage(1); }} items={[{ id: "", label: t("suppliers.allCategories") }, ...ENTERPRISE_SUPPLIER_CATEGORIES.map((code) => ({ id: code, label: supplierCategoryLabel(locale, code) }))]} /></Field>
            <Field label={t("suppliers.country")}><Input value={country} onChange={(event) => { setCountry(event.target.value); setPage(1); }} /></Field>
          </>,
        }} />}
    />
    {actionError && !detail && !decision && !contactTarget ? <ProfessionalError message={actionError} notify={false} /> : null}
    <ErpDesign2RegisterSection id="suppliers-register" hideHeading title={t("suppliers.section.title")}>
      {collection.error ? <ProfessionalError message={readable(new Error(collection.error))} /> : collection.loading ? <ProfessionalLoading /> : !collection.items.length ? <EmptyState compact title={t(filtered ? "suppliers.noMatch" : "suppliers.noSuppliers")} description={filtered ? professionalErpT(displayLocale, "common.noMatchHelp") : t("suppliers.noSuppliersHelp")} />
        : <BusinessList ariaLabel={t("suppliers.aria")}>{collection.items.map((item) => <BusinessListItem key={item.id} title={supplierName(item)} status={item.status !== "ACTIVE" || item.identityLink ? standing(item) : undefined}
          meta={[supplierCategoryLabel(locale, item.category), purchaseCount(item._count.purchases)].join(" · ")} description={[reachable(item), item.city].filter(Boolean).join(" · ")}
          onOpen={() => { setActionError(""); setDetail(item); }} openLabel={t("suppliers.openNamed", { name: item.legalName })} actions={<ContextActions label={t("suppliers.actions")} actions={actionsFor(item)} />} />)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={setPage} />
    {legacyRecords.length ? <ModuleSection title={t("suppliers.historical.title")} description={t("suppliers.historical.description")}><BusinessList ariaLabel={t("suppliers.historical.aria")}>{legacyRecords.map((item) => <BusinessListItem key={item.id} title={item.title} status={<StatusBadge>{t("suppliers.historyBadge")}</StatusBadge>} description={item.description || statusLabel(locale, item.status)} />)}</BusinessList></ModuleSection> : null}

    <Dialog open={createOpen} onClose={() => { if (!busy) { setCreateOpen(false); resetCreate(); } }} title={t("suppliers.onboarding.title")} description={t("suppliers.onboarding.description")} className="h-[94dvh] max-w-5xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => { setCreateOpen(false); resetCreate(); }}>{t("suppliers.form.cancel")}</Button><Button type="submit" form="supplier-onboarding-form" disabled={busy || (mode === "EXISTING" && !businessPartyId)}>{busy ? t("suppliers.onboarding.creating") : t("suppliers.onboarding.create")}</Button></>}>
      <form id="supplier-onboarding-form" onSubmit={createSupplier} className="grid gap-6 p-4 sm:p-5">
        {createError ? <ProfessionalError message={createError} /> : null}
        <ProfessionalFormSection title={t("suppliers.onboarding.mode")} description={mode === "EXISTING" ? t("suppliers.onboarding.existingHelp") : t("suppliers.onboarding.newHelp")}>
          <div className="grid gap-2 md:col-span-2 sm:grid-cols-2">
            <Button type="button" variant={mode === "EXISTING" ? "default" : "outline"} aria-pressed={mode === "EXISTING"} onClick={() => { setMode("EXISTING"); setCreateError(""); }}>{t("suppliers.onboarding.mode.existing")}</Button>
            <Button type="button" variant={mode === "NEW" ? "default" : "outline"} aria-pressed={mode === "NEW"} onClick={() => { setMode("NEW"); setBusinessPartyId(""); setCreateError(""); }}>{t("suppliers.onboarding.mode.new")}</Button>
          </div>
          {mode === "EXISTING" ? <><Field label={t("suppliers.onboarding.searchParty")}><Input value={partySearch} onChange={(event) => setPartySearch(event.target.value)} /></Field><Field label={t("suppliers.onboarding.chooseParty")} required><NativeSelect value={businessPartyId} onChange={setBusinessPartyId} items={partySelectItems} disabled={partyLoading} /></Field>{partyLoadError ? <div className="md:col-span-2"><ProfessionalError message={partyLoadError} /></div> : null}{!partyLoading && !partyLoadError && !availablePartyOptions.length ? <div className="md:col-span-2"><EmptyState compact title={t("suppliers.onboarding.noParty")} description={t("suppliers.onboarding.newHelp")} /></div> : null}</> : null}
        </ProfessionalFormSection>

        {mode === "NEW" ? <><BusinessPartyIdentityFields partyType={partyType} onPartyTypeChange={setPartyType} labels={identityLabels} />{partyType === "PERSON" ? <ProfessionalFormSection title={t("suppliers.detail.representatives")} description={t("suppliers.onboarding.identityChoiceHelp")}><div className="md:col-span-2"><EnterpriseIdentityLinkChoice value={supplierIdentityChoice} onChange={setSupplierIdentityChoice} helper={t("suppliers.form.individualHelper")} /></div></ProfessionalFormSection> : null}<ProfessionalFormSection title={t("suppliers.onboarding.notes")}><Field label={t("suppliers.onboarding.notes")}><textarea name="notes" rows={4} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2" /></Field></ProfessionalFormSection></> : null}

        <ProfessionalFormSection title={t("suppliers.onboarding.procurementTitle")} description={t("suppliers.onboarding.procurementDescription")}>
          <Field label={t("suppliers.onboarding.category")}><NativeSelect value={category} onChange={setCategory} items={[{ id: "", label: t("suppliers.category.select") }, ...ENTERPRISE_SUPPLIER_CATEGORIES.map((code) => ({ id: code, label: t(`suppliers.category.${code}` as EnterpriseCoreKey) }))]} /></Field>
          <Field label={t("suppliers.onboarding.status")}><NativeSelect value={supplierStatus} onChange={setSupplierStatus} items={supplierStatuses.map((id) => ({ id, label: statusLabel(locale, id) }))} /></Field>
          <Field label={t("suppliers.onboarding.website")}><Input value={website} onChange={(event) => setWebsite(event.target.value)} type="url" /></Field>
        </ProfessionalFormSection>
      </form>
    </Dialog>

    <Dialog open={Boolean(contactTarget)} onClose={() => { if (!busy) setContactTarget(null); }} title={t("suppliers.contact.title")} description={contactTarget ? supplierName(contactTarget) : undefined} className="max-w-2xl"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => setContactTarget(null)}>{t("suppliers.form.cancel")}</Button><Button type="submit" form="supplier-contact-form" disabled={busy}>{busy ? professionalErpT(displayLocale, "common.saving") : t("suppliers.contact.add")}</Button></>}>
      <form id="supplier-contact-form" onSubmit={addContact} className="grid gap-5">
        {dialogError}
        <div className="grid gap-4 md:grid-cols-2"><Field label={t("suppliers.contact.name")}><Input name="name" required /></Field><Field label={t("suppliers.contact.role")}><Input name="title" /></Field><Field label={t("suppliers.form.email")}><Input name="email" type="email" /></Field><Field label={t("suppliers.contact.phone")}><Input name="phone" /></Field><label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="isPrimary" className="size-5 shrink-0 accent-dtsc-accent" />{t("suppliers.contact.primary")}</label></div>
        <EnterpriseIdentityLinkChoice value={contactIdentityChoice} onChange={setContactIdentityChoice} helper={t("suppliers.contact.helper")} />
      </form>
    </Dialog>

    <Dialog open={Boolean(decision)} onClose={() => { if (!busy) setDecision(null); }} title={decision ? t(decision.action === "SUSPEND" ? "suppliers.suspend.title" : "suppliers.archive.title", { name: supplierName(decision.item) }) : ""} description={decision ? t(decision.action === "SUSPEND" ? "suppliers.suspend.help" : "suppliers.archive.help") : undefined}
      footer={decision ? <><Button type="button" variant="outline" disabled={busy} onClick={() => setDecision(null)}>{t("suppliers.form.cancel")}</Button><Button type="button" variant={decision.action === "ARCHIVE" ? "destructive" : "default"} disabled={busy || (decision.action === "SUSPEND" && !decisionReason.trim())} onClick={() => void action(decision.item, decision.action, decision.action === "SUSPEND" ? decisionReason.trim() : "")}>{busy ? professionalErpT(displayLocale, "common.saving") : t(decision.action === "SUSPEND" ? "suppliers.action.suspend" : "suppliers.action.archive")}</Button></> : undefined}>{decision ? <div className="grid gap-4">
        {dialogError}
        {decision.action === "SUSPEND" ? <Field label={t("suppliers.suspensionReason")} required><textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} maxLength={1000} required className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink md:text-sm" /></Field> : null}
      </div> : null}</Dialog>

    <Dialog open={Boolean(detail)} onClose={closeDetail} title={detail ? supplierName(detail) : t("suppliers.detail.fallbackTitle")} description={detail ? [supplierTypeLabel(locale, detail.supplierType), supplierCategoryLabel(locale, detail.category)].join(" · ") : undefined} className="max-w-3xl"
      footer={detail && actionsFor(detail).length > 1 ? <RecordFooter label={t("suppliers.actions")} actions={actionsFor(detail).filter((entry) => entry.id !== "open")} next={detail.status !== "ACTIVE" && canManage ? "activate" : "contact"} busy={busy} onClose={closeDetail} /> : undefined}>{detail ? <div role="group" aria-label={t("suppliers.detail.fallbackTitle")} tabIndex={0} className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      {dialogError}
      {standing(detail, true)}
      <RecordFacts facts={[
        ...(detail.displayName && detail.displayName !== detail.legalName ? [{ label: t("suppliers.form.legalName.organization"), value: detail.legalName }] : []),
        { label: t("suppliers.detail.primaryPhone"), value: detail.phone || t("common.notSpecified") },
        { label: t("suppliers.detail.primaryEmail"), value: detail.email || t("common.notSpecified") },
        { label: t("suppliers.detail.address"), value: [detail.addressLine, detail.city, detail.country].filter(Boolean).join(", ") || t("common.notSpecified") },
        ...(detail.website ? [{ label: t("suppliers.detail.website"), value: detail.website }] : []),
        ...(detail.taxIdentifier ? [{ label: t("suppliers.detail.taxIdentifier"), value: detail.taxIdentifier }] : []),
        ...(detail.registrationId ? [{ label: t("suppliers.detail.registrationId"), value: detail.registrationId }] : []),
      ]} />
      {detail.notes ? <section className="grid min-w-0 gap-1"><h3 className="text-heading text-dtsc-ink">{t("suppliers.detail.notes")}</h3><p className="whitespace-pre-wrap break-words text-body text-dtsc-ink">{detail.notes}</p></section> : null}
      <section className="grid min-w-0 gap-3"><h3 className="text-heading text-dtsc-ink">{t("suppliers.detail.representatives")}</h3>{detail.contacts.length ? <BusinessList ariaLabel={t("suppliers.detail.contactsAria")}>{detail.contacts.map((contact) => <BusinessListItem key={contact.id} title={contact.name} status={contact.identityLink ? <StatusBadge tone={identityTone(contact.identityLink.status)}>{identityStatusLabel(locale, contact.identityLink.status)}</StatusBadge> : undefined} meta={contact.title || t("suppliers.detail.contactFallback")} description={[contact.email, contact.phone].filter(Boolean).join(" · ")} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("suppliers.detail.noContactsDescription")}</p>}</section>
      <section className="grid min-w-0 gap-3" aria-busy={purchases === null}><h3 className="text-heading text-dtsc-ink">{t("suppliers.detail.recentPurchases")}</h3>
        {purchases === "error" ? <p role="status" className="text-meta text-dtsc-danger">{t("suppliers.detail.purchasesUnavailable")}</p> : purchases === null || purchases.id !== detail.id ? <ProfessionalLoading rows={1} /> : purchases.items.length ? <BusinessList ariaLabel={t("suppliers.detail.recentPurchases")}>{purchases.items.map((purchase) => <BusinessListItem key={purchase.id} title={purchase.title} status={<RegisterStanding amount={formatEnterpriseAmount(purchase.totalAmount, purchase.currency, locale)}><StatusBadge tone={statusTone(purchase.status)}>{statusLabel(locale, purchase.status)}</StatusBadge></RegisterStanding>} meta={`${professionalErpDate(purchase.createdAt, displayLocale)} · ${purchase.reference}`} onOpen={() => openPurchase(purchase.id)} openLabel={t("purchases.openNamed", { reference: purchase.reference })} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("suppliers.purchasesNone")}</p>}</section>
    </div> : null}</Dialog>
  </>;
}

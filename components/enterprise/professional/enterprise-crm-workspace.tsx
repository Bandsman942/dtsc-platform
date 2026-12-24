"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Archive, ArrowRight, CheckCircle2, NotebookPen, Plus, RefreshCcw, XCircle } from "lucide-react";
import { EnterpriseIdentityLinkChoice, type EnterpriseIdentityLinkChoiceValue } from "@/components/enterprise/identity-links/identity-link-choice";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { commercialHotfixCopy } from "@/components/enterprise/professional/commercial-hotfix-copy";
import { BusinessPartyOpportunityManager } from "@/components/enterprise/professional/business-party-opportunity-manager";
import { CommercialDesign2Connections } from "@/components/enterprise/professional/commercial-design2-controls";
import { CrmPipelineBoard, hasNextAction, NextActionLine, stageSummary, type StageTotal } from "@/components/enterprise/professional/crm-pipeline-board";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { LEAD_STATUSES, OPEN_OPPORTUNITY_STATUSES } from "@/lib/enterprise/crm-sales/constants";
import { nextActionIsLate } from "@/lib/enterprise/crm-sales/deadlines";
import { publishEnterpriseCrmUpdate, subscribeEnterpriseCrmUpdates } from "@/lib/enterprise/crm-sales/client-sync";
import { professionalMutation, ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, replaceAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { BusinessPartyIdentityFields, type BusinessPartyIdentityLabels } from "@/components/enterprise/shared/business-party-identity-fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Party = { id: string; code: string; partyType: "PERSON" | "ORGANIZATION"; legalName: string; displayName: string | null; primaryEmail: string | null; primaryPhone: string | null };
type Member = { id: string; label: string; role: string; positionTitle: string | null };
type Department = { id: string; labelFr: string; labelEn: string };
type Lookups = { members: Member[]; departments: Department[]; parties: Party[]; currencies: string[] };
type Lead = { id: string; reference: string; partyType: "PERSON" | "ORGANIZATION"; legalName: string; displayName: string | null; email: string | null; phone: string | null; source: string | null; status: string; expectedValue: string | number | null; currency: string | null; nextAction: string | null; nextActionAt: string | null; businessPartyId: string | null; businessParty: { id: string; code: string; legalName: string; displayName: string | null } | null; revision: number };
type Opportunity = { id: string; reference: string; businessPartyId: string; businessParty: { id: string; code: string; legalName: string; displayName: string | null } | null; name: string; status: string; estimatedValue: string | number | null; currency: string | null; probabilityPercent: number; expectedCloseDate: string | null; source: string | null; nextAction: string | null; nextActionAt: string | null; revision: number; quotes: Array<{ id: string; reference: string; status: string; totalAmount: string | number; currency: string }> };
type ConversionPreview = { lead: Lead; candidates: Party[] };
type ConversionResult = { partyId?: string; opportunityId?: string | null; idempotent?: boolean; reusedParty?: boolean };

const STAGES = ["OPEN", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST", "CLOSED"] as const;
const SOURCES = ["REFERRAL", "WEBSITE", "SOCIAL", "EVENT", "OUTBOUND", "OTHER"] as const;
const NEXT_STAGE: Record<string, string[]> = { OPEN: ["QUALIFIED", "LOST"], QUALIFIED: ["PROPOSAL", "LOST"], PROPOSAL: ["NEGOTIATION", "WON", "LOST"], NEGOTIATION: ["WON", "LOST"], WON: ["CLOSED"], LOST: ["CLOSED"] };
const NEXT_LEAD: Record<string, string[]> = { NEW: ["CONTACTED", "QUALIFIED", "LOST", "ARCHIVED"], CONTACTED: ["QUALIFIED", "LOST", "ARCHIVED"], QUALIFIED: ["LOST", "ARCHIVED"] };
const CRM_VIEWS = ["PIPELINE", "OPPORTUNITIES", "LEADS"] as const;
type CrmView = (typeof CRM_VIEWS)[number];
/** A button says what it does to the record, not only the name of a stage. */
const STAGE_ACTIONS: Record<string, Parameters<typeof professionalErpT>[1]> = { QUALIFIED: "crm.stageToQualified", PROPOSAL: "crm.stageToProposal", NEGOTIATION: "crm.stageToNegotiation", WON: "crm.stageToWon", LOST: "crm.stageToLost", CLOSED: "crm.stageToClosed" };
const LEAD_ACTIONS: Record<string, Parameters<typeof professionalErpT>[1]> = { CONTACTED: "crm.leadToContacted", QUALIFIED: "crm.leadToQualified", LOST: "crm.leadToLost", ARCHIVED: "crm.leadToArchived" };

function statusTone(value: string) {
  if (["WON", "CONVERTED", "QUALIFIED"].includes(value)) return "success" as const;
  if (["LOST", "ARCHIVED"].includes(value)) return "danger" as const;
  if (["PROPOSAL", "NEGOTIATION", "CONTACTED"].includes(value)) return "warning" as const;
  return "neutral" as const;
}

export function EnterpriseCrmWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const hotfix = commercialHotfixCopy(locale);
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const stageLabel = (value: string) => professionalErpEnumLabel(locale, "opportunityStage", value);
  const leadLabel = (value: string) => professionalErpEnumLabel(locale, "leadStatus", value);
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
  // The address holds the view: a link leads to it, and a reload keeps it.
  const searchParams = useSearchParams();
  const requestedView = searchParams.get("view") as CrmView | null;
  const view: CrmView = requestedView && CRM_VIEWS.includes(requestedView) ? requestedView : "PIPELINE";
  const [search, setSearch] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<Lookups>({ members: [], departments: [], parties: [], currencies: [] });
  const [commercialParties, setCommercialParties] = useState<Party[]>([]);
  const [createKind, setCreateKind] = useState<"LEAD" | "OPPORTUNITY" | null>(null);
  const [leadMode, setLeadMode] = useState<"NEW" | "EXISTING">("NEW");
  const [leadPartyType, setLeadPartyType] = useState<"PERSON" | "ORGANIZATION">("PERSON");
  const [leadPartyId, setLeadPartyId] = useState("");
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const [detailOpportunity, setDetailOpportunity] = useState<Opportunity | null>(null);
  const [lostLead, setLostLead] = useState<Lead | null>(null);
  const [lostOpportunity, setLostOpportunity] = useState<Opportunity | null>(null);
  const [managed, setManaged] = useState<Opportunity | null>(null);
  const [conversion, setConversion] = useState<ConversionPreview | null>(null);
  const [conversionPartyId, setConversionPartyId] = useState("");
  const [conversionPartyDecision, setConversionPartyDecision] = useState<"EXISTING" | "NEW">("NEW");
  const [identityChoice, setIdentityChoice] = useState<EnterpriseIdentityLinkChoiceValue>("MANUAL_ONLY");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  useToastMessage(message, "error");
  useToastMessage(success, "success");
  useToastMessage(warning, "warning");

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/professional-lookups?module=CRM_PIPELINE`, { cache: "no-store" }).then(async (response) => {
      const body = await response.json().catch(() => null) as (Lookups & { message?: string; error?: string }) | null;
      if (!response.ok || !body) throw new Error(body?.message || body?.error || t("common.selectorsUnavailable"));
      if (active) setLookups({ members: body.members || [], departments: body.departments || [], parties: [], currencies: body.currencies || [] });
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : t("common.selectorsUnavailable")); });
    return () => { active = false; };
  }, [organizationId, refreshKey, locale]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/leads/party-options`, { cache: "no-store" }).then(async (response) => {
      const body = await response.json().catch(() => null) as { items?: Party[]; message?: string; error?: string } | null;
      if (!response.ok || !body?.items) throw new Error(body?.message || body?.error || t("common.selectorsUnavailable"));
      if (active) setCommercialParties(body.items);
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : t("common.selectorsUnavailable")); });
    return () => { active = false; };
  }, [organizationId, refreshKey, locale]);

  // One search and one period for the three views: a total is that of the list it opens. Page, stage and status belong to the open view.
  const paramsFor = (target: "LEADS" | "OPPORTUNITIES") => {
    const open = target === "LEADS" ? view === "LEADS" : view !== "LEADS";
    const value = new URLSearchParams({ page: String(open ? page : 1), pageSize: "50" });
    if (search.trim()) value.set("search", search.trim());
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    if (open && view === "PIPELINE") value.set("scope", "OPEN");
    else if (open && recordStatus) value.set("status", recordStatus);
    return value;
  };
  const leads = useProfessionalCollection<Lead, { statusTotals?: Record<string, number> }>({ endpoint: `/api/enterprise/${organizationId}/leads`, params: paramsFor("LEADS"), refreshKey });
  const opportunities = useProfessionalCollection<Opportunity, { stageTotals?: StageTotal[] }>({ endpoint: `/api/enterprise/${organizationId}/opportunities`, params: paramsFor("OPPORTUNITIES"), refreshKey });
  const forgetLead = useAddressedRecord<Lead>({ param: "lead", entityType: "EnterpriseLead", endpoint: `/api/enterprise/${organizationId}/leads`, onFound: setDetailLead, onMissing: () => setMessage(t("common.recordUnavailable")) });
  const forgetOpportunity = useAddressedRecord<Opportunity>({ param: "opportunity", entityType: "EnterpriseOpportunity", endpoint: `/api/enterprise/${organizationId}/opportunities`, onFound: setDetailOpportunity, onMissing: () => setMessage(t("common.recordUnavailable")) });
  useEffect(() => subscribeEnterpriseCrmUpdates(organizationId, () => setRefreshKey((value) => value + 1)), [organizationId]);
  const canWrite = leads.canWrite || opportunities.canWrite;
  const stageTotals = opportunities.extra.stageTotals || [];
  const currencies = lookups.currencies.length ? lookups.currencies.map((code) => ({ id: code, label: code })) : currencyChoices(locale);
  const sources = SOURCES.map((code) => ({ id: code, label: professionalErpEnumLabel(locale, "source", code) }));

  const resetFeedback = () => { setMessage(""); setSuccess(""); setWarning(""); };

  async function createLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); resetFeedback();
    const form = new FormData(event.currentTarget);
    const party = leadMode === "EXISTING" ? commercialParties.find((item) => item.id === leadPartyId) : null;
    if (leadMode === "EXISTING" && !party) { setMessage(t("crm.selectExistingRequired")); return; }
    const email = String(form.get("primaryEmail") || "").trim();
    const phone = String(form.get("primaryPhone") || "").trim();
    const address = String(form.get("addressLine1") || "").trim();
    const lead = {
      companyName: String(form.get("companyName") || "") || null,
      source: String(form.get("source") || "") || null,
      ownerUserId: String(form.get("ownerUserId") || "") || null,
      departmentId: String(form.get("departmentId") || "") || null,
      expectedValue: String(form.get("expectedValue") || "") || null,
      currency: String(form.get("currency") || "") || null,
      nextAction: String(form.get("nextAction") || "") || null,
      nextActionAt: String(form.get("nextActionAt") || "") || null,
      notes: String(form.get("notes") || "") || null,
    };
    const payload = leadMode === "EXISTING" ? {
      mode: "EXISTING",
      businessPartyId: party!.id,
      lead,
    } : {
      mode: "NEW",
      party: {
        partyType: leadPartyType,
        legalName: String(form.get("legalName") || ""),
        displayName: String(form.get("displayName") || "") || null,
        taxIdentifier: String(form.get("taxIdentifier") || "") || null,
        registrationId: String(form.get("registrationId") || "") || null,
        primaryEmail: email || null,
        primaryPhone: phone || null,
        contacts: [
          ...(email ? [{ contactType: "EMAIL", label: t("customers.primaryEmailPayloadLabel"), value: email, isPrimary: true }] : []),
          ...(phone ? [{ contactType: "PHONE", label: t("customers.primaryPhonePayloadLabel"), value: phone, isPrimary: !email }] : []),
        ],
        addresses: address ? [{ addressType: "PRIMARY", label: t("customers.primaryAddressPayloadLabel"), line1: address, line2: String(form.get("addressLine2") || "") || null, city: String(form.get("city") || "") || null, stateProvince: String(form.get("stateProvince") || "") || null, postalCode: String(form.get("postalCode") || "") || null, countryCode: String(form.get("countryCode") || "") || null, isPrimary: true }] : [],
        notes: null,
      },
      lead,
    };
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/leads/onboarding`, payload);
      setCreateKind(null); setLeadMode("NEW"); setLeadPartyType("PERSON"); setLeadPartyId(""); setRefreshKey((value) => value + 1); setSuccess(hotfix.savedLead);
      publishEnterpriseCrmUpdate(organizationId, party?.id);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.createFailed")); } finally { setBusy(false); }
  }

  async function createOpportunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); resetFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/opportunities`, {
        businessPartyId: String(form.get("businessPartyId") || ""), name: String(form.get("name") || ""), description: String(form.get("description") || "") || null,
        ownerUserId: String(form.get("ownerUserId") || "") || null, departmentId: String(form.get("departmentId") || "") || null,
        estimatedValue: String(form.get("estimatedValue") || "") || null, currency: String(form.get("currency") || "") || null,
        probabilityPercent: String(form.get("probabilityPercent") || "0"), expectedCloseDate: String(form.get("expectedCloseDate") || "") || null,
        source: String(form.get("source") || "") || null, nextAction: String(form.get("nextAction") || "") || null, nextActionAt: String(form.get("nextActionAt") || "") || null, notes: String(form.get("notes") || "") || null,
      });
      setCreateKind(null); setRefreshKey((value) => value + 1); setSuccess(hotfix.savedOpportunity);
      publishEnterpriseCrmUpdate(organizationId, String(form.get("businessPartyId") || ""));
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.createFailed")); } finally { setBusy(false); }
  }

  async function transitionLead(item: Lead, targetStatus: string, lostReason?: string) {
    resetFeedback(); setBusy(true);
    try { await professionalMutation(`/api/enterprise/${organizationId}/leads/${item.id}/transition`, { targetStatus, lostReason: lostReason || null, revision: item.revision }); setLostLead(null); closeLead(); setRefreshKey((value) => value + 1); setSuccess(`${leadLabel(targetStatus)} · ${item.displayName || item.legalName}`); publishEnterpriseCrmUpdate(organizationId, item.businessPartyId || undefined); }
    catch (error) { setMessage(error instanceof Error ? error.message : t("common.transitionFailed")); } finally { setBusy(false); }
  }

  async function transitionOpportunity(item: Opportunity, targetStatus: string, lostReason?: string) {
    resetFeedback(); setBusy(true);
    try { await professionalMutation(`/api/enterprise/${organizationId}/opportunities/${item.id}/transition`, { targetStatus, lostReason: lostReason || null, revision: item.revision }); setLostOpportunity(null); closeOpportunity(); setRefreshKey((value) => value + 1); setSuccess(`${stageLabel(targetStatus)} · ${item.name}`); publishEnterpriseCrmUpdate(organizationId, item.businessPartyId); }
    catch (error) { setMessage(error instanceof Error ? error.message : t("common.transitionFailed")); } finally { setBusy(false); }
  }

  async function openConversion(item: Lead) {
    resetFeedback();
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/leads/${item.id}/convert`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as (ConversionPreview & { message?: string; error?: string }) | null;
      if (!response.ok || !body) throw new Error(body?.message || body?.error || t("common.previewFailed"));
      const existingPartyId = item.businessPartyId || body.candidates[0]?.id || "";
      setConversion(body);
      setConversionPartyId(existingPartyId);
      setConversionPartyDecision(existingPartyId ? "EXISTING" : "NEW");
      setIdentityChoice("MANUAL_ONLY");
      closeLead();
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.previewFailed")); }
  }

  async function convertLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!conversion) return; resetFeedback(); const form = new FormData(event.currentTarget); const createNewParty = conversionPartyDecision === "NEW";
    if (!createNewParty && !conversionPartyId) { setMessage(t("crm.conversionDecisionRequired")); return; }
    const shouldInviteIdentity = createNewParty && conversion.lead.partyType === "PERSON" && identityChoice !== "MANUAL_ONLY" && identityChoice !== "LINK_LATER";
    if (shouldInviteIdentity && !conversion.lead.email) { setMessage(t("customers.invitationEmailRequired")); return; }
    setBusy(true);
    try {
      const result = await professionalMutation(`/api/enterprise/${organizationId}/leads/${conversion.lead.id}/convert`, { businessPartyId: createNewParty ? null : conversionPartyId, createNewParty, createOpportunity: form.get("createOpportunity") === "on", opportunityName: String(form.get("opportunityName") || "") || null, estimatedValue: String(form.get("estimatedValue") || "") || null, currency: String(form.get("currency") || "") || null, expectedCloseDate: String(form.get("expectedCloseDate") || "") || null, revision: conversion.lead.revision }) as ConversionResult;
      if (shouldInviteIdentity && result.partyId) {
        try {
          await professionalMutation(`/api/enterprise/${organizationId}/identity-link-invitations`, { email: conversion.lead.email, displayName: conversion.lead.displayName || conversion.lead.legalName, businessPartyId: result.partyId, relationType: "CUSTOMER", purpose: t("customers.invitationPurpose", { organization: organizationName }) });
        } catch { setWarning(hotfix.savedPartyInvitationPending); }
      }
      setConversion(null); setConversionPartyId(""); setConversionPartyDecision("NEW"); setIdentityChoice("MANUAL_ONLY"); setRefreshKey((value) => value + 1); setSuccess(`${t("common.convert")} · ${conversion.lead.displayName || conversion.lead.legalName}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.conversionFailed")); } finally { setBusy(false); }
  }

  const views = [
    { id: "PIPELINE" as CrmView, label: t("crm.viewPipeline") },
    { id: "OPPORTUNITIES" as CrmView, label: t("crm.viewOpportunities"), count: knownTotal(opportunities, stageTotals.reduce((sum, group) => sum + group.count, 0)) },
    { id: "LEADS" as CrmView, label: t("crm.viewLeads"), count: knownTotal(leads, Object.values(leads.extra.statusTotals || {}).reduce((sum, count) => sum + count, 0)) },
  ];
  const activeCollection = view === "LEADS" ? leads : opportunities;
  const statusChoices: readonly string[] = view === "LEADS" ? LEAD_STATUSES : STAGES;
  const activeLabel = view === "LEADS" ? leadLabel : stageLabel;
  const statusTotal = (status: string) => knownTotal(activeCollection, view === "LEADS" ? leads.extra.statusTotals?.[status] ?? 0 : stageSummary(stageTotals, status, locale).count);

  function openView(next: CrmView, status = "") {
    setRecordStatus(status);
    setPage(1);
    if (next !== view) replaceAddress((params) => { if (next === "PIPELINE") params.delete("view"); else params.set("view", next); });
  }
  function openCreate(kind: "LEAD" | "OPPORTUNITY") {
    resetFeedback();
    if (kind === "LEAD") { setLeadMode("NEW"); setLeadPartyType("PERSON"); setLeadPartyId(""); }
    setCreateKind(kind);
  }
  function closeLead() { setDetailLead(null); forgetLead(); }
  function closeOpportunity() { setDetailOpportunity(null); forgetOpportunity(); }

  /** The first action is the next step; the server checks every one of them again. */
  function opportunityActions(item: Opportunity): BusinessContextAction[] {
    return [
      ...(!canWrite ? [] : (NEXT_STAGE[item.status] || []).map((next) => ({ id: next, label: t(STAGE_ACTIONS[next]), icon: next === "LOST" ? XCircle : next === "WON" ? CheckCircle2 : ArrowRight, destructive: next === "LOST", onSelect: () => next === "LOST" ? setLostOpportunity(item) : void transitionOpportunity(item, next) }))),
      { id: "manage", label: canWrite ? t("crm.manageOpportunity") : t("crm.readOpportunity"), icon: NotebookPen, separatorBefore: canWrite, onSelect: () => setManaged(item) },
    ];
  }
  function leadActions(item: Lead): BusinessContextAction[] {
    if (!canWrite) return [];
    return [
      ...(item.status === "QUALIFIED" ? [{ id: "convert", label: t("crm.convertLead"), icon: RefreshCcw, onSelect: () => void openConversion(item) }] : []),
      ...(NEXT_LEAD[item.status] || []).map((next) => ({ id: next, label: t(LEAD_ACTIONS[next]), icon: next === "LOST" ? XCircle : next === "ARCHIVED" ? Archive : ArrowRight, destructive: next === "LOST", separatorBefore: next === "LOST", onSelect: () => next === "LOST" ? setLostLead(item) : void transitionLead(item, next) })),
    ];
  }
  const partyName = (item: Opportunity) => item.businessParty?.displayName || item.businessParty?.legalName || t("common.thirdPartyToReview");
  const leadName = (item: Lead) => item.businessParty?.displayName || item.businessParty?.legalName || item.displayName || item.legalName;

  const activeExportEndpoint = `/api/enterprise/${organizationId}/${view === "LEADS" ? "leads" : "opportunities"}`;
  const exportFilters = { search, status: recordStatus, dateFrom, dateTo };
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: row => String(row.reference || "") },
    { key: "customer", labelFr: "Tiers / prospect", labelEn: "Customer / lead", get: row => {
      const party = row.businessParty as { displayName?: string | null; legalName?: string } | null;
      return party?.displayName || party?.legalName || String(row.displayName || row.legalName || "");
    } },
    { key: "subject", labelFr: "Objet / nom", labelEn: "Subject / name", get: row => String(row.name || row.companyName || row.legalName || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: row => professionalErpEnumLabel(locale, view === "LEADS" ? "leadStatus" : "opportunityStage", String(row.status || "")) },
    { key: "amount", labelFr: "Valeur indicative", labelEn: "Estimated value", get: row => Number(row.estimatedValue ?? row.expectedValue ?? 0) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: row => String(row.currency || "") },
    { key: "probability", labelFr: "Probabilité (%)", labelEn: "Probability (%)", get: row => Number(row.probabilityPercent || 0) },
    { key: "next", labelFr: "Prochaine action", labelEn: "Next action", get: row => String(row.nextAction || "") },
    { key: "created", labelFr: "Création", labelEn: "Created", get: row => String(row.createdAt || "").slice(0, 10) },
  ];
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const quickStatuses: readonly string[] = view === "LEADS" ? ["NEW", "CONTACTED", "QUALIFIED"] : view === "OPPORTUNITIES" ? OPEN_OPPORTUNITY_STATUSES : [];
  const applied = [
    ...(recordStatus && !quickStatuses.includes(recordStatus) ? [{ key: "status", label: activeLabel(recordStatus), onRemove: () => { setRecordStatus(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || recordStatus || dateFrom || dateTo);
  const sectionTitle = view === "LEADS" ? t("crm.viewLeads") : view === "PIPELINE" ? t("crm.pipelineTitle") : t("crm.opportunitiesAria");
  const createHere = view === "LEADS" ? "LEAD" : "OPPORTUNITY";
  const emptyTitle = filtered ? t("crm.noMatch") : view === "LEADS" ? t("crm.noLeadTitle") : t("crm.noOpportunityTitle");
  const emptyHelp = filtered ? t("common.noMatchHelp") : view === "LEADS" ? t("crm.noLeadDescription") : t("crm.noOpportunityDescription");

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("crm.title")} primaryAction={canWrite ? <Button className="min-w-11" aria-label={createHere === "LEAD" ? t("crm.newLead") : t("crm.newOpportunity")} onClick={() => openCreate(createHere)}><Plus aria-hidden="true" /><span className="max-[374px]:hidden sm:hidden">{createHere === "LEAD" ? t("crm.leadFallback") : t("crm.opportunityFallback")}</span><span className="max-sm:hidden">{createHere === "LEAD" ? t("crm.newLead") : t("crm.newOpportunity")}</span></Button> : undefined} />
    <ProfessionalTabs value={view} onChange={(next) => openView(next)} items={views} label={t("crm.viewsLabel")} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("crm.searchPlaceholder")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={t("crm.title")}
        subtitleFr="DTSC Platform · Gestion commerciale & traçabilité" subtitleEn="DTSC Platform · Business operations & traceability"
        endpoint={activeExportEndpoint} filters={exportFilters} columns={exportColumns}
        reportFilters={[
          ...(search.trim() ? [{ label: t("common.reportSearch"), value: search.trim() }] : []),
          ...(recordStatus ? [{ label: t("crm.stage"), value: activeLabel(recordStatus) }] : []),
          ...(periodLabel ? [{ label: t("common.reportPeriod"), value: periodLabel }] : []),
        ]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        status={recordStatus} onStatusChange={(next) => { setRecordStatus(next); setPage(1); }}
        statuses={view === "PIPELINE" ? undefined : [{ id: "", label: view === "LEADS" ? t("common.allStatuses") : t("crm.allStages") }, ...statusChoices.map((id) => ({ id, label: activeLabel(id) }))]}
        folded={{
          applied, onReset: () => { setRecordStatus(""); setDateFrom(""); setDateTo(""); setPage(1); }, resultCount: activeCollection.pagination.total,
          quick: quickStatuses.map((status) => { const count = statusTotal(status); return <FilterChip key={status} active={recordStatus === status} onSelect={() => { setRecordStatus(recordStatus === status ? "" : status); setPage(1); }}>{activeLabel(status)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: canWrite ? [{ key: "create-other", label: createHere === "LEAD" ? t("crm.newOpportunity") : t("crm.newLead"), icon: Plus, onSelect: () => openCreate(createHere === "LEAD" ? "OPPORTUNITY" : "LEAD") }] : [],
        }} />} />
    {message && !createKind && !lostLead && !lostOpportunity && !conversion && !detailLead && !detailOpportunity ? <ProfessionalError message={message} /> : null}
    <ErpDesign2RegisterSection id="crm-register" hideHeading title={sectionTitle}>
      {activeCollection.error ? <ProfessionalError message={activeCollection.error} /> : activeCollection.loading ? <ProfessionalLoading />
        : view === "PIPELINE" && stageTotals.length ? <CrmPipelineBoard locale={locale} items={opportunities.items} totals={stageTotals} closedStages={["WON", "LOST", "CLOSED"]} stageLabel={stageLabel} customer={partyName}
          actions={(item) => <ContextActions label={t("crm.opportunityActions")} actions={opportunityActions(item)} />} onOpen={setDetailOpportunity} onOpenStage={(stage) => openView("OPPORTUNITIES", stage)} />
        : !activeCollection.items.length ? <EmptyState compact title={emptyTitle} description={emptyHelp} />
        : view === "LEADS" ? <BusinessList ariaLabel={t("crm.leadsAria")}>{leads.items.map((lead) => <BusinessListItem key={lead.id} title={leadName(lead)}
          status={<RegisterStanding amount={lead.expectedValue === null ? undefined : professionalErpMoney(lead.expectedValue, lead.currency, locale)}><StatusBadge tone={statusTone(lead.status)}>{leadLabel(lead.status)}</StatusBadge></RegisterStanding>}
          meta={<><span className="block">{lead.email || lead.phone || t("common.contactToComplete")}</span><span className="block">{[lead.reference, lead.source ? professionalErpEnumLabel(locale, "source", lead.source) : ""].filter(Boolean).join(" · ")}</span></>}
          description={hasNextAction(lead) ? <NextActionLine record={lead} locale={locale} /> : undefined}
          onOpen={() => setDetailLead(lead)} openLabel={t("crm.openNamed", { name: leadName(lead) })}
          actions={leadActions(lead).length ? <ContextActions label={t("crm.leadActions")} actions={leadActions(lead)} /> : undefined} />)}</BusinessList>
        : <BusinessList ariaLabel={t("crm.opportunitiesAria")}>{opportunities.items.map((item) => <BusinessListItem key={item.id} title={item.name}
          status={<RegisterStanding amount={item.estimatedValue === null ? undefined : professionalErpMoney(item.estimatedValue, item.currency, locale)}><StatusBadge tone={statusTone(item.status)}>{stageLabel(item.status)}</StatusBadge></RegisterStanding>}
          meta={<><span className="block">{`${partyName(item)} · ${item.reference}`}</span><span className="block">{[t("crm.probabilityLine", { value: item.probabilityPercent }), item.expectedCloseDate ? t("crm.closeOn", { date: professionalErpDate(item.expectedCloseDate, locale) }) : ""].filter(Boolean).join(" · ")}</span></>}
          description={hasNextAction(item) ? <NextActionLine record={item} locale={locale} /> : undefined}
          onOpen={() => setDetailOpportunity(item)} openLabel={t("crm.openNamed", { name: item.name })}
          actions={<ContextActions label={t("crm.opportunityActions")} actions={opportunityActions(item)} />} />)}</BusinessList>}
    </ErpDesign2RegisterSection>
    {view === "PIPELINE" || activeCollection.error ? null : <RegisterPager page={page} pageCount={activeCollection.pagination.pageCount} onPage={setPage} />}
    <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr}</p>
    <CommercialDesign2Connections locale={locale} items={[{ module: "CRM_CUSTOMERS", labelFr: "Clients et tiers", labelEn: "Customers and parties" }, { module: "SALES_QUOTES_ORDERS", labelFr: "Devis et commandes", labelEn: "Quotes and orders" }, { module: "CONTRACTS", labelFr: "Contrats", labelEn: "Contracts" }]} />
    <ProfessionalHelp moduleCode="CRM_PIPELINE" />

    <Dialog open={createKind === "LEAD"} onClose={() => { if (!busy) setCreateKind(null); }} title={t("crm.newLeadDialog")} className="h-[94dvh] max-w-5xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => setCreateKind(null)}>{t("common.cancel")}</Button><Button type="submit" form="crm-lead-form" disabled={busy}>{busy ? t("common.saving") : t("crm.createLead")}</Button></>}>
      <form id="crm-lead-form" onSubmit={createLead} className="grid gap-6 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<ProfessionalFormSection title={t("crm.businessRecord")} description={t("crm.businessRecordDescription")}><Field label={t("crm.mode")}><NativeSelect value={leadMode} onChange={(value) => { setLeadMode(value as "NEW" | "EXISTING"); setLeadPartyId(""); }} items={[{ id: "NEW", label: t("crm.createProspectRecord") }, { id: "EXISTING", label: t("crm.reuseExistingRecord") }]} /></Field>{leadMode === "EXISTING" ? <><Field label={t("crm.existingRecord")} help={hotfix.existingPartyCanonical} required><NativeSelect value={leadPartyId} onChange={setLeadPartyId} required items={commercialParties.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}` }))} /></Field><div className="md:col-span-2 rounded-xl border border-dtsc-border bg-dtsc-soft p-3 text-sm text-dtsc-muted">{hotfix.existingPartyCanonical}</div></> : null}</ProfessionalFormSection>{leadMode === "NEW" ? <BusinessPartyIdentityFields partyType={leadPartyType} onPartyTypeChange={setLeadPartyType} labels={identityLabels} /> : null}<ProfessionalFormSection title={t("crm.contactOrigin")}><Field label={t("crm.associatedCompany")}><Input name="companyName" /></Field><Field label={t("crm.source")}><NativeSelect name="source" items={sources} /></Field><Field label={t("crm.owner")}><NativeSelect name="ownerUserId" items={[{ id: "", label: t("common.myself") }, ...lookups.members.map((member) => ({ id: member.id, label: `${member.label} · ${member.positionTitle || member.role}` }))]} /></Field><Field label={t("crm.department")}><NativeSelect name="departmentId" items={lookups.departments.map((department) => ({ id: department.id, label: locale === "en" ? department.labelEn : department.labelFr }))} /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("crm.potentialNextAction")}><Field label={t("crm.estimatedValue")}><Input name="expectedValue" type="number" min="0" step="0.01" /></Field><Field label={t("crm.currency")} help={hotfix.currencyConfigurationHelp}><NativeSelect name="currency" items={currencies} /></Field><Field label={t("crm.nextActionField")}><Input name="nextAction" /></Field><Field label={t("crm.due")}><Input name="nextActionAt" type="datetime-local" /></Field><Field label={t("crm.notes")}><textarea name="notes" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field></ProfessionalFormSection></form>
    </Dialog>

    <Dialog open={createKind === "OPPORTUNITY"} onClose={() => { if (!busy) setCreateKind(null); }} title={t("crm.newOpportunityDialog")} className="h-[94dvh] max-w-4xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => setCreateKind(null)}>{t("common.cancel")}</Button><Button type="submit" form="crm-opportunity-form" disabled={busy}>{busy ? t("common.saving") : t("crm.createOpportunity")}</Button></>}>
      <form id="crm-opportunity-form" onSubmit={createOpportunity} className="grid gap-6 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<ProfessionalFormSection title={t("crm.commercialContext")}><Field label={t("crm.customerOrProspect")} required><NativeSelect name="businessPartyId" required items={commercialParties.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}` }))} /></Field><Field label={t("crm.opportunityName")} required><Input name="name" required /></Field><Field label={t("crm.source")}><NativeSelect name="source" items={sources} /></Field><Field label={t("crm.owner")}><NativeSelect name="ownerUserId" items={lookups.members.map((member) => ({ id: member.id, label: member.label }))} /></Field><Field label={t("crm.department")}><NativeSelect name="departmentId" items={lookups.departments.map((department) => ({ id: department.id, label: locale === "en" ? department.labelEn : department.labelFr }))} /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("crm.valueProbability")}><Field label={t("crm.estimatedValue")}><Input name="estimatedValue" type="number" min="0" step="0.01" /></Field><Field label={t("crm.currency")} help={hotfix.currencyConfigurationHelp}><NativeSelect name="currency" items={currencies} /></Field><Field label={t("crm.probability")}><Input name="probabilityPercent" type="number" min="0" max="100" defaultValue="10" /></Field><Field label={t("crm.expectedClose")}><Input name="expectedCloseDate" type="date" /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("crm.needNextAction")}><Field label={t("crm.description")}><textarea name="description" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field><Field label={t("crm.nextActionField")}><Input name="nextAction" /></Field><Field label={t("crm.due")}><Input name="nextActionAt" type="datetime-local" /></Field><Field label={t("crm.notes")}><textarea name="notes" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field></ProfessionalFormSection></form>
    </Dialog>

    <Dialog open={Boolean(detailLead)} onClose={closeLead} title={detailLead ? leadName(detailLead) : t("crm.leadFallback")} description={detailLead?.reference} className="max-w-3xl"
      footer={detailLead && leadActions(detailLead).length ? <RecordFooter label={t("crm.leadActions")} actions={leadActions(detailLead)} next={detailLead.status === "QUALIFIED" ? "convert" : NEXT_LEAD[detailLead.status]?.[0]} busy={busy} onClose={closeLead} /> : undefined}>
      {detailLead ? <div className="grid min-w-0 gap-5">
        {message ? <ProfessionalError message={message} /> : null}
        <RegisterStanding inRecord amount={detailLead.expectedValue === null ? undefined : professionalErpMoney(detailLead.expectedValue, detailLead.currency, locale)}><StatusBadge tone={statusTone(detailLead.status)}>{leadLabel(detailLead.status)}</StatusBadge></RegisterStanding>
        <RecordFacts facts={[
          { label: t("crm.nextActionField"), value: <NextActionValue record={detailLead} locale={locale} empty={t("common.notScheduled")} /> },
          { label: t("crm.email"), value: detailLead.email || t("common.notProvided") },
          { label: t("crm.phone"), value: detailLead.phone || t("common.notProvided") },
          { label: t("crm.source"), value: detailLead.source ? professionalErpEnumLabel(locale, "source", detailLead.source) : t("common.notProvided") },
        ]} />
      </div> : null}
    </Dialog>
    <Dialog open={Boolean(detailOpportunity)} onClose={closeOpportunity} title={detailOpportunity?.name || t("crm.opportunityFallback")} description={detailOpportunity ? `${partyName(detailOpportunity)} · ${detailOpportunity.reference}` : undefined} className="max-w-3xl"
      footer={detailOpportunity ? <RecordFooter label={t("crm.opportunityActions")} actions={opportunityActions(detailOpportunity)} next={canWrite ? NEXT_STAGE[detailOpportunity.status]?.[0] ?? "manage" : "manage"} busy={busy} onClose={closeOpportunity} /> : undefined}>
      {detailOpportunity ? <div className="grid min-w-0 gap-5">
        {message ? <ProfessionalError message={message} /> : null}
        <RegisterStanding inRecord amount={detailOpportunity.estimatedValue === null ? undefined : professionalErpMoney(detailOpportunity.estimatedValue, detailOpportunity.currency, locale)}><StatusBadge tone={statusTone(detailOpportunity.status)}>{stageLabel(detailOpportunity.status)}</StatusBadge></RegisterStanding>
        <RecordFacts facts={[
          { label: t("crm.nextActionField"), value: <NextActionValue record={detailOpportunity} locale={locale} empty={t("common.notScheduled")} /> },
          { label: t("crm.expectedClose"), value: professionalErpDate(detailOpportunity.expectedCloseDate, locale) },
          { label: t("crm.opportunityProbability"), value: t("crm.probabilityValue", { value: detailOpportunity.probabilityPercent }) },
          { label: t("crm.source"), value: detailOpportunity.source ? professionalErpEnumLabel(locale, "source", detailOpportunity.source) : t("common.notProvided") },
        ]} />
        {detailOpportunity.quotes.length ? <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("crm.linkedQuotes")}</h3><BusinessList ariaLabel={t("crm.linkedQuotes")}>{detailOpportunity.quotes.map((quote) => <BusinessListItem key={quote.id} title={quote.reference} status={<RegisterStanding amount={professionalErpMoney(quote.totalAmount, quote.currency, locale)}><StatusBadge>{professionalErpEnumLabel(locale, "status", quote.status)}</StatusBadge></RegisterStanding>} />)}</BusinessList></section> : null}
      </div> : null}
    </Dialog>
    {managed ? <BusinessPartyOpportunityManager organizationId={organizationId} businessPartyId={managed.businessPartyId} opportunityId={managed.id} locale={locale} onClose={() => setManaged(null)} onChanged={() => setRefreshKey((value) => value + 1)} /> : null}

    <LostDialog open={Boolean(lostLead)} title={hotfix.leadLostTitle} message={message} busy={busy} reasonPlaceholder={hotfix.leadLostReason} cancelLabel={t("common.cancel")} confirmLabel={t("common.confirm")} onClose={() => setLostLead(null)} onSubmit={(reason) => lostLead ? void transitionLead(lostLead, "LOST", reason) : undefined} />
    <LostDialog open={Boolean(lostOpportunity)} title={t("crm.lostDialogTitle")} message={message} busy={busy} reasonPlaceholder={t("crm.opportunityLostReasonRequired")} cancelLabel={t("common.cancel")} confirmLabel={t("common.confirm")} onClose={() => setLostOpportunity(null)} onSubmit={(reason) => lostOpportunity ? void transitionOpportunity(lostOpportunity, "LOST", reason) : undefined} />

    <Dialog open={Boolean(conversion)} onClose={() => { if (!busy) { setConversion(null); setConversionPartyId(""); setConversionPartyDecision("NEW"); setIdentityChoice("MANUAL_ONLY"); } }} title={t("crm.convertDialogTitle")} className="h-[92dvh] max-w-3xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={() => { setConversion(null); setConversionPartyId(""); setConversionPartyDecision("NEW"); setIdentityChoice("MANUAL_ONLY"); }}>{t("common.cancel")}</Button><Button type="submit" form="crm-convert-form" disabled={busy}>{busy ? hotfix.busy : t("common.convert")}</Button></>}>
      {conversion ? <form id="crm-convert-form" onSubmit={convertLead} className="grid gap-5 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}<ProfessionalFormSection title={t("crm.recordDecision")} description={t("crm.recordDecisionDescription")}><div className="md:col-span-2 grid gap-3"><Field label={t("crm.existingRecord")}><NativeSelect value={conversionPartyId} onChange={setConversionPartyId} disabled={conversionPartyDecision === "NEW"} items={conversion.candidates.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}` }))} /></Field><label className="flex min-h-11 items-center gap-2"><input type="radio" name="partyDecision" value="EXISTING" checked={conversionPartyDecision === "EXISTING"} onChange={() => { setConversionPartyDecision("EXISTING"); setIdentityChoice("MANUAL_ONLY"); }} />{t("crm.selectRecord")}</label><label className="flex min-h-11 items-center gap-2"><input type="radio" name="partyDecision" value="NEW" checked={conversionPartyDecision === "NEW"} onChange={() => setConversionPartyDecision("NEW")} />{t("crm.createCustomerRecord")}</label>{conversionPartyDecision === "NEW" && conversion.lead.partyType === "PERSON" ? <EnterpriseIdentityLinkChoice value={identityChoice} onChange={setIdentityChoice} disabled={busy} /> : null}</div></ProfessionalFormSection><ProfessionalFormSection title={t("crm.opportunitySection")}><Field label={t("crm.createCommercialOpportunity")}><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="createOpportunity" defaultChecked />{t("crm.createCommercialOpportunity")}</label></Field><Field label={t("crm.opportunityName")}><Input name="opportunityName" defaultValue={t("crm.opportunityDefaultName", { name: conversion.lead.displayName || conversion.lead.legalName })} /></Field><Field label={t("crm.estimatedValue")}><Input name="estimatedValue" type="number" min="0" step="0.01" defaultValue={conversion.lead.expectedValue ? String(conversion.lead.expectedValue) : ""} /></Field><Field label={t("crm.currency")}><NativeSelect name="currency" defaultValue={conversion.lead.currency || ""} items={currencies} /></Field><Field label={t("crm.expectedClose")}><Input name="expectedCloseDate" type="date" /></Field></ProfessionalFormSection></form> : null}
    </Dialog>
  </ModuleWorkspace>;
}

function NextActionValue({ record, locale, empty }: { record: { status: string; nextAction: string | null; nextActionAt: string | null }; locale: "fr" | "en"; empty: string }) {
  if (!hasNextAction(record)) return <>{empty}</>;
  return <span className={nextActionIsLate(record) ? "font-semibold text-dtsc-danger" : undefined}>{[record.nextActionAt ? professionalErpDate(record.nextActionAt, locale) : "", record.nextAction].filter(Boolean).join(" · ")}{nextActionIsLate(record) ? ` · ${professionalErpT(locale, "crm.late")}` : ""}</span>;
}

function LostDialog({ open, title, message, busy, reasonPlaceholder, cancelLabel, confirmLabel, onClose, onSubmit }: { open: boolean; title: string; message: string; busy: boolean; reasonPlaceholder: string; cancelLabel: string; confirmLabel: string; onClose: () => void; onSubmit: (reason: string) => void }) {
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} title={title} className="max-w-xl">{open ? <form onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get("reason") || "").trim(); if (reason) onSubmit(reason); }} className="grid gap-4">{message ? <ProfessionalError message={message} /> : null}<Field label={reasonPlaceholder} required><textarea name="reason" required className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" placeholder={reasonPlaceholder} /></Field><div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{cancelLabel}</Button><Button type="submit" variant="destructive" disabled={busy}>{confirmLabel}</Button></div></form> : null}</Dialog>;
}

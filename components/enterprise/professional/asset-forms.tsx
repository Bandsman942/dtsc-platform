"use client";

import { useEffect, useState, type FormEvent } from "react";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { assetText, conditionLabel, departmentName, holderName, incidentTypes, WORK_TYPES, type AssetLookups, type AssetRecord, type Incident, type Work } from "@/components/enterprise/professional/asset-parts";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { professionalErpDate, professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { PRIORITIES, RISK_LEVELS } from "@/components/enterprise/professional/project-parts";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { ASSET_CONDITIONS } from "@/lib/enterprise/projects-assets/asset-rules";

type Common = { organizationId: string; lookups: AssetLookups; onClose: () => void; onChanged: () => void };
type Choice = { id: string; label: string };
const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
const orNull = (data: FormData, name: string) => text(data, name) || null;
const day = (value: string | null | undefined) => value?.slice(0, 10) || "";
/** What the record holds stays among the choices, even when it is no longer offered: opening a form must not empty it. */
const keeping = (choices: Choice[], id: string | null | undefined, label: string | null | undefined): Choice[] => id && !choices.some((choice) => choice.id === id) ? [{ id, label: label || id }, ...choices] : choices;
const coded = (items: Array<{ id: string; code: string; name: string }>): Choice[] => items.map((item) => ({ id: item.id, label: `${item.name} · ${item.code}` }));
const accounts = (lookups: AssetLookups): Choice[] => lookups.members.map((member) => ({ id: member.id, label: [member.label, member.positionTitle].filter(Boolean).join(" · ") }));
const suppliers = (lookups: AssetLookups): Choice[] => lookups.suppliers.map((supplier) => ({ id: supplier.id, label: supplier.displayName || supplier.legalName }));

/** An amount and its currency. The currency of the company is proposed; one never goes without the other. */
function useAmount(organizationId: string, record?: { currency: string | null } | null) {
  const { context } = useEnterpriseBusinessContext(organizationId);
  const [chosen, setCurrency] = useState<string | null>(record ? record.currency || null : null);
  return { today: context?.businessDate || "", currency: chosen ?? context?.functionalCurrencyCode ?? "", setCurrency };
}

/** An asset, recorded or corrected. Who holds it and where it stands follow from their own steps. */
export function AssetForm({ organizationId, lookups, asset, onClose, onChanged, onCreated }: Common & { asset?: AssetRecord; onCreated?: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const { today, currency, setCurrency } = useAmount(organizationId, asset?.currency ? asset : null);
  const [siteId, setSiteId] = useState(asset?.siteId || "");
  const [locationId, setLocationId] = useState(asset?.storageLocationId || "");
  const [supplierId, setSupplierId] = useState(asset?.supplierId || "");
  const [purchaseId, setPurchaseId] = useState(asset?.purchaseId || "");
  const [value, setValue] = useState(asset?.indicativeValue == null ? "" : String(asset.indicativeValue));
  const locations = keeping(coded(lookups.locations.filter((location) => !siteId || !location.warehouse.siteId || location.warehouse.siteId === siteId)), siteId === (asset?.siteId || "") ? asset?.storageLocationId : null, asset?.storageLocation?.name);
  const purchases = keeping(lookups.purchases.filter((purchase) => !supplierId || !purchase.supplierId || purchase.supplierId === supplierId).map((purchase) => ({ id: purchase.id, label: `${purchase.title} · ${purchase.reference}` })), supplierId === (asset?.supplierId || "") ? asset?.purchaseId : null, asset?.purchase?.title);

  function chooseSite(next: string) {
    setSiteId(next);
    const where = lookups.locations.find((location) => location.id === locationId)?.warehouse.siteId;
    if (next && where && where !== next) setLocationId("");
  }
  /** The place says its site, and the purchase says its supplier. */
  function chooseLocation(next: string) { setLocationId(next); const site = lookups.locations.find((location) => location.id === next)?.warehouse.siteId; if (site && !siteId) setSiteId(site); }
  function choosePurchase(next: string) {
    setPurchaseId(next);
    const purchase = lookups.purchases.find((entry) => entry.id === next);
    if (purchase?.supplierId) setSupplierId(purchase.supplierId);
    if (purchase && !value) setCurrency(purchase.currency);
  }
  function chooseSupplier(next: string) { setSupplierId(next); const from = lookups.purchases.find((entry) => entry.id === purchaseId)?.supplierId; if (from && from !== next) setPurchaseId(""); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (value && !currency) { setError(t("as.currencyNeeded")); return; }
    const body = {
      code: text(data, "code"), name: text(data, "name"), description: orNull(data, "description"), categoryId: orNull(data, "categoryId"), serialNumber: orNull(data, "serialNumber"), siteId: siteId || null, storageLocationId: locationId || null,
      // A purchase this person cannot read is neither shown nor sent: the server keeps it.
      ...(lookups.canReadProcurement ? { supplierId: supplierId || null, purchaseId: purchaseId || null } : {}),
      acquisitionDate: orNull(data, "acquisitionDate"), indicativeValue: value ? Number(value) : null, currency: value ? currency : null, condition: text(data, "condition"), warrantyEndsAt: orNull(data, "warrantyEndsAt"), notes: orNull(data, "notes"),
    };
    const base = `/api/enterprise/${organizationId}/assets`;
    let created = "";
    void save(async () => {
      if (asset) return professionalMutation(`${base}/${asset.id}/details`, { ...body, revision: asset.revision }, "PATCH");
      const result = await professionalMutation(base, { ...body, responsibleEmployeeId: orNull(data, "responsibleEmployeeId") }) as { asset?: { id: string } };
      created = result.asset?.id || "";
      return result;
    }, t(asset ? "as.done.asset" : "assets.created"), () => { onClose(); if (created) onCreated?.(created); });
  }

  return <FinanceFormDialog open locale={locale} title={t(asset ? "as.editAsset" : "assets.newAssetTitle")} formId="asset-form" submitLabel={t(asset ? "tm.save" : "assets.saveAsset")} busy={saving} error={error} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    <ProfessionalFormSection title={t("as.identity")}>
      <Field label={t("assets.name")} required help=""><Input name="name" defaultValue={asset?.name} minLength={2} maxLength={240} required /></Field>
      <Field label={t("assets.reference")} required help={t("as.codeHelp")}><Input name="code" defaultValue={asset?.code} minLength={2} maxLength={100} autoCapitalize="characters" required /></Field>
      <Field label={t("assets.category")} help=""><NativeSelect name="categoryId" defaultValue={asset?.categoryId || ""} items={[{ id: "", label: t("assets.noCategory") }, ...keeping(coded(lookups.assetCategories), asset?.categoryId, asset?.category?.name)]} /></Field>
      <Field label={t("assets.condition")} help=""><NativeSelect name="condition" defaultValue={asset?.condition || "GOOD"} items={ASSET_CONDITIONS.map((id) => ({ id, label: conditionLabel(locale, id) }))} /></Field>
      <Field label={t("assets.serialNumber")} help=""><Input name="serialNumber" defaultValue={asset?.serialNumber || ""} maxLength={240} /></Field>
      <div className="md:col-span-2"><Field label={t("assets.description")} help=""><textarea name="description" rows={3} maxLength={4000} defaultValue={asset?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("as.where")}>
      <Field label={t("assets.site")} help=""><NativeSelect name="siteId" value={siteId} onChange={chooseSite} items={[{ id: "", label: t("assets.noSite") }, ...keeping(coded(lookups.sites), asset?.siteId, asset?.site?.name)]} /></Field>
      <Field label={t("assets.location")} help=""><NativeSelect name="storageLocationId" value={locationId} onChange={chooseLocation} items={[{ id: "", label: t("assets.none") }, ...locations]} /></Field>
      {asset ? null : <Field label={t("as.giveNow")} help={t("as.personTold")}><NativeSelect name="responsibleEmployeeId" defaultValue="" items={[{ id: "", label: t("as.nobody") }, ...lookups.employees.map((employee) => ({ id: employee.id, label: `${employee.displayName} · ${employee.employeeNumber}` }))]} /></Field>}
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("as.origin")}>
      {lookups.canReadProcurement ? <>
        <Field label={t("as.purchase")} help=""><NativeSelect name="purchaseId" value={purchaseId} onChange={choosePurchase} items={[{ id: "", label: t("as.noPurchase") }, ...purchases]} /></Field>
        <Field label={t("assets.supplier")} help=""><NativeSelect name="supplierId" value={supplierId} onChange={chooseSupplier} items={[{ id: "", label: t("assets.notProvided") }, ...keeping(suppliers(lookups), asset?.supplierId, asset?.supplierName)]} /></Field>
      </> : null}
      <Field label={t("assets.acquisitionDate")} help=""><Input name="acquisitionDate" type="date" max={today || undefined} defaultValue={day(asset?.acquisitionDate)} /></Field>
      <Field label={t("assets.warrantyUntil")} help=""><Input name="warrantyEndsAt" type="date" defaultValue={day(asset?.warrantyEndsAt)} /></Field>
      <Field label={t("assets.indicativeValue")} help=""><Input name="indicativeValue" type="number" inputMode="decimal" min="0" step="0.01" value={value} onChange={(event) => setValue(event.target.value)} /></Field>
      <Field label={t("assets.currency")} required={Boolean(value)} help=""><NativeSelect name="currency" value={currency} onChange={setCurrency} items={[{ id: "", label: t("as.noCurrency") }, ...keeping(currencyChoices(locale), currency, currency)]} /></Field>
      <div className="md:col-span-2"><Field label={t("assets.notes")} help=""><textarea name="notes" rows={3} maxLength={4000} defaultValue={asset?.notes || ""} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** Given to a person or to a department, or back. The date is today unless told otherwise, and the condition the one on record. */
export function HandoverForm({ organizationId, lookups, asset, returning, onClose, onChanged }: Common & { asset: AssetRecord; returning: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const { today } = useAmount(organizationId);
  const [team, setTeam] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const holder = asset.holder;
  const given = from ?? today;
  const base = `/api/enterprise/${organizationId}`;
  const condition = (name: string, label: string) => <Field label={label} required help=""><NativeSelect name={name} required defaultValue={asset.condition} items={ASSET_CONDITIONS.map((id) => ({ id, label: conditionLabel(locale, id) }))} /></Field>;
  const notes = <div className="sm:col-span-2"><Field label={t("assets.notes")} help=""><textarea name="notes" rows={3} maxLength={4000} className={FINANCE_TEXTAREA} /></Field></div>;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (returning) {
      if (!holder) { setError(t("assets.noActiveAssignment")); return; }
      void save(() => professionalMutation(`${base}/asset-assignments/${holder.id}/return`, { revision: holder.revision, returnedAt: text(data, "returnedAt"), returnCondition: text(data, "returnCondition"), notes: orNull(data, "notes") }), t("as.done.back"), onClose);
      return;
    }
    void save(() => professionalMutation(`${base}/assets/${asset.id}/assignments`, { employeeId: orNull(data, "employeeId"), departmentId: orNull(data, "departmentId"), assignedAt: given, expectedReturnAt: orNull(data, "expectedReturnAt"), initialCondition: text(data, "initialCondition"), notes: orNull(data, "notes") }), t("as.done.given"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(returning ? "assets.returnAsset" : "as.giveTo")} formId="asset-handover" submitLabel={t(returning ? "assets.returnAsset" : "assets.assign")} busy={saving} error={error} disabled={!today} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{asset.name} · {asset.code}{returning && holder ? ` · ${t("as.since", { name: holderName(locale, holder), date: professionalErpDate(holder.assignedAt, locale) })}` : ""}</p>
    {!today ? <ProfessionalLoading rows={2} /> : <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      {returning ? <>
        <Field label={t("assets.returnDate")} required help=""><Input name="returnedAt" type="date" min={day(holder?.assignedAt) || undefined} max={today} defaultValue={today} required /></Field>
        {condition("returnCondition", t("assets.returnCondition"))}
      </> : <>
        <Field label={t("as.giveTo")} help=""><NativeSelect name="target" value={team ? "TEAM" : "PERSON"} onChange={(next) => setTeam(next === "TEAM")} items={[{ id: "PERSON", label: t("as.person") }, { id: "TEAM", label: t("as.team") }]} /></Field>
        {team ? <Field key="team" label={t("assets.department")} required help=""><NativeSelect name="departmentId" required defaultValue="" items={[{ id: "", label: t("as.chooseTeam") }, ...lookups.departments.map((department) => ({ id: department.id, label: departmentName(locale, department) }))]} /></Field>
          : <Field key="person" label={t("assets.collaborator")} required help={t("as.personTold")}><NativeSelect name="employeeId" required defaultValue="" items={[{ id: "", label: t("as.choosePerson") }, ...lookups.employees.map((employee) => ({ id: employee.id, label: `${employee.displayName} · ${employee.employeeNumber}` }))]} /></Field>}
        <Field label={t("as.handedOn")} required help=""><Input name="assignedAt" type="date" max={today} value={given} onChange={(event) => setFrom(event.target.value)} required /></Field>
        <Field label={t("assets.expectedReturn")} help=""><Input name="expectedReturnAt" type="date" min={given || undefined} /></Field>
        {condition("initialCondition", t("assets.initialCondition"))}
      </>}
      {notes}
    </div>}
  </FinanceFormDialog>;
}

/** A work on an asset, planned or corrected. `repairs`: the issue it comes from. */
export function WorkForm({ organizationId, lookups, asset, work, repairs, onClose, onChanged }: Common & { asset: { id: string; name: string; currency: string | null }; work?: Work; repairs?: Incident }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const { currency, setCurrency } = useAmount(organizationId, work?.currency ? work : asset.currency ? asset : null);
  const [planned, setPlanned] = useState(day(work?.plannedAt));
  const [cost, setCost] = useState(work?.indicativeCost == null ? "" : String(work.indicativeCost));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (cost && !currency) { setError(t("as.costCurrencyNeeded")); return; }
    const body = {
      maintenanceType: text(data, "maintenanceType"), title: text(data, "title"), description: orNull(data, "description"), priority: text(data, "priority"), responsibleUserId: orNull(data, "responsibleUserId"), ...(lookups.canReadProcurement ? { supplierId: orNull(data, "supplierId") } : {}),
      plannedAt: planned || null, dueAt: orNull(data, "dueAt"), indicativeCost: cost ? Number(cost) : null, currency: cost ? currency : null, notes: orNull(data, "notes"),
    };
    const base = `/api/enterprise/${organizationId}`;
    void save(() => work ? professionalMutation(`${base}/asset-maintenance/${work.id}/details`, { ...body, revision: work.revision }, "PATCH") : professionalMutation(`${base}/assets/${asset.id}/maintenance`, { ...body, ...(repairs ? { incidentId: repairs.id } : {}) }), t("as.done.work"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(work ? "as.editWork" : repairs ? "as.repair" : "assets.maintenanceTitle")} formId="asset-work" submitLabel={t(work ? "tm.save" : "assets.save")} busy={saving} error={error} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    <ProfessionalFormSection title={asset.name} description={repairs ? `${t("as.repairOf")} · ${repairs.title}` : undefined}>
      <div className="md:col-span-2"><Field label={t("projects.title")} required help=""><Input name="title" defaultValue={work?.title || repairs?.title} minLength={2} maxLength={240} required /></Field></div>
      <Field label={t("assets.maintenanceType")} help=""><NativeSelect name="maintenanceType" defaultValue={work?.maintenanceType || (repairs ? "CORRECTIVE" : "PREVENTIVE")} items={WORK_TYPES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "maintenanceType", id) }))} /></Field>
      <Field label={t("assets.priority")} help=""><NativeSelect name="priority" defaultValue={work?.priority || (repairs && ["HIGH", "CRITICAL"].includes(repairs.severity) ? repairs.severity : "NORMAL")} items={PRIORITIES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "priority", id) }))} /></Field>
      <Field label={t("assets.plannedDate")} help=""><Input name="plannedAt" type="date" value={planned} onChange={(event) => setPlanned(event.target.value)} /></Field>
      <Field label={t("assets.dueDate")} help=""><Input name="dueAt" type="date" min={planned || undefined} defaultValue={day(work?.dueAt)} /></Field>
      <Field label={t("as.inCharge")} help={t("as.inChargeHelp")}><NativeSelect name="responsibleUserId" defaultValue={work?.responsibleUserId || repairs?.responsibleUserId || ""} items={[{ id: "", label: t("assets.unassigned") }, ...keeping(accounts(lookups), work?.responsibleUserId || repairs?.responsibleUserId, work?.responsibleName || repairs?.responsibleName)]} /></Field>
      {lookups.canReadProcurement ? <Field label={t("assets.supplier")} help=""><NativeSelect name="supplierId" defaultValue={work?.supplierId || ""} items={[{ id: "", label: t("assets.notProvided") }, ...keeping(suppliers(lookups), work?.supplierId, work?.supplierName)]} /></Field> : null}
      <Field label={t("assets.indicativeCost")} help=""><Input name="indicativeCost" type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} /></Field>
      <Field label={t("assets.currency")} required={Boolean(cost)} help=""><NativeSelect name="currency" value={currency} onChange={setCurrency} items={[{ id: "", label: t("as.noCurrency") }, ...keeping(currencyChoices(locale), currency, currency)]} /></Field>
      <div className="md:col-span-2"><Field label={t("assets.description")} help=""><textarea name="description" rows={3} maxLength={6000} defaultValue={work?.description || repairs?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
      <div className="md:col-span-2"><Field label={t("assets.notes")} help=""><textarea name="notes" rows={2} maxLength={4000} defaultValue={work?.notes || ""} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** What went wrong with an asset. A serious one takes it out of use. */
export function IncidentForm({ organizationId, lookups, asset, incident, onClose, onChanged }: Common & { asset: { id: string; name: string }; incident?: Incident }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const { today } = useAmount(organizationId);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = { incidentType: text(data, "incidentType"), title: text(data, "title"), description: text(data, "description"), severity: text(data, "severity"), responsibleUserId: orNull(data, "responsibleUserId"), occurredAt: orNull(data, "occurredAt") };
    const base = `/api/enterprise/${organizationId}`;
    void save(() => incident ? professionalMutation(`${base}/asset-incidents/${incident.id}/details`, { ...body, revision: incident.revision }, "PATCH") : professionalMutation(`${base}/assets/${asset.id}/incidents`, body), t("as.done.incident"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(incident ? "as.editIncident" : "assets.incidentTitle")} formId="asset-incident" submitLabel={t(incident ? "tm.save" : "assets.save")} busy={saving} error={error} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    <ProfessionalFormSection title={asset.name}>
      <div className="md:col-span-2"><Field label={t("projects.title")} required help=""><Input name="title" defaultValue={incident?.title} minLength={2} maxLength={240} required /></Field></div>
      <Field label={t("as.kind")} help=""><NativeSelect name="incidentType" defaultValue={incident?.incidentType || "DAMAGE"} items={keeping(incidentTypes(locale), incident?.incidentType, incident?.incidentType)} /></Field>
      <Field label={t("assets.severity")} help={t("as.severeHelp")}><NativeSelect name="severity" defaultValue={incident?.severity || "MEDIUM"} items={RISK_LEVELS.map((id) => ({ id, label: professionalErpEnumLabel(locale, "riskLevel", id) }))} /></Field>
      <Field label={t("assets.incidentDate")} help=""><Input name="occurredAt" type="date" max={today || undefined} defaultValue={day(incident?.occurredAt)} /></Field>
      <Field label={t("as.inCharge")} help={t("as.inChargeIssue")}><NativeSelect name="responsibleUserId" defaultValue={incident?.responsibleUserId || ""} items={[{ id: "", label: t("assets.unassigned") }, ...keeping(accounts(lookups), incident?.responsibleUserId, incident?.responsibleName)]} /></Field>
      <div className="md:col-span-2"><Field label={t("as.whatHappened")} required help=""><textarea name="description" rows={4} minLength={2} maxLength={6000} required defaultValue={incident?.description} className={FINANCE_TEXTAREA} /></Field></div>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

type Category = { id: string; code: string; name: string; status: string; revision: number; _count?: { assets: number } };
/** The categories of the company: created, renamed, or no longer offered. The assets already in one keep it. */
export function CategoriesDialog({ organizationId, onClose, onChanged }: Omit<Common, "lookups">) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const endpoint = `/api/enterprise/${organizationId}/asset-categories`;
  const [items, setItems] = useState<Category[] | null>(null);
  const [reading, setReading] = useState("");
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<{ editing?: Category } | null>(null);
  const { saving, error, setError, save } = useHrSaver(() => { setVersion((value) => value + 1); onChanged(); });
  useEffect(() => {
    let active = true;
    void professionalRequest<{ items: Category[] }>(endpoint)
      .then((body) => { if (active) { setItems(body.items); setReading(""); } })
      .catch((issue) => { if (active) setReading(issue instanceof Error ? issue.message : assetText(locale)("assets.selectorsUnavailable")); });
    return () => { active = false; };
  }, [endpoint, locale, version]);
  const write = (category: Category, change: { name?: string; status?: string }, finish = () => {}) => void save(() => professionalMutation(endpoint, { id: category.id, revision: category.revision, name: category.name, status: category.status, ...change }, "PATCH"), t("as.done.category"), finish);
  const start = (editing?: Category) => { setError(""); setForm({ editing }); };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (form?.editing) { write(form.editing, { name: text(data, "name") }, () => setForm(null)); return; }
    void save(() => professionalMutation(endpoint, { code: text(data, "code"), name: text(data, "name") }), t("as.done.category"), () => setForm(null));
  }
  if (form) return <FinanceFormDialog open locale={locale} title={t(form.editing ? "as.rename" : "as.newCategory")} formId="asset-category" submitLabel={t("tm.save")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={() => setForm(null)} onSubmit={submit}>
    <Field label={t("as.categoryName")} required help=""><Input name="name" defaultValue={form.editing?.name} minLength={2} maxLength={240} required /></Field>
    {form.editing ? null : <Field label={t("as.categoryCode")} required help=""><Input name="code" minLength={2} maxLength={80} autoCapitalize="characters" required /></Field>}
  </FinanceFormDialog>;
  return <Dialog open onClose={() => { if (!saving) onClose(); }} title={t("as.categories")} className="max-w-xl" footer={<Button type="button" onClick={() => start()}>{t("as.newCategory")}</Button>}>
    <div className="grid min-w-0 gap-4">
      {reading || error ? <ProfessionalError message={reading || error} notify={false} /> : null}
      {!items ? reading ? null : <ProfessionalLoading rows={3} /> : !items.length ? <p className="text-body text-dtsc-muted">{t("as.noCategories")}</p>
        : <BusinessList ariaLabel={t("as.categories")}>{items.map((category) => { const offered = category.status === "ACTIVE"; const count = category._count?.assets || 0; return <BusinessListItem key={category.id} title={category.name} meta={[t(count === 1 ? "as.categoryUse.one" : "as.categoryUse.many", { count }), category.code, offered ? "" : t("as.categoryOff")].filter(Boolean).join(" · ")}
          actions={<ContextActions label={t("tm.actionsFor", { name: category.name })} actions={[{ id: "rename", label: t("as.rename"), onSelect: () => start(category) }, { id: "offer", label: t(offered ? "as.categoryStop" : "as.categoryBack"), onSelect: () => write(category, { status: offered ? "INACTIVE" : "ACTIVE" }) }]} />} />; })}</BusinessList>}
    </div>
  </Dialog>;
}

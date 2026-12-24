"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Pencil, Plus, UploadCloud } from "lucide-react";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { commercialHotfixCopy } from "@/components/enterprise/professional/commercial-hotfix-copy";
import { CommercialDesign2Connections } from "@/components/enterprise/professional/commercial-design2-controls";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { CatalogUnitConversionPanel } from "@/components/enterprise/professional/catalog-unit-conversion-panel";
import { CatalogImportControls } from "@/components/enterprise/professional/catalog-import-controls";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, professionalErpT, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { notifyToast } from "@/lib/client-toast";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ListTools } from "@/components/workspace/list-tools";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Unit = { id: string; code: string; name: string; symbol: string | null; category: string; decimalScale: number; status: string };
type Category = { id: string; code: string; name: string; parentCategoryId: string | null; description: string | null; status: string };
type Price = { id: string; priceType: string; amount: string | number; currency: string; effectiveFrom: string; effectiveUntil: string | null; status: string };
type CatalogItem = { id: string; code: string; sku: string | null; name: string; description: string | null; itemType: "PRODUCT" | "SERVICE"; indicativeSalePrice: string | number | null; indicativeCost: string | number | null; currency: string | null; taxable: boolean; taxCode: string | null; trackInventory: boolean; inventoryItems?: { minimumQuantity: string | number | null; reorderQuantity: string | number | null; expiryTracking: boolean; lotTracking: boolean }[]; status: string; revision: number; category: Pick<Category, "id" | "code" | "name"> | null; unitOfMeasure: Pick<Unit, "id" | "code" | "name" | "symbol">; prices: Price[] };
type CatalogExtra = { units: Unit[]; categories: Category[]; viewTotals?: Record<string, number> };
const CATALOG_VIEWS = ["ALL", "PRODUCT", "SERVICE", "CATEGORY", "UNIT"] as const;
type CatalogView = (typeof CATALOG_VIEWS)[number];
type TaxCode = { id: string; code: string; nameFr: string; nameEn: string; category: string };
type Lookups = { currencies: string[]; taxCodes: TaxCode[] };

function unitCategoryLabel(value: string, locale: ProfessionalErpLocale) {
  return value === "GENERAL" ? professionalErpEnumLabel(locale, "unitCategory", value) : value;
}

export function EnterpriseCatalogWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const hotfix = commercialHotfixCopy(locale);
  const t = useCallback((key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values), [locale]);
  // The address holds the view: a link leads to it, and a reload keeps it.
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("view") as CatalogView | null;
  const tab: CatalogView = requestedTab && CATALOG_VIEWS.includes(requestedTab) ? requestedTab : "ALL";
  const [search, setSearch] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"ITEM" | "CATEGORY" | "UNIT" | null>(null);
  const [detail, setDetail] = useState<CatalogItem | null>(null);
  const [edit, setEdit] = useState<CatalogItem | null>(null);
  const [lookups, setLookups] = useState<Lookups>({ currencies: [], taxCodes: [] });
  const [unitCategoryChoice, setUnitCategoryChoice] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const reportError = useCallback((error: unknown, fallback: string) => {
    const detail = error instanceof Error ? error.message : fallback;
    setMessage(detail);
    notifyToast({ title: fallback, description: detail, tone: "error" });
  }, []);

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/professional-lookups?module=CATALOG`, { cache: "no-store" }).then(async (response) => {
      const body = await response.json().catch(() => null) as (Lookups & { message?: string; error?: string }) | null;
      if (!response.ok || !body) throw new Error(body?.message || body?.error || t("common.selectorsUnavailable"));
      if (active) setLookups({ currencies: body.currencies || [], taxCodes: body.taxCodes || [] });
    }).catch((error) => { if (active) reportError(error, t("common.selectorsUnavailable")); });
    return () => { active = false; };
  }, [organizationId, refreshKey, reportError, t]);

  const params = useMemo(() => { const value = new URLSearchParams({ page: String(page), pageSize: "20" }); if (search.trim()) value.set("search", search.trim()); if (tab === "PRODUCT" || tab === "SERVICE") value.set("itemType", tab); if (recordStatus) value.set("status", recordStatus); if (dateFrom) value.set("dateFrom", dateFrom); if (dateTo) value.set("dateTo", dateTo); return value; }, [page, search, tab, recordStatus, dateFrom, dateTo]);
  const collection = useProfessionalCollection<CatalogItem, CatalogExtra>({ endpoint: `/api/enterprise/${organizationId}/catalog`, params, refreshKey });
  const units = useMemo(() => collection.extra.units || [], [collection.extra.units]);
  const categories = collection.extra.categories || [];
  const currencies = lookups.currencies.length ? lookups.currencies.map((code) => ({ id: code, label: code })) : currencyChoices(locale);
  const taxChoices = [{ id: "", label: hotfix.noTaxCode }, ...lookups.taxCodes.map((tax) => ({ id: tax.code, label: `${tax.code} · ${locale === "en" ? tax.nameEn : tax.nameFr}` }))];
  const tenantUnitCategories = useMemo(() => [...new Set(units.map((unit) => unit.category).filter(Boolean))].sort().map((id) => ({ id, label: unitCategoryLabel(id, locale) })), [locale, units]);
  const unitCategoryItems = [...tenantUnitCategories, { id: "__NEW__", label: hotfix.newUnitCategoryOption }];
  const itemTypeItems = ["PRODUCT", "SERVICE"].map((id) => ({ id, label: professionalErpEnumLabel(locale, "itemType", id) }));
  const canWrite = collection.canWrite || collection.canManage;

  function clearFeedback() { setMessage(""); }
  function openEdit(item: CatalogItem) { clearFeedback(); setDetail(null); setEdit(item); }
  function openUnitDialog() { clearFeedback(); setUnitCategoryChoice(tenantUnitCategories[0]?.id || "__NEW__"); setDialogMode("UNIT"); }

  async function createItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); clearFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/catalog`, { name: String(form.get("name") || ""), sku: String(form.get("sku") || "") || null, description: String(form.get("description") || "") || null, itemType: String(form.get("itemType") || "PRODUCT"), categoryId: String(form.get("categoryId") || "") || null, unitOfMeasureId: String(form.get("unitOfMeasureId") || ""), indicativeSalePrice: form.get("indicativeSalePrice") ? Number(form.get("indicativeSalePrice")) : null, indicativeCost: form.get("indicativeCost") ? Number(form.get("indicativeCost")) : null, currency: String(form.get("currency") || "") || null, taxable: form.get("taxable") === "on", taxCode: String(form.get("taxCode") || "") || null, trackInventory: form.get("trackInventory") === "on", notes: String(form.get("notes") || "") || null });
      setDialogMode(null); setRefreshKey((value) => value + 1); notifyToast(hotfix.savedCatalogItem, "success");
    } catch (error) { reportError(error, t("common.createFailed")); } finally { setBusy(false); }
  }

  async function updateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!edit) return; clearFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/catalog`, { itemId: edit.id, revision: edit.revision, name: String(form.get("name") || ""), sku: String(form.get("sku") || "") || null, description: String(form.get("description") || "") || null, itemType: String(form.get("itemType") || edit.itemType), categoryId: String(form.get("categoryId") || "") || null, unitOfMeasureId: String(form.get("unitOfMeasureId") || edit.unitOfMeasure.id), indicativeSalePrice: form.get("indicativeSalePrice") ? Number(form.get("indicativeSalePrice")) : null, indicativeCost: form.get("indicativeCost") ? Number(form.get("indicativeCost")) : null, currency: String(form.get("currency") || "") || null, taxable: form.get("taxable") === "on", taxCode: String(form.get("taxCode") || "") || null, trackInventory: form.get("trackInventory") === "on", status: String(form.get("status") || edit.status) }, "PATCH");
      setEdit(null); setRefreshKey((value) => value + 1); notifyToast(hotfix.updatedCatalogItem, "success");
    } catch (error) { reportError(error, t("common.updateFailed")); } finally { setBusy(false); }
  }

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); clearFeedback(); const form = new FormData(event.currentTarget); setBusy(true);
    try { await professionalMutation(`/api/enterprise/${organizationId}/catalog-categories`, { name: String(form.get("name") || ""), code: String(form.get("code") || "") || undefined, parentCategoryId: String(form.get("parentCategoryId") || "") || null, description: String(form.get("description") || "") || null, sortOrder: Number(form.get("sortOrder") || 0) }); setDialogMode(null); setRefreshKey((value) => value + 1); notifyToast(hotfix.savedCategory, "success"); }
    catch (error) { reportError(error, t("common.createFailed")); } finally { setBusy(false); }
  }

  async function createUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); clearFeedback(); const form = new FormData(event.currentTarget);
    const selectedCategory = String(form.get("unitCategoryChoice") || "");
    const customCategory = String(form.get("unitCategoryCustom") || "").trim();
    const category = selectedCategory === "__NEW__" ? customCategory : selectedCategory;
    if (!category) { reportError(hotfix.unitCategoryRequired, hotfix.unitCategoryRequired); return; }
    setBusy(true);
    try { await professionalMutation(`/api/enterprise/${organizationId}/units-of-measure`, { code: String(form.get("code") || ""), name: String(form.get("name") || ""), symbol: String(form.get("symbol") || "") || null, category, decimalScale: Number(form.get("decimalScale") || 3) }); setDialogMode(null); setUnitCategoryChoice(""); setRefreshKey((value) => value + 1); notifyToast(hotfix.savedUnit, "success"); }
    catch (error) { reportError(error, t("common.createFailed")); } finally { setBusy(false); }
  }

  const exportFilters = { search, itemType: tab === "PRODUCT" || tab === "SERVICE" ? tab : "", status: recordStatus, dateFrom, dateTo };
  const exportColumns: FinanceExportColumn[] = [
    { key: "code", labelFr: "Code", labelEn: "Code", get: row => String(row.code || "") },
    { key: "sku", labelFr: "Référence produit (SKU)", labelEn: "SKU", get: row => String(row.sku || "") },
    { key: "name", labelFr: "Désignation", labelEn: "Name", get: row => String(row.name || "") },
    { key: "type", labelFr: "Type", labelEn: "Type", get: row => professionalErpEnumLabel(locale, "itemType", String(row.itemType || "")) },
    { key: "category", labelFr: "Catégorie", labelEn: "Category", get: row => String((row.category as { name?: string } | null)?.name || "") },
    { key: "sale", labelFr: "Prix de vente", labelEn: "Sale price", get: row => Number(row.indicativeSalePrice || 0) },
    { key: "cost", labelFr: "Coût indicatif", labelEn: "Indicative cost", get: row => Number(row.indicativeCost || 0) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: row => String(row.currency || "") },
    { key: "stock", labelFr: "Suivi de stock", labelEn: "Stock tracking", get: row => row.trackInventory ? (locale === "en" ? "Yes" : "Oui") : (locale === "en" ? "No" : "Non") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: row => professionalErpEnumLabel(locale, "status", String(row.status || "")) },
  ];
  const categoriesView = tab === "CATEGORY";
  const unitsView = tab === "UNIT";
  const registerView = categoriesView || unitsView;
  const viewTotals = collection.extra.viewTotals || {};
  // The server counts every view with the filters of the list: a total is that of the list it opens.
  const viewTotal = (view: string) => knownTotal(collection, viewTotals[view] ?? 0);
  const words = search.trim().toLocaleLowerCase(locale);
  const matches = (record: { name: string; code: string }) => !words || `${record.name} ${record.code}`.toLocaleLowerCase(locale).includes(words);
  const shownCategories = categories.filter(matches);
  const shownUnits = units.filter(matches);
  const views = [{ id: "ALL" as CatalogView, label: t("catalog.all"), count: viewTotal("ALL") }, { id: "PRODUCT" as CatalogView, label: t("catalog.products"), count: viewTotal("PRODUCT") }, { id: "SERVICE" as CatalogView, label: t("catalog.services"), count: viewTotal("SERVICE") }, { id: "CATEGORY" as CatalogView, label: t("catalog.categories"), count: knownTotal(collection, shownCategories.length) }, { id: "UNIT" as CatalogView, label: t("catalog.units"), count: knownTotal(collection, shownUnits.length) }];
  const statusLabel = (value: string) => professionalErpEnumLabel(locale, "status", value);
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(recordStatus && recordStatus !== "INACTIVE" ? [{ key: "status", label: statusLabel(recordStatus), onRemove: () => { setRecordStatus(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || recordStatus || dateFrom || dateTo);
  const openItem = () => { clearFeedback(); setDialogMode("ITEM"); };
  const openCategory = () => { clearFeedback(); setDialogMode("CATEGORY"); };
  // One main action, for what the view shows. The two others stay behind "…".
  const creations = [
    { key: "item", here: !registerView, label: t("catalog.newItem"), onSelect: openItem },
    { key: "category", here: categoriesView, label: t("catalog.newCategory"), onSelect: openCategory },
    { key: "unit", here: unitsView, label: t("catalog.newUnitShort"), onSelect: openUnitDialog },
  ];
  const creation = creations.find((entry) => entry.here)!;
  const menu = canWrite ? [
    { key: "import", label: t("catalog.importMenu"), icon: UploadCloud, onSelect: () => setImportOpen(true) },
    ...creations.filter((entry) => entry !== creation).map((entry) => ({ key: entry.key, label: entry.label, icon: Plus, onSelect: entry.onSelect })),
  ] : [];
  const price = (item: CatalogItem) => item.indicativeSalePrice === null ? t("catalog.priceMissing") : professionalErpMoney(item.indicativeSalePrice, item.currency, locale);
  const noMatch = <EmptyState compact title={t("catalog.noMatch")} description={t("common.noMatchHelp")} />;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("catalog.title")} primaryAction={canWrite ? <Button className="min-w-11" onClick={creation.onSelect}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{creation.label}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={(next) => { replaceAddress((params) => { if (next === "ALL") params.delete("view"); else params.set("view", next); }); setPage(1); }} label={t("catalog.views")} items={views} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("catalog.search")} />}
      controls={registerView ? (menu.length ? <ListTools menu={menu} /> : undefined) : <ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={t("catalog.title")}
        subtitleFr="DTSC Platform · Gestion commerciale & traçabilité" subtitleEn="DTSC Platform · Business operations & traceability"
        endpoint={`/api/enterprise/${organizationId}/catalog`} filters={exportFilters} columns={exportColumns}
        reportFilters={[
          ...(search.trim() ? [{ label: t("common.reportSearch"), value: search.trim() }] : []),
          ...(tab !== "ALL" ? [{ label: t("common.reportView"), value: views.find((view) => view.id === tab)?.label || tab }] : []),
          ...(recordStatus ? [{ label: t("customers.status"), value: statusLabel(recordStatus) }] : []),
          ...(periodLabel ? [{ label: t("common.reportPeriod"), value: periodLabel }] : []),
        ]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        status={recordStatus} onStatusChange={(next) => { setRecordStatus(next); setPage(1); }}
        statuses={[{ id: "", label: t("common.allStatuses") }, { id: "ACTIVE", label: statusLabel("ACTIVE") }, { id: "INACTIVE", label: statusLabel("INACTIVE") }]}
        folded={{
          applied, onReset: () => { setRecordStatus(""); setDateFrom(""); setDateTo(""); setPage(1); }, resultCount: collection.pagination.total, menu,
          quick: <FilterChip active={recordStatus === "INACTIVE"} onSelect={() => { setRecordStatus(recordStatus === "INACTIVE" ? "" : "INACTIVE"); setPage(1); }}>{t("catalog.inactiveOnly")}</FilterChip>,
        }} />} />
    {message && !dialogMode && !edit ? <ProfessionalError message={message} /> : null}
    <ErpDesign2RegisterSection id="catalog-items" hideHeading title={categoriesView ? t("catalog.categories") : unitsView ? t("catalog.unitsOfMeasure") : t("catalog.title")}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : categoriesView ? (shownCategories.length ? <BusinessList ariaLabel={t("catalog.categoriesAria")}>{shownCategories.map((category) => <BusinessListItem key={category.id} title={category.name} meta={category.code} description={category.description || undefined} />)}</BusinessList> : words ? noMatch : <EmptyState compact title={t("catalog.noCategoryTitle")} description={t("catalog.noCategoryHelp")} />)
        : unitsView ? (shownUnits.length ? <BusinessList ariaLabel={t("catalog.unitsAria")}>{shownUnits.map((unit) => <BusinessListItem key={unit.id} title={`${unit.name}${unit.symbol ? ` (${unit.symbol})` : ""}`} meta={`${unit.code} · ${unitCategoryLabel(unit.category, locale)}`} description={t("catalog.precision", { count: unit.decimalScale, suffix: (locale === "en" ? unit.decimalScale === 1 : unit.decimalScale < 2) ? "" : "s" })} />)}</BusinessList> : words ? noMatch : <EmptyState compact title={t("catalog.noUnitTitle")} description={t("catalog.noUnitHelp")} />)
        : collection.items.length ? <BusinessList ariaLabel={t("catalog.itemsAria")}>{collection.items.map((item) => <BusinessListItem key={item.id} title={item.name}
          status={<RegisterStanding amount={item.indicativeSalePrice === null ? undefined : price(item)}>
            {item.indicativeSalePrice === null ? <StatusBadge tone="warning">{t("catalog.priceMissing")}</StatusBadge> : null}
            {item.status !== "ACTIVE" ? <StatusBadge>{statusLabel(item.status)}</StatusBadge> : null}
          </RegisterStanding>}
          meta={[professionalErpEnumLabel(locale, "itemType", item.itemType), item.category?.name, item.unitOfMeasure.name].filter(Boolean).join(" · ")}
          description={[item.code, item.sku, item.trackInventory ? t("catalog.stockTracking") : ""].filter(Boolean).join(" · ")}
          onOpen={() => setDetail(item)} openLabel={t("catalog.open", { name: item.name })} />)}</BusinessList>
        : filtered || tab !== "ALL" ? noMatch : <EmptyState compact title={t("catalog.emptyTitle")} description={t("catalog.emptyHelp")} />}
    </ErpDesign2RegisterSection>
    {registerView ? null : <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />}
    <p className="text-meta text-dtsc-muted">{`${locale === "en" ? definition.descriptionEn : definition.descriptionFr} ${t("catalog.scopeDescription")}`}</p>
    <CommercialDesign2Connections locale={locale} items={[{ module: "INVENTORY_LOGISTICS", labelFr: "Stock et lots", labelEn: "Inventory and batches" }, { module: "SALES_QUOTES_ORDERS", labelFr: "Devis et commandes", labelEn: "Quotes and orders" }, { module: "TELCO_TOPUPS", labelFr: "Télécom", labelEn: "Telecom" }]} />
    <ProfessionalHelp moduleCode="CATALOG" />

    <CatalogImportControls open={importOpen} onClose={() => setImportOpen(false)} organizationId={organizationId} organizationName={organizationName} locale={locale} canWrite={canWrite} units={units} categories={categories} onImported={() => { setPage(1); setRefreshKey((value) => value + 1); }} />
    <CatalogItemDialog open={dialogMode === "ITEM"} title={t("catalog.newItemTitle")} description={t("catalog.newItemDescription")} formId="catalog-create-form" busy={busy} message={message} submitLabel={t("catalog.create")} cancelLabel={t("common.cancel")} onClose={() => setDialogMode(null)} onSubmit={createItem} t={t} hotfix={hotfix} locale={locale} itemTypeItems={itemTypeItems} categories={categories} units={units} currencies={currencies} taxChoices={taxChoices} />
    <CatalogItemDialog open={Boolean(edit)} title={edit ? t("catalog.editNamed", { name: edit.name }) : t("catalog.editItem")} formId="catalog-edit-form" busy={busy} message={message} submitLabel={t("catalog.saveChanges")} cancelLabel={t("common.cancel")} onClose={() => setEdit(null)} onSubmit={updateItem} t={t} hotfix={hotfix} locale={locale} itemTypeItems={itemTypeItems} categories={categories} units={units} currencies={currencies} taxChoices={taxChoices} item={edit} />

    <Dialog open={dialogMode === "CATEGORY"} onClose={() => { if (!busy) setDialogMode(null); }} title={t("catalog.newCategory")} className="max-w-2xl"><form onSubmit={createCategory} className="grid gap-4">{message ? <ProfessionalError message={message} /> : null}<Field label={t("catalog.name")} required><Input name="name" required /></Field><Field label={t("catalog.code")}><Input name="code" /></Field><Field label={t("catalog.parentCategory")}><NativeSelect name="parentCategoryId" items={categories.map((category) => ({ id: category.id, label: category.name }))} /></Field><Field label={t("catalog.description")}><textarea name="description" className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field><Field label={t("catalog.order")}><Input name="sortOrder" type="number" defaultValue="0" /></Field><div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setDialogMode(null)}>{t("common.cancel")}</Button><Button type="submit" disabled={busy}>{busy ? t("common.saving") : t("catalog.create")}</Button></div></form></Dialog>
    <Dialog open={dialogMode === "UNIT"} onClose={() => { if (!busy) setDialogMode(null); }} title={t("catalog.newUnit")} className="max-w-2xl"><form onSubmit={createUnit} className="grid gap-4">{message ? <ProfessionalError message={message} /> : null}<Field label={t("catalog.code")} required><Input name="code" required /></Field><Field label={t("catalog.name")} required><Input name="name" required /></Field><Field label={t("catalog.symbol")}><Input name="symbol" /></Field><Field label={hotfix.selectUnitCategory} help={hotfix.unitCategoryHelp} required><NativeSelect name="unitCategoryChoice" value={unitCategoryChoice} onChange={setUnitCategoryChoice} required items={unitCategoryItems} /></Field>{unitCategoryChoice === "__NEW__" ? <Field label={hotfix.newUnitCategoryLabel} help={hotfix.newUnitCategoryHelp} required><Input name="unitCategoryCustom" required maxLength={50} /></Field> : null}<Field label={t("catalog.decimals")}><Input name="decimalScale" type="number" min="0" max="6" defaultValue="3" /></Field><div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setDialogMode(null)}>{t("common.cancel")}</Button><Button type="submit" disabled={busy}>{busy ? t("common.saving") : t("catalog.create")}</Button></div></form></Dialog>

    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name || t("catalog.detail")} description={detail ? [professionalErpEnumLabel(locale, "itemType", detail.itemType), detail.code].join(" · ") : undefined} className="max-w-3xl"
      footer={detail && canWrite ? <Button variant="outline" onClick={() => openEdit(detail)}><Pencil aria-hidden="true" />{t("catalog.editItem")}</Button> : undefined}>
      {detail ? <div role="group" aria-label={t("catalog.detail")} tabIndex={0} className="grid min-w-0 gap-6 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        <RegisterStanding inRecord amount={price(detail)}><StatusBadge tone={detail.status === "ACTIVE" ? "success" : "neutral"}>{statusLabel(detail.status)}</StatusBadge></RegisterStanding>
        <RecordFacts facts={[
          { label: t("catalog.costDetail"), value: professionalErpMoney(detail.indicativeCost, detail.currency, locale) },
          { label: t("catalog.tax"), value: detail.taxable ? `${t("catalog.taxableValue")}${detail.taxCode ? ` · ${detail.taxCode}` : ""}` : t("catalog.notTaxable") },
          { label: t("catalog.category"), value: detail.category?.name || t("catalog.noCategory") },
          { label: t("catalog.unit"), value: detail.unitOfMeasure.name },
          { label: t("catalog.sku"), value: detail.sku || t("common.notProvided") },
          { label: t("catalog.availability"), value: detail.trackInventory ? t("catalog.stockActive") : t("catalog.noStock") },
          ...(detail.description ? [{ label: t("catalog.description"), value: <span className="whitespace-pre-wrap">{detail.description}</span> }] : []),
        ]} />
        <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("catalog.priceHistory")}</h3>{detail.prices.length ? <BusinessList ariaLabel={t("catalog.priceHistoryAria")}>{detail.prices.map((entry) => <BusinessListItem key={entry.id} title={professionalErpMoney(entry.amount, entry.currency, locale)} status={<StatusBadge tone={entry.status === "ACTIVE" ? "success" : "neutral"}>{entry.status === "ACTIVE" ? t("catalog.current") : t("catalog.history")}</StatusBadge>} meta={`${professionalErpEnumLabel(locale, "priceType", entry.priceType)} · ${t("catalog.effectiveFrom", { date: professionalErpDate(entry.effectiveFrom, locale) })}${entry.effectiveUntil ? ` · ${t("catalog.effectiveUntil", { date: professionalErpDate(entry.effectiveUntil, locale) })}` : ""}`} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("catalog.noHistoryHelp")}</p>}</section>
        {detail.trackInventory ? <CatalogUnitConversionPanel key={`${organizationId}:${detail.id}`} organizationId={organizationId} catalogItemId={detail.id} locale={locale} /> : null}
      </div> : null}
    </Dialog>
  </ModuleWorkspace>;
}

function CatalogItemDialog({ open, title, description, formId, busy, message, submitLabel, cancelLabel, onClose, onSubmit, t, hotfix, locale, itemTypeItems, categories, units, currencies, taxChoices, item }: { open: boolean; title: string; description?: string; formId: string; busy: boolean; message: string; submitLabel: string; cancelLabel: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; t: (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => string; hotfix: ReturnType<typeof commercialHotfixCopy>; locale: "fr" | "en"; itemTypeItems: Array<{ id: string; label: string }>; categories: Category[]; units: Unit[]; currencies: Array<{ id: string; label: string }>; taxChoices: Array<{ id: string; label: string }>; item?: CatalogItem | null }) {
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} title={title} description={description} className="h-[94dvh] max-w-5xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={onClose}>{cancelLabel}</Button><Button type="submit" form={formId} disabled={busy}>{busy ? t("common.saving") : submitLabel}</Button></>}>
    <form id={formId} onSubmit={onSubmit} className="grid gap-6 p-4 sm:p-5">
      {message ? <ProfessionalError message={message} /> : null}
      <ProfessionalFormSection title={t("catalog.generalInfo")}>
        <Field label={t("catalog.name")} required><Input name="name" required defaultValue={item?.name || ""} /></Field>
        <Field label={t("catalog.type")} required><NativeSelect name="itemType" defaultValue={item?.itemType || "PRODUCT"} required items={itemTypeItems} /></Field>
        <Field label={t("catalog.sku")}><Input name="sku" defaultValue={item?.sku || ""} /></Field>
        <Field label={t("catalog.description")}><textarea name="description" rows={3} defaultValue={item?.description || ""} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("catalog.classification")}>
        <Field label={t("catalog.category")}><NativeSelect name="categoryId" defaultValue={item?.category?.id || ""} items={[{ id: "", label: t("catalog.noCategory") }, ...categories.map((category) => ({ id: category.id, label: category.name }))]} /></Field>
        <Field label={t("catalog.unitOfMeasure")} required><NativeSelect name="unitOfMeasureId" defaultValue={item?.unitOfMeasure.id || ""} required items={units.map((unit) => ({ id: unit.id, label: `${unit.name}${unit.symbol ? ` (${unit.symbol})` : ""}` }))} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("catalog.pricing")}>
        <Field label={t("catalog.salePrice")}><Input name="indicativeSalePrice" type="number" min="0" step="0.01" defaultValue={item?.indicativeSalePrice != null ? String(item.indicativeSalePrice) : ""} /></Field>
        <Field label={t("catalog.purchaseCost")}><Input name="indicativeCost" type="number" min="0" step="0.01" defaultValue={item?.indicativeCost != null ? String(item.indicativeCost) : ""} /></Field>
        <Field label={t("catalog.currency")} help={hotfix.currencyConfigurationHelp}><NativeSelect name="currency" defaultValue={item?.currency || currencies[0]?.id || ""} items={currencies} /></Field>
        <Field label={t("catalog.taxCode")} help={hotfix.taxConfigurationHelp}><NativeSelect name="taxCode" defaultValue={item?.taxCode || ""} items={taxChoices} /></Field>
        <Field label={t("catalog.taxable")}><label className="flex min-h-11 items-center gap-2"><input name="taxable" type="checkbox" defaultChecked={item?.taxable || false} />{t("catalog.taxable")}</label></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={locale === "fr" ? "Nature du produit" : "Product properties"}>
        <Field label={t("catalog.trackInventory")}><label className="flex min-h-11 items-center gap-2"><input name="trackInventory" type="checkbox" defaultChecked={item?.trackInventory || false} />{t("catalog.trackInventory")}</label></Field>
        <p className="col-span-full text-meta text-dtsc-muted">{locale === "fr" ? "Les seuils, les réapprovisionnements, la traçabilité des lots, les dates de péremption et les quantités se gèrent dans Inventaire & Logistique. Un produit peut être déclaré stockable ici, mais aucun stock n'est créé depuis le catalogue." : "Manage reorder levels, batch traceability, expiry dates and quantities in Inventory & Logistics. Mark a product as stock-tracked here; catalog changes never create stock."}</p>
        {item ? <Field label={t("customers.status")}><NativeSelect name="status" defaultValue={item.status} items={[{ id: "ACTIVE", label: professionalErpEnumLabel(locale, "status", "ACTIVE") }, { id: "INACTIVE", label: professionalErpEnumLabel(locale, "status", "INACTIVE") }]} /></Field> : null}
      </ProfessionalFormSection>
    </form>
  </Dialog>;
}

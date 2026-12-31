"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PackageCheck, Pencil, Plus, Tags, UserPlus } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { assetActions, incidentActions, workActions } from "@/components/enterprise/professional/asset-acts";
import { AssetForm, CategoriesDialog, HandoverForm, IncidentForm, WorkForm } from "@/components/enterprise/professional/asset-forms";
import { ASSET_STATUSES, AssetItemStanding, AssetStanding, assetText, conditionLabel, holderName, NO_ASSET_LOOKUPS, statusLabel, WORK_STATUSES, WORK_TYPES, workDay, type AssetItem, type AssetLookups, type AssetRecord, type AssetRow, type Incident, type ListedWork, type Work } from "@/components/enterprise/professional/asset-parts";
import { AssetItemDialog, AssetRecordDialog } from "@/components/enterprise/professional/asset-record";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, ProfessionalTabs, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { useAddress } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { inventoryQuantityExportValue as exactDecimalExportValue } from "@/lib/enterprise/inventory/quantity-display";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Form = { kind: "asset"; editing?: AssetRecord } | { kind: "handover"; returning: boolean } | { kind: "work"; editing?: Work; repairs?: Incident; asset?: ListedWork["asset"] } | { kind: "incident"; editing?: Incident } | { kind: "categories" };
/** The links of a notification, of an employee file and of the other modules each name one record in their own way. */
const LINKS = { EnterpriseAsset: ["asset", "assetId"], EnterpriseAssetMaintenance: ["maintenance"], EnterpriseAssetIncident: ["incident"] } as const;
const ID = /^[A-Za-z0-9_-]{1,191}$/;

/** The assets, or the works on all of them; then one asset with everything about it, and one dialog at a time that comes back to it. */
export function EnterpriseAssetsMaintenanceWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const base = `/api/enterprise/${organizationId}`;
  const [address, changeAddress] = useAddress();
  const works = address.get("tab") === "MAINTENANCE";
  const [refreshKey, setRefreshKey] = useState(0);
  const [rights, setRights] = useState({ canWrite: false, canManage: false });
  const [lookups, setLookups] = useState<AssetLookups>(NO_ASSET_LOOKUPS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [workType, setWorkType] = useState("");
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [asset, setAsset] = useState<AssetRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [shown, setShown] = useState<AssetItem | null>(null);
  const [listed, setListed] = useState<ListedWork | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const request = useRef(0);
  useToastMessage(message, "error");

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<AssetLookups>>(`${base}/projects-assets-lookups?module=ASSETS_MAINTENANCE`)
      .then((body) => { if (active) { setLookups({ ...NO_ASSET_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : assetText(locale)("assets.selectorsUnavailable")); });
    return () => { active = false; };
  }, [base, locale, refreshKey]);

  const read = useCallback(async (id: string) => {
    const mine = ++request.current;
    setRecordError("");
    try {
      const body = await professionalRequest<{ asset: AssetRecord }>(`${base}/assets/${encodeURIComponent(id)}/overview`);
      if (mine !== request.current) return null;
      setAsset(body.asset);
      return body.asset;
    } catch (issue) {
      if (mine === request.current) setRecordError(issue instanceof Error ? issue.message : assetText(locale)("assets.openFailed"));
      return null;
    }
  }, [base, locale]);
  const open = useCallback((id: string, name = "") => { setAsset(null); setShown(null); setListed(null); setOpened({ id, name }); return read(id); }, [read]);

  // A link names the asset, or one of its works or issues: that one opens over its asset, which the server finds.
  const kind = (Object.keys(LINKS) as Array<keyof typeof LINKS>).find((entity) => LINKS[entity].some((name) => address.get(name)) || (address.get("entityType") === entity && address.get("recordId")));
  const linked = kind ? LINKS[kind].map((name) => address.get(name)).find(Boolean) || address.get("recordId") || "" : "";
  useEffect(() => {
    if (!kind || !ID.test(linked)) return;
    let active = true;
    void (async () => {
      let assetId = linked;
      if (kind !== "EnterpriseAsset") {
        const found = await professionalRequest<{ items: Array<{ id: string }> }>(`${base}/assets?${new URLSearchParams({ holds: linked, page: "1", pageSize: "5" })}`).catch(() => null);
        assetId = found?.items[0]?.id || "";
      }
      if (!active) return;
      const record = assetId ? await open(assetId) : null;
      if (!active) return;
      if (!record) { setOpened(null); setMessage(""); setMessage(assetText(locale)("common.recordUnavailable")); return; }
      const work = record.maintenanceRecords.find((item) => item.id === linked);
      const incident = record.incidents.find((item) => item.id === linked);
      if (work) setShown({ kind: "MAINTENANCE", item: work }); else if (incident) setShown({ kind: "INCIDENT", item: incident });
    })();
    return () => { active = false; };
  }, [base, kind, linked, locale, open]);

  const forget = () => { if (kind) changeAddress((params) => ["asset", "assetId", "maintenance", "incident", "recordId", "entityType", "section"].forEach((name) => params.delete(name))); };
  const close = () => { request.current++; setOpened(null); setAsset(null); setShown(null); forget(); };
  const changed = () => { setRefreshKey((value) => value + 1); if (opened) void read(opened.id); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = asset; then(); setOpened(current); setAsset(record); setShown(null); setListed(null); };
  const start = (next: ProjectAct) => over(() => setAct(next))();
  const edit = (next: Form) => over(() => setForm(next));

  const actionsFor = (entry: AssetItem): BusinessContextAction[] => !asset ? [] : [
    ...(entry.kind === "MAINTENANCE" ? workActions(locale, base, entry.item, asset, start) : incidentActions(locale, base, entry.item, asset.name, start, edit({ kind: "work", repairs: entry.item }))),
    ...(entry.item.canEdit ? [{ id: "edit", label: t("as.edit"), icon: Pencil, onSelect: edit(entry.kind === "MAINTENANCE" ? { kind: "work", editing: entry.item } : { kind: "incident", editing: entry.item }) }] : []),
  ];
  const listedActions = (work: ListedWork): BusinessContextAction[] => [
    ...workActions(locale, base, work, work.asset, start),
    ...(work.canEdit ? [{ id: "edit", label: t("as.edit"), icon: Pencil, onSelect: edit({ kind: "work", editing: work, asset: work.asset }) }] : []),
  ];
  const recordActions: BusinessContextAction[] = asset ? [
    ...(asset.canReturn ? [{ id: "return", label: t("assets.returnAsset"), icon: PackageCheck, onSelect: edit({ kind: "handover", returning: true }) }] : []),
    ...(asset.canAssign ? [{ id: "assign", label: t("assets.assign"), icon: UserPlus, onSelect: edit({ kind: "handover", returning: false }) }] : []),
    ...(asset.canEdit ? [{ id: "edit", label: t("as.edit"), icon: Pencil, onSelect: edit({ kind: "asset", editing: asset }) }] : []),
    ...assetActions(locale, base, asset, start),
  ] : [];
  const next = ["return", "assign", "restore", "edit"].find((id) => recordActions.some((action) => action.id === id));

  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "code", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.code || "") },
    { key: "name", labelFr: "Actif", labelEn: "Asset", get: (row) => String(row.name || "") },
    { key: "category", labelFr: "Catégorie", labelEn: "Category", get: (row) => (row.category as { name?: string } | null)?.name || "" },
    { key: "serial", labelFr: "Numéro de série", labelEn: "Serial number", get: (row) => String(row.serialNumber || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => statusLabel(locale, String(row.status || "")) },
    { key: "condition", labelFr: "État", labelEn: "Condition", get: (row) => conditionLabel(locale, String(row.condition || "")) },
    { key: "holder", labelFr: "Détenu par", labelEn: "Held by", get: (row) => row.holder ? holderName(locale, row.holder as NonNullable<AssetRow["holder"]>) : "" },
    { key: "return", labelFr: "Retour attendu", labelEn: "Expected back", get: (row) => String((row.holder as AssetRow["holder"])?.expectedReturnAt || "").slice(0, 10) },
    { key: "site", labelFr: "Site", labelEn: "Site", get: (row) => (row.site as { name?: string } | null)?.name || "" },
    { key: "value", labelFr: "Valeur indicative", labelEn: "Indicative value", get: (row) => exactDecimalExportValue(String(row.indicativeValue ?? "")) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "incidents", labelFr: "Incidents ouverts", labelEn: "Open issues", get: (row) => Number(row.openIncidents || 0) },
  ], [locale]);
  const workColumns = useMemo<FinanceExportColumn[]>(() => [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "title", labelFr: "Maintenance", labelEn: "Maintenance", get: (row) => String(row.title || "") },
    { key: "asset", labelFr: "Actif", labelEn: "Asset", get: (row) => (row.asset as { name?: string } | null)?.name || "" },
    { key: "assetCode", labelFr: "Référence de l’actif", labelEn: "Asset reference", get: (row) => (row.asset as { code?: string } | null)?.code || "" },
    { key: "type", labelFr: "Type", labelEn: "Type", get: (row) => professionalErpEnumLabel(locale, "maintenanceType", String(row.maintenanceType || "")) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => statusLabel(locale, String(row.status || "")) },
    { key: "due", labelFr: "Échéance", labelEn: "Due date", get: (row) => String(row.dueAt || "").slice(0, 10) },
    { key: "done", labelFr: "Terminée le", labelEn: "Completed on", get: (row) => String(row.completedAt || "").slice(0, 10) },
    { key: "owner", labelFr: "Responsable", labelEn: "In charge", get: (row) => String(row.responsibleName || "") },
    { key: "cost", labelFr: "Coût", labelEn: "Cost", get: (row) => exactDecimalExportValue(String(row.indicativeCost ?? "")) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
  ], [locale]);
  const category = lookups.assetCategories.find((item) => item.id === categoryId);
  const site = lookups.sites.find((item) => item.id === siteId);
  const applied = [
    ...(category ? [{ key: "category", label: category.name, onRemove: () => setCategoryId("") }] : []),
    ...(site ? [{ key: "site", label: site.name, onRemove: () => setSiteId("") }] : []),
  ];
  const workTypeLabel = (id: string) => professionalErpEnumLabel(locale, "maintenanceType", id);
  const onRead = useCallback((_: Record<string, unknown>, given: { canWrite: boolean; canManage: boolean }) => setRights((held) => held.canWrite === given.canWrite && held.canManage === given.canManage ? held : given), []);
  const dialog = Boolean(form || act);
  const common = { organizationId, lookups, onClose: () => setForm(null), onChanged: changed };
  const statuses = (codes: string[]) => codes.map((id) => ({ id, label: statusLabel(locale, id) }));

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={rights.canWrite ? <Button className="min-w-11" aria-label={t("assets.newAsset")} onClick={() => setForm({ kind: "asset" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("assets.newAsset")} /></Button> : undefined} />
    <ProfessionalTabs value={works ? "MAINTENANCE" : "ASSETS"} onChange={(id) => changeAddress((params) => { if (id === "MAINTENANCE") params.set("tab", id); else params.delete("tab"); })} items={[{ id: "ASSETS", label: t("as.tab.assets") }, { id: "MAINTENANCE", label: t("as.tab.maintenance") }]} label={t("as.views")} />
    {error ? <ProfessionalError message={error} /> : null}
    {works ? <HrRegister<ListedWork> key="works" kind={{ id: "asset-maintenance", columns: workColumns }} endpoint={`${base}/asset-maintenance`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("as.tab.maintenance")} searchLabel={t("as.searchWork")} onRead={onRead} scopes={[{ id: "LATE", label: t("pj.late") }, { id: "MINE", label: t("pj.mine") }]} statuses={statuses(WORK_STATUSES)} quick={["LATE", "MINE", "PLANNED"]}
      narrowed={{ params: { maintenanceType: workType }, applied: workType ? [{ key: "type", label: workTypeLabel(workType), onRemove: () => setWorkType("") }] : [],
        fields: <Field label={t("assets.maintenanceType")} help=""><NativeSelect value={workType} onChange={setWorkType} items={[{ id: "", label: t("as.allKinds") }, ...WORK_TYPES.map((id) => ({ id, label: workTypeLabel(id) }))]} /></Field> }}
      empty={{ title: t("as.none.works"), description: t("as.none.worksHelp") }}
      item={(work) => { const actions = listedActions(work); return <BusinessListItem key={work.id} title={work.title} status={<AssetItemStanding entry={{ kind: "MAINTENANCE", item: work }} locale={locale} />} meta={[work.asset.name, workDay(locale, work)].join(" · ")} description={[workTypeLabel(work.maintenanceType), work.responsibleName, work.asset.site?.name, work.reference].filter(Boolean).join(" · ")}
        onOpen={() => setListed(work)} openLabel={t("as.openItem", { name: work.title })} actions={actions.length ? <ContextActions label={t("tm.actionsFor", { name: work.title })} actions={actions} /> : undefined} />; }} />
      : <HrRegister<AssetRow> key="assets" kind={{ id: "assets", columns }} endpoint={`${base}/assets`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
        title={t("assets.register")} searchLabel={t("assets.search")} onRead={onRead} scopes={[{ id: "TO_RECOVER", label: t("as.toRecover") }, { id: "MAINTENANCE_LATE", label: t("as.maintenanceLate") }]} statuses={statuses(ASSET_STATUSES)} quick={["TO_RECOVER", "MAINTENANCE_LATE", "OUT_OF_SERVICE"]}
        menu={rights.canManage ? [{ id: "categories", label: t("as.categories"), icon: Tags, onSelect: () => setForm({ kind: "categories" }) }] : undefined}
        narrowed={{ params: { categoryId, siteId }, applied, fields: <>
          <Field label={t("assets.category")} help=""><NativeSelect value={categoryId} onChange={setCategoryId} items={[{ id: "", label: t("as.allCategories") }, ...lookups.assetCategories.map((item) => ({ id: item.id, label: item.name }))]} /></Field>
          <Field label={t("assets.site")} help=""><NativeSelect value={siteId} onChange={setSiteId} items={[{ id: "", label: t("as.allSites") }, ...lookups.sites.map((item) => ({ id: item.id, label: item.name }))]} /></Field>
        </> }}
        empty={{ title: t("assets.noAsset"), description: t("as.none.assets") }}
        item={(row) => <BusinessListItem key={row.id} title={row.name} status={<AssetStanding asset={row} locale={locale} />}
          meta={[row.holder ? t("as.with", { name: holderName(locale, row.holder) }) : "", row.site?.name || "", row.openIncidents ? t(row.openIncidents === 1 ? "as.oneIncident" : "as.incidents", { count: row.openIncidents }) : ""].filter(Boolean).join(" · ") || t("assets.noSite")}
          description={[row.category?.name, row.code, row.nextMaintenance?.dueAt ? t("as.nextOn", { title: row.nextMaintenance.title, date: professionalErpDate(row.nextMaintenance.dueAt, locale) }) : ""].filter(Boolean).join(" · ")} onOpen={() => void open(row.id, row.name)} openLabel={t("as.openItem", { name: row.name })} />} />}
    <ProfessionalHelp moduleCode="ASSETS_MAINTENANCE" />

    <AssetRecordDialog organizationId={organizationId} asset={asset} loadingName={opened?.name || t("as.history.asset")} error={recordError} open={Boolean(opened) && !dialog && !shown} actions={recordActions} next={next}
      actionsFor={actionsFor} onOpenItem={setShown} onAdd={(type) => setForm(type === "MAINTENANCE" ? { kind: "work" } : { kind: "incident" })} onClose={close} />
    <AssetItemDialog entry={shown} open={!dialog} actions={shown ? actionsFor(shown) : []} onClose={() => { setShown(null); forget(); }} />
    <AssetItemDialog entry={listed ? { kind: "MAINTENANCE", item: listed } : null} open={!dialog && !opened} asset={listed?.asset} onAsset={() => { if (listed) void open(listed.asset.id, listed.asset.name); }} actions={listed ? listedActions(listed) : []} onClose={() => setListed(null)} />
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {form?.kind === "asset" ? <AssetForm {...common} asset={form.editing} onCreated={(id) => void open(id)} /> : null}
    {form?.kind === "categories" ? <CategoriesDialog organizationId={organizationId} onClose={() => setForm(null)} onChanged={changed} /> : null}
    {form?.kind === "handover" && asset ? <HandoverForm {...common} asset={asset} returning={form.returning} /> : null}
    {form?.kind === "work" && (form.asset || asset) ? <WorkForm {...common} asset={(form.asset || asset)!} work={form.editing} repairs={form.repairs} /> : null}
    {form?.kind === "incident" && asset ? <IncidentForm {...common} asset={asset} incident={form.editing} /> : null}
  </ModuleWorkspace>;
}

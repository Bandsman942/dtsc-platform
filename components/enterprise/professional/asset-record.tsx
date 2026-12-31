"use client";

import Link from "next/link";
import { FileWarning, Plus, Wrench } from "lucide-react";
import { AssetItemStanding, AssetStanding, assetText, closingWords, conditionLabel, holderName, incidentType, retireReason, statusLabel, workDay, type AssetItem, type AssetRecord, type Assignment } from "@/components/enterprise/professional/asset-parts";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { ReasonNote } from "@/components/enterprise/professional/project-parts";
import { RecordHistory, RecordSection, RecordWords, type RecordChange, type RecordEvent } from "@/components/enterprise/professional/record-sections";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { localToday } from "@/components/enterprise/professional/time-parts";
import { ActionMenu } from "@/components/ui/action-menu";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { MAINTENANCE_OPEN } from "@/lib/enterprise/projects-assets/asset-rules";

const LINK = "font-semibold text-dtsc-blue underline-offset-4 hover:underline";

/** One asset: who has it, where it is, then its works, its issues, everyone who held it, and its history. */
export function AssetRecordDialog({ organizationId, asset, loadingName, error, open, actions, next, actionsFor, onOpenItem, onAdd, onClose }: {
  organizationId: string; asset: AssetRecord | null; loadingName: string; error: string; open: boolean; actions: BusinessContextAction[]; next?: string;
  actionsFor: (entry: AssetItem) => BusinessContextAction[]; onOpenItem: (entry: AssetItem) => void; onAdd: (kind: AssetItem["kind"]) => void; onClose: () => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const date = (value: string) => professionalErpDate(value, locale);
  const over = asset?.warrantyEndsAt && asset.warrantyEndsAt.slice(0, 10) < localToday();
  const lines = (entries: AssetItem[], label: string, empty: string) => entries.length
    ? <BusinessList ariaLabel={label}>{entries.map((entry) => { const possible = actionsFor(entry); return <BusinessListItem key={entry.item.id} title={entry.item.title} status={<AssetItemStanding entry={entry} locale={locale} />} meta={itemMeta(locale, entry)} onOpen={() => onOpenItem(entry)} openLabel={t("as.openItem", { name: entry.item.title })} actions={possible.length ? <ContextActions label={t("tm.actionsFor", { name: entry.item.title })} actions={possible} /> : undefined} />; })}</BusinessList>
    : <p className="text-meta text-dtsc-muted">{empty}</p>;
  // What is still to do stays at the top.
  const works = asset ? [...asset.maintenanceRecords].sort((left, right) => Number(MAINTENANCE_OPEN.includes(right.status)) - Number(MAINTENANCE_OPEN.includes(left.status))) : [];
  const issues = asset ? [...asset.incidents].sort((left, right) => Number(right.status === "OPEN") - Number(left.status === "OPEN")) : [];
  const add = asset ? [
    ...(asset.canEdit ? [{ key: "work", label: t("assets.planMaintenance"), icon: Wrench, onSelect: () => onAdd("MAINTENANCE") }] : []),
    ...(asset.canReport ? [{ key: "incident", label: t("assets.reportIncident"), icon: FileWarning, onSelect: () => onAdd("INCIDENT") }] : []),
  ] : [];
  return <FinanceRecordDialog open={open} wide locale={locale} title={asset?.name || loadingName} description={asset ? [asset.category?.name, asset.code].filter(Boolean).join(" · ") : undefined} actions={asset ? actions : []} next={next} busy={false} error={error} onClose={onClose}>
    {!asset ? error ? null : <ProfessionalLoading /> : <>
      <AssetStanding asset={{ status: asset.status, holder: asset.holder, maintenanceLate: asset.maintenanceRecords.some((work) => work.late) }} locale={locale} inRecord />
      {asset.retired ? <ReasonNote title={t("as.left", { date: date(asset.retired.at), reason: retireReason(locale, asset.retired.reason) })}>{asset.retired.comment || ""}</ReasonNote> : null}
      <RecordFacts facts={[
        ...(asset.retired ? [] : [{ label: t("as.holder"), value: asset.holder ? t("as.since", { name: holderName(locale, asset.holder), date: date(asset.holder.assignedAt) }) : t("as.nobody") }]),
        ...(asset.holder?.expectedReturnAt ? [{ label: t("as.returnBy"), value: date(asset.holder.expectedReturnAt) }] : []),
        { label: t("as.place"), value: [asset.site?.name, asset.storageLocation?.name].filter(Boolean).join(" · ") || t("assets.noSite") },
        { label: t("assets.condition"), value: conditionLabel(locale, asset.condition) },
        ...(asset.serialNumber ? [{ label: t("assets.serialNumber"), value: asset.serialNumber }] : []),
        ...(asset.warrantyEndsAt ? [{ label: t("as.warranty"), value: t(over ? "as.warrantyOver" : "as.warrantyUntil", { date: date(asset.warrantyEndsAt) }) }] : []),
        ...(asset.acquisitionDate ? [{ label: t("assets.acquisitionDate"), value: date(asset.acquisitionDate) }] : []),
        ...(asset.indicativeValue != null ? [{ label: t("assets.indicativeValue"), value: asset.currency ? professionalErpMoney(asset.indicativeValue, asset.currency, locale) : String(asset.indicativeValue) }] : []),
        ...(asset.supplierName ? [{ label: t("assets.supplier"), value: asset.supplierName }] : []),
        ...(asset.purchase && asset.purchaseId ? [{ label: t("as.purchase"), value: <Link href={`/enterprise-modules/SUPPLIERS_PURCHASES?purchase=${encodeURIComponent(asset.purchaseId)}`} className={LINK}>{asset.purchase.title} · {asset.purchase.reference}</Link> }]
          : asset.sourceHidden ? [{ label: t("as.purchase"), value: t("as.hidden") }] : []),
        ...(asset.accounts ? [{ label: t("as.accounts"), value: <AccountsState accounts={asset.accounts} /> }] : []),
      ]} />
      {asset.description ? <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{asset.description}</p> : null}
      {asset.notes ? <RecordWords title={t("assets.notes")}>{asset.notes}</RecordWords> : null}
      {add.length ? <ActionMenu label={t("as.add")} align="left" triggerClassName="inline-flex min-h-11 w-fit items-center gap-2 rounded-control border border-dtsc-border bg-dtsc-surface px-4 text-body font-semibold text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" trigger={<><Plus className="size-4" aria-hidden="true" />{t("as.add")}</>} items={add} /> : null}
      <RecordSection title={t("assets.incidents")} count={issues.length}>{lines(issues.map((item) => ({ kind: "INCIDENT", item })), t("assets.incidentsAria"), t("as.none.incidents"))}</RecordSection>
      <RecordSection title={t("assets.maintenances")} count={works.length}>{lines(works.map((item) => ({ kind: "MAINTENANCE", item })), t("assets.maintenancesAria"), t("as.none.maintenance"))}</RecordSection>
      <RecordSection title={t("assets.assignments")} count={asset.assignments.length}>
        {asset.assignments.length ? <BusinessList ariaLabel={t("assets.assignmentsAria")}>{asset.assignments.map((item) => <BusinessListItem key={item.id} title={holderName(locale, item)} meta={assignmentMeta(locale, item)} description={item.notes || undefined} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("as.none.assignments")}</p>}
      </RecordSection>
      <AssetHistory key={`${asset.id}:${asset.revision}`} organizationId={organizationId} assetId={asset.id} />
    </>}
  </FinanceRecordDialog>;
}
function AccountsState({ accounts }: { accounts: NonNullable<AssetRecord["accounts"]> }) {
  const t = assetText(useProfessionalErpLocale());
  const label = t(accounts.status === "DISPOSED" ? "as.accountsSold" : "as.accountsActive");
  return accounts.profileId ? <Link href={`/enterprise-modules/FINANCE_ASSETS?recordId=${encodeURIComponent(accounts.profileId)}&entityType=EnterpriseAssetAccountingProfile`} className={LINK}>{label}</Link> : <>{label}</>;
}
function assignmentMeta(locale: ProfessionalErpLocale, item: Assignment) {
  const days = [item.assignedAt, item.returnedAt].flatMap((value) => value ? [professionalErpDate(value, locale)] : []).join(" → ");
  return [statusLabel(locale, item.status === "ACTIVE" ? "IN_PROGRESS" : item.status), days, [item.initialCondition, item.returnCondition].flatMap((value) => value ? [conditionLabel(locale, value)] : []).join(" → ")].filter(Boolean).join(" · ");
}
export function itemMeta(locale: ProfessionalErpLocale, entry: AssetItem) {
  if (entry.kind === "MAINTENANCE") return [professionalErpEnumLabel(locale, "maintenanceType", entry.item.maintenanceType), workDay(locale, entry.item), entry.item.responsibleName].filter(Boolean).join(" · ");
  return [incidentType(locale, entry.item.incidentType), professionalErpDate(entry.item.occurredAt || entry.item.reportedAt, locale), entry.item.responsibleName].filter(Boolean).join(" · ");
}

/** One work or one issue, in full. `onAsset`: when it is read outside its asset. */
export function AssetItemDialog({ entry, open, asset, onAsset, actions, onClose }: { entry: AssetItem | null; open: boolean; asset?: { name: string } | null; onAsset?: () => void; actions: BusinessContextAction[]; onClose: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  const date = (value: string) => professionalErpDate(value, locale);
  const next = ["complete", "resolve", "reopen"].find((id) => actions.some((action) => action.id === id));
  const work = entry?.kind === "MAINTENANCE" ? entry.item : null;
  const incident = entry?.kind === "INCIDENT" ? entry.item : null;
  const ended = closingWords(locale, work?.cancellationReason ?? incident?.resolution ?? null);
  return <FinanceRecordDialog open={open && Boolean(entry)} locale={locale} title={entry?.item.title || ""} description={entry ? `${t(work ? "as.history.work" : "as.history.incident")} · ${entry.item.reference}` : undefined} actions={actions} next={next} busy={false} error="" onClose={onClose}>
    {entry ? <>
      <AssetItemStanding entry={entry} locale={locale} inRecord />
      {ended ? <ReasonNote title={t(work ? "assets.cancelReason" : "as.solution")}>{ended}</ReasonNote> : null}
      <RecordFacts facts={[
        ...(asset ? [{ label: t("as.history.asset"), value: onAsset ? <button type="button" onClick={onAsset} className={`${LINK} min-h-11 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus`}>{asset.name}</button> : asset.name }] : []),
        ...(work ? [
          { label: t("assets.maintenanceType"), value: professionalErpEnumLabel(locale, "maintenanceType", work.maintenanceType) },
          { label: t("assets.priority"), value: professionalErpEnumLabel(locale, "priority", work.priority) },
          ...(work.plannedAt ? [{ label: t("assets.plannedDate"), value: date(work.plannedAt) }] : []),
          { label: t("assets.dueDate"), value: work.dueAt ? date(work.dueAt) : t("projects.noDueDate") },
          ...(work.completedAt ? [{ label: t("assets.maintenanceCompleted"), value: date(work.completedAt) }] : []),
          ...(work.indicativeCost != null ? [{ label: t(work.status === "COMPLETED" ? "as.finalCost" : "assets.indicativeCost"), value: work.currency ? professionalErpMoney(work.indicativeCost, work.currency, locale) : String(work.indicativeCost) }] : []),
          ...(work.supplierName || work.supplierHidden ? [{ label: t("assets.supplier"), value: work.supplierName || t("as.hidden") }] : []),
          ...(work.incident ? [{ label: t("as.repairOf"), value: work.incident.title }] : []),
        ] : []),
        ...(incident ? [
          { label: t("as.kind"), value: incidentType(locale, incident.incidentType) },
          { label: t("assets.severity"), value: professionalErpEnumLabel(locale, "riskLevel", incident.severity) },
          ...(incident.occurredAt ? [{ label: t("assets.incidentDate"), value: date(incident.occurredAt) }] : []),
          { label: t("as.reportedOn"), value: date(incident.reportedAt) },
          ...(incident.reporterName ? [{ label: t("as.reporter"), value: incident.reporterName }] : []),
          ...(incident.repair ? [{ label: t("as.repairedBy"), value: `${incident.repair.title} · ${statusLabel(locale, incident.repair.status)}` }] : []),
        ] : []),
        { label: t("as.inCharge"), value: entry.item.responsibleName || t("assets.unassigned") },
      ]} />
      {entry.item.description ? <RecordWords title={t(incident ? "as.whatHappened" : "assets.description")}>{entry.item.description}</RecordWords> : null}
      {work?.notes ? <RecordWords title={t("assets.notes")}>{work.notes}</RecordWords> : null}
    </> : null}
  </FinanceRecordDialog>;
}

const FIELDS = {
  code: "assets.reference", name: "assets.name", title: "projects.title", description: "assets.description", categoryId: "assets.category", serialNumber: "assets.serialNumber", siteId: "assets.site", storageLocationId: "assets.location", supplierId: "assets.supplier", purchaseId: "as.purchase",
  acquisitionDate: "assets.acquisitionDate", indicativeValue: "assets.indicativeValue", currency: "assets.currency", condition: "assets.condition", warrantyEndsAt: "as.warranty", notes: "assets.notes", maintenanceType: "assets.maintenanceType", priority: "assets.priority",
  responsibleUserId: "as.inCharge", plannedAt: "assets.plannedDate", dueAt: "assets.dueDate", indicativeCost: "assets.indicativeCost", incidentType: "as.kind", severity: "assets.severity", occurredAt: "assets.incidentDate",
} as const;
/** The former value, when it can be read as it is. A link says only that it changed: its former target may be closed to this person. */
function formerly(locale: ProfessionalErpLocale, { field, from }: RecordChange) {
  if (from == null || from === "") return assetText(locale)("pj.history.empty");
  const value = String(from);
  if (["acquisitionDate", "warrantyEndsAt", "plannedAt", "dueAt", "occurredAt"].includes(field)) return professionalErpDate(value, locale);
  if (field === "condition") return conditionLabel(locale, value);
  if (field === "maintenanceType" || field === "priority") return professionalErpEnumLabel(locale, field, value);
  if (field === "severity") return professionalErpEnumLabel(locale, "riskLevel", value);
  if (field === "incidentType") return incidentType(locale, value);
  return ["code", "name", "title", "description", "serialNumber", "indicativeValue", "indicativeCost", "currency", "notes"].includes(field) ? value : "";
}
const EVENTS = ["ASSIGNED", "RETURNED", "RETIRED", "RESTORED", "CREATED", "UPDATED", "REPORTED", "RESOLVED", "REOPENED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
/** What an event says, from its code: the asset, a work or an issue, then what became of it. */
function happened(locale: ProfessionalErpLocale, entry: RecordEvent) {
  const t = assetText(locale);
  const [, kind, what] = /^ASSET_(?:(MAINTENANCE|INCIDENT)_)?(.+)$/.exec(entry.type) || [];
  const known = EVENTS.find((code) => code === what);
  const reason = entry.type === "ASSET_RETIRED" && entry.reason ? retireReason(locale, entry.reason) : "";
  return { what: `${t(kind === "MAINTENANCE" ? "as.history.work" : kind === "INCIDENT" ? "as.history.incident" : "as.history.asset")} · ${known ? t(`as.history.${known}`) : entry.type}`, comment: [reason, closingWords(locale, entry.comment)].filter(Boolean).join(" · ") || null };
}
function AssetHistory({ organizationId, assetId }: { organizationId: string; assetId: string }) {
  const locale = useProfessionalErpLocale();
  const t = assetText(locale);
  return <RecordHistory endpoint={`/api/enterprise/${organizationId}/assets/${assetId}/history`} say={(entry) => happened(locale, entry)} former={(change) => formerly(locale, change)} field={(name) => { const key = FIELDS[name as keyof typeof FIELDS]; return key ? t(key) : name; }} />;
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, FolderOpen, Link2, Pencil, Plus, Share2, Upload, X } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { EditDocumentForm, LinkDocumentForm, NewDocumentForm, ShareDocumentForm, UploadDocumentForm } from "@/components/enterprise/professional/document-forms";
import { DocumentIcon, DocumentStanding, documentTypeIds, documentTypeLabel, fileWords, linkTargetLabel, localizedChoice, visibilityIds, type DocumentLink, type DocumentPerson, type DocumentRecord, type DocumentRow } from "@/components/enterprise/professional/document-parts";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordHistory, RecordSection, RecordWords } from "@/components/enterprise/professional/record-sections";
import { RecordFacts, useAddress } from "@/components/enterprise/professional/register-parts";
import { departmentColumn, departmentLabel, FormerRecords, useWorkSender, workError, workHistory, workText, type Choice, type FormerRecord } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { moduleCodeForEnterpriseEntity } from "@/lib/enterprise/cross-module/deep-links";
import type { DocumentAction } from "@/lib/enterprise/procurement/document-rules";

type Tab = "ALL" | "MINE" | "SHARED";
type Extra = { lists?: Partial<Record<Tab, number>>; statusTotals?: Record<string, number> };
type Asked = { kind: "upload" | "edit" | "link"; document: DocumentRow } | { kind: "share"; document: DocumentRow; person?: DocumentPerson } | { kind: "new" };
const ICONS: Record<DocumentAction, BusinessContextAction["icon"]> = { OPEN: FolderOpen, UPLOAD: Upload, SHARE: Share2, EDIT: Pencil, LINK: Link2, ARCHIVE: Archive, RESTORE: ArchiveRestore };
const ID = /^[A-Za-z0-9_-]{1,191}$/;
const SOURCE = ["action", "sourceEntityType", "sourceEntityId", "sourceReference", "sourceModule"];

/** The documents of the company that this person may read, theirs, and the ones that were shared with them. */
export function EnterpriseDocumentsWorkspace({ organizationId, organizationName, title, members, departments, canCreate, legacyRecords = [], footer }: { organizationId: string; organizationName: string; title: string; members: Choice[]; departments: Choice[]; canCreate: boolean; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/documents`;
  const [address, changeAddress] = useAddress();
  const tab: Tab = address.get("tab") === "MINE" ? "MINE" : address.get("tab") === "SHARED" ? "SHARED" : "ALL";
  const sourceEntityType = address.get("sourceEntityType") || "";
  const sourceEntityId = address.get("sourceEntityId") || "";
  const requestedAction = address.get("action") || "";
  const sourceReference = address.get("sourceReference") || "";
  // Another module sends here to attach a document to one of its records.
  const source = sourceEntityType && sourceEntityId ? { sourceEntityType, sourceEntityId, sourceModule: address.get("sourceModule") || moduleCodeForEnterpriseEntity(sourceEntityType) || "", reference: sourceReference || t("dc.thisRecord") } : undefined;
  const [refreshKey, setRefreshKey] = useState(0);
  const [lists, setLists] = useState<Extra["lists"]>();
  const [canManage, setCanManage] = useState(false);
  const [type, setType] = useState("");
  const [visibility, setVisibility] = useState("");
  const [owner, setOwner] = useState("");
  const [department, setDepartment] = useState("");
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [recordError, setRecordError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const request = useRef(0);
  useToastMessage(message, "error");

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpened({ id, name });
    if (!keep) setDocument(null);
    setRecordError("");
    try {
      const body = await professionalRequest<{ document: DocumentRecord }>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === request.current) setDocument(body.document);
      return true;
    } catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const changed = useCallback(() => { setRefreshKey((value) => value + 1); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);
  const send = useWorkSender({ endpoint, locale, revisionOf: (body) => (body.document as DocumentRecord | undefined)?.revision, onStale: changed });

  // A notification or another module names one document in the address.
  const linked = address.get("document") || (address.get("entityType") === "EnterpriseDocument" ? address.get("recordId") : "") || "";
  const unavailable = address.get("file") === "unavailable";
  useEffect(() => {
    if (!ID.test(linked)) return;
    void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } else if (unavailable) setRecordError(workText(locale)("dc.fileUnavailable")); });
  }, [linked, locale, open, unavailable]);
  const asksUpload = requestedAction === "upload" && Boolean(source) && canCreate;
  useEffect(() => { if (asksUpload) setAsked({ kind: "new" }); }, [asksUpload]);
  const close = () => { request.current++; setOpened(null); setDocument(null); setError(""); if (linked) changeAddress((params) => ["document", "recordId", "entityType", "file"].forEach((name) => params.delete(name))); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = document; then(); setOpened(current); setDocument(record); };
  const ask = (next: Asked) => over(() => setAsked(next));
  const start = (next: ProjectAct) => over(() => setAct(next));

  /** A window asked for by the tap itself: a phone blocks the ones that come later. The address leads to the file, or back here. */
  const openFile = (id: string, versionId = "") => window.open(`${endpoint}/${encodeURIComponent(id)}/download?${new URLSearchParams({ open: "1", ...(versionId ? { versionId } : {}) })}`, "_blank", "noopener,noreferrer");
  const archive = (archiveTarget: DocumentRow) => start({
    about: archiveTarget.title, title: t("dc.act.ARCHIVE"), consequence: t("dc.told.ARCHIVE"), confirmLabel: t("dc.act.ARCHIVE"), destructive: true, reason: "required", done: t("dc.archived"),
    write: async (data) => { await send(archiveTarget, "", { reason: String(data.get("reason") || "").trim() }, { method: "DELETE" }); close(); },
  });
  const STEPS: Record<DocumentAction, (item: DocumentRow) => () => void> = {
    OPEN: (item) => over(() => openFile(item.id)), UPLOAD: (item) => ask({ kind: "upload", document: item }), SHARE: (item) => ask({ kind: "share", document: item }),
    EDIT: (item) => ask({ kind: "edit", document: item }), LINK: (item) => ask({ kind: "link", document: item }), ARCHIVE: archive,
    RESTORE: (item) => over(() => void save(() => send(item, "", { action: "RESTORE" }), t("dc.restored"), () => {})),
  };
  const actionsOf = (item: DocumentRow): BusinessContextAction[] => item.actions.map((action) => ({
    id: action, label: t(action === "UPLOAD" && !item.currentVersion ? "dc.act.FIRST" : `dc.act.${action}`), icon: ICONS[action], destructive: action === "ARCHIVE", disabled: saving, onSelect: STEPS[action](item),
  }));
  const menuOf = (item: DocumentRow) => item.actions.length ? <ContextActions label={t("actionsFor", { name: item.title })} actions={actionsOf(item)} /> : undefined;
  const recordActions = document ? actionsOf(document) : [];
  const next = ["RESTORE", "OPEN", "UPLOAD"].find((id) => document?.actions.includes(id as DocumentAction));

  const columns = useMemo<FinanceExportColumn[]>(() => { const say = workText(locale); return [
    { key: "title", labelFr: "Titre", labelEn: "Title", get: (row) => String(row.title || "") },
    { key: "type", labelFr: "Type", labelEn: "Type", get: (row) => documentTypeLabel(locale, String(row.documentType || "")) },
    { key: "holder", labelFr: "Responsable", labelEn: "In charge", get: (row) => String(row.holderName || "") },
    { key: "visibility", labelFr: "Qui peut le voir", labelEn: "Who can see it", get: (row) => say(`dc.seen.${row.visibility as "ORGANIZATION"}`) },
    departmentColumn(locale),
    { key: "version", labelFr: "Version", labelEn: "Version", get: (row) => Number(row.currentVersion || 0) },
    { key: "expires", labelFr: "Valable jusqu’au", labelEn: "Valid until", get: (row) => String(row.expiresDay || "") },
    { key: "category", labelFr: "Catégorie", labelEn: "Category", get: (row) => String(row.category || "") },
    { key: "updated", labelFr: "Mis à jour", labelEn: "Updated", get: (row) => String(row.updatedAt || "").slice(0, 10) },
  ]; }, [locale]);
  const nameIn = (choices: Choice[], id: string) => choices.find((choice) => choice.id === id)?.label || "";
  const applied = [
    ...(type ? [{ key: "type", label: documentTypeLabel(locale, type), onRemove: () => setType("") }] : []),
    ...(visibility ? [{ key: "visibility", label: t(`dc.seen.${visibility as "ORGANIZATION"}`), onRemove: () => setVisibility("") }] : []),
    ...(owner ? [{ key: "owner", label: nameIn(members, owner), onRemove: () => setOwner("") }] : []),
    ...(department ? [{ key: "department", label: nameIn(departments, department), onRemove: () => setDepartment("") }] : []),
  ];
  const onRead = useCallback((extra: Partial<Extra>, rights: { canManage: boolean }) => { if (extra.lists) { setLists(extra.lists); setCanManage(rights.canManage); } }, []);
  const tabs = [{ id: "ALL" as const, label: t("dc.all"), count: lists?.ALL }, { id: "MINE" as const, label: t("dc.mine"), count: lists?.MINE }, { id: "SHARED" as const, label: t("dc.shared"), count: lists?.SHARED }];
  const meta = (item: DocumentRow) => [documentTypeLabel(locale, item.documentType), item.holderName].filter(Boolean).join(" · ");
  const more = (item: DocumentRow) => [
    item.expiry?.state === "LATER" && item.expiresDay ? t("dc.until", { date: professionalErpDate(item.expiresDay, locale) }) : "",
    item.visibility !== "ORGANIZATION" && item.sharedWith ? t(item.sharedWith === 1 ? "dc.sharedOne" : "dc.sharedMany", { count: item.sharedWith }) : "", item.currentVersion > 1 ? t("dc.version", { count: item.currentVersion }) : "",
  ].filter(Boolean).join(" · ");
  const closeNew = () => { setAsked(null); if (requestedAction) changeAddress((params) => params.delete("action")); };

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("dc.new")} onClick={() => setAsked({ kind: "new" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("dc.new")} /></Button> : undefined} />
    {source ? <div role="status" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-dtsc-border bg-dtsc-surface p-3">
      <p className="min-w-0 flex-1 basis-60 text-body text-dtsc-ink">{t("dc.attaching", { reference: source.reference })}</p>
      <div className="flex items-center gap-2">{canCreate ? <Button type="button" variant="outline" onClick={() => setAsked({ kind: "new" })}><Upload aria-hidden="true" />{t("dc.attach")}</Button> : null}
        <Button type="button" variant="ghost" size="icon" aria-label={t("dc.attachStop")} onClick={() => changeAddress((params) => SOURCE.forEach((name) => params.delete(name)))}><X aria-hidden="true" /></Button></div>
    </div> : null}
    <ProfessionalTabs value={tab} onChange={(id) => changeAddress((search) => { if (id === "ALL") search.delete("tab"); else search.set("tab", id); })} items={tabs} label={t("views")} />
    <HrRegister<DocumentRow, Extra> key={tab} kind={{ id: "documents", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("dc.register")} searchLabel={t("dc.search")} onRead={onRead} quick={["EXPIRING", "DRAFT"]} statuses={[{ id: "DRAFT", label: t("dc.missing") }]}
      scopes={[{ id: "EXPIRING", label: t("dc.renew") }, ...(canManage ? [{ id: "ARCHIVED", label: t("dc.archives") }] : [])]}
      narrowed={{ params: { list: tab, counts: "1", type, visibility, owner, department }, applied, fields: <>
        <Field label={t("dc.type")} help=""><NativeSelect value={type} onChange={setType} items={[{ id: "", label: t("dc.allTypes") }, ...documentTypeIds.map((id) => localizedChoice(locale, "documents.type", id))]} /></Field>
        <Field label={t("dc.visibility")} help=""><NativeSelect value={visibility} onChange={setVisibility} items={[{ id: "", label: t("dc.anyone") }, ...visibilityIds.map((id) => ({ id, label: t(`dc.seen.${id}`) }))]} /></Field>
        {tab === "MINE" ? null : <Field label={t("dc.holder")} help=""><NativeSelect value={owner} onChange={setOwner} items={[{ id: "", label: t("everyone") }, ...members]} /></Field>}
        <Field label={t("department")} help=""><NativeSelect value={department} onChange={setDepartment} items={[{ id: "", label: t("allDepartments") }, ...departments]} /></Field>
      </> }}
      empty={{ title: t(tab === "SHARED" ? "dc.noneShared" : "dc.none"), description: t(tab === "SHARED" ? "dc.noneSharedHelp" : "dc.noneHelp") }}
      item={(item) => <BusinessListItem key={item.id} title={item.title} leading={<DocumentIcon document={item} />} status={<DocumentStanding document={item} locale={locale} />} meta={meta(item)} description={more(item) || undefined}
        onOpen={() => void open(item.id, item.title)} openLabel={t("open", { name: item.title })} actions={menuOf(item)} />} />
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !asked && !act} wide locale={locale} title={document?.title || opened?.name || t("dc.one")} description={document ? document.file ? [fileWords(locale, document.file), t("dc.version", { count: document.currentVersion })].join(" · ") : documentTypeLabel(locale, document.documentType) : undefined}
      actions={recordActions} next={next} busy={saving} error={recordError || stepError} onClose={close}>
      {!document ? recordError ? null : <ProfessionalLoading /> : <>
        <DocumentStanding document={document} locale={locale} inRecord />
        <RecordFacts facts={[
          { label: t("dc.type"), value: [documentTypeLabel(locale, document.documentType), document.category].filter(Boolean).join(" · ") }, { label: t("dc.holder"), value: document.holderName || t("dc.someone") },
          { label: t("dc.expiry"), value: document.expiresDay ? professionalErpDate(document.expiresDay, locale) : t("dc.noExpiry") },
          { label: t("dc.visibility"), value: document.visibility === "DEPARTMENT" ? departmentLabel(locale, document.department) || t("dc.seen.DEPARTMENT") : t(`dc.seen.${document.visibility as "RESTRICTED"}`) },
          { label: t("dc.addedOn"), value: [professionalErpDate(document.createdAt, locale), document.authorName].filter(Boolean).join(" · ") },
        ]} />
        {document.description ? <RecordWords title={t("description")}>{document.description}</RecordWords> : null}
        {document.people ? <People document={document} people={document.people} busy={saving} onShare={ask({ kind: "share", document })} onLevel={(person) => ask({ kind: "share", document, person })()}
          onRemove={(person) => void save(async () => { try { await professionalMutation(`${endpoint}/${document.id}/access`, { userId: person.userId }, "DELETE"); } catch (issue) { throw workError(locale, issue); } }, t("dc.withdrawn"), () => {})} /> : null}
        {document.links.length || document.actions.includes("LINK") ? <Links links={document.links} busy={saving} onAdd={document.actions.includes("LINK") ? ask({ kind: "link", document }) : undefined}
          onRemove={document.actions.includes("LINK") ? (link) => void save(async () => { try { await professionalMutation(`${endpoint}/${document.id}/links?link=${encodeURIComponent(link.id)}`, {}, "DELETE"); } catch (issue) { throw workError(locale, issue); } }, t("dc.unlinked"), () => {}) : undefined} /> : null}
        {document.versions.length > 1 ? <RecordSection title={t("dc.versions")} count={document.versions.length}>
          <BusinessList ariaLabel={t("dc.versions")}>{document.versions.map((version) => <BusinessListItem key={version.id} title={t("dc.versionOne", { count: version.number })} status={version.current ? <StatusBadge>{t("dc.current")}</StatusBadge> : undefined}
            meta={[professionalErpDate(version.at, locale), version.by, fileWords(locale, version)].filter(Boolean).join(" · ")} description={version.name} {...(document.actions.includes("OPEN") ? { onOpen: () => openFile(document.id, version.id), openLabel: t("dc.openVersion", { count: version.number }) } : {})} />)}</BusinessList>
        </RecordSection> : null}
        <RecordHistory key={`${document.id}:${document.revision}:${document.people?.length ?? ""}`} endpoint={`${endpoint}/${document.id}?part=history`} {...workHistory(locale)} />
      </>}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {asked?.kind === "new" ? <NewDocumentForm endpoint={endpoint} source={source} members={members} departments={departments} onClose={closeNew} onChanged={() => setRefreshKey((value) => value + 1)} onCreated={(id) => void open(id)} /> : null}
    {asked?.kind === "edit" ? <EditDocumentForm document={asked.document} members={members} departments={departments} onClose={() => setAsked(null)} onChanged={changed} send={(body) => send(asked.document, "", body, { method: "PATCH", strict: true })} /> : null}
    {asked?.kind === "upload" ? <UploadDocumentForm endpoint={endpoint} document={asked.document} onClose={() => setAsked(null)} onChanged={changed} /> : null}
    {asked?.kind === "link" ? <LinkDocumentForm endpoint={endpoint} document={asked.document} onClose={() => setAsked(null)} onChanged={changed} /> : null}
    {asked?.kind === "share" ? <ShareDocumentForm endpoint={endpoint} document={asked.document} person={asked.person} members={members} holders={asked.document.holderIds} onClose={() => setAsked(null)} onChanged={changed} /> : null}
  </ModuleWorkspace>;
}

/** Who reads it, and who can change it. Read by whoever decides it. */
function People({ document, people, busy, onShare, onLevel, onRemove }: { document: DocumentRecord; people: DocumentPerson[]; busy: boolean; onShare: () => void; onLevel: (person: DocumentPerson) => void; onRemove: (person: DocumentPerson) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const may = document.actions.includes("SHARE");
  return <RecordSection title={t("dc.people")} count={people.length + 1}>
    <p className="text-meta text-dtsc-muted">{t(`dc.peopleTold.${document.visibility as "RESTRICTED"}`)}</p>
    <BusinessList ariaLabel={t("dc.people")}>
      <BusinessListItem title={document.holderName || t("dc.someone")} meta={t("dc.holderOf")} />
      {people.map((person) => <BusinessListItem key={person.userId} title={person.name || t("dc.someone")} meta={t(`dc.can.${person.level as "READ"}`)}
        actions={may ? <ContextActions label={t("actionsFor", { name: person.name || t("dc.someone") })} actions={[
          { id: "level", label: t("dc.level"), icon: Pencil, disabled: busy, onSelect: () => onLevel(person) }, { id: "remove", label: t("dc.withdraw"), icon: X, destructive: true, disabled: busy, onSelect: () => onRemove(person) },
        ]} /> : undefined} />)}
    </BusinessList>
    {may ? <Button type="button" variant="outline" className="w-fit" disabled={busy} onClick={onShare}><Share2 aria-hidden="true" />{t("dc.act.SHARE")}</Button> : null}
  </RecordSection>;
}

function Links({ links, busy, onAdd, onRemove }: { links: DocumentLink[]; busy: boolean; onAdd?: () => void; onRemove?: (link: DocumentLink) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const name = (link: DocumentLink) => link.title || link.reference || linkTargetLabel(locale, { ...link, status: null });
  return <RecordSection title={t("dc.links")} count={links.length}>
    {links.length ? <BusinessList ariaLabel={t("dc.links")}>{links.map((link) => <BusinessListItem key={link.id} title={name(link)} meta={[localizedChoice(locale, "documents.target", link.type).label, link.title ? link.reference : "", link.date ? professionalErpDate(link.date, locale) : ""].filter(Boolean).join(" · ")} href={link.url || undefined} openLabel={link.url ? t("open", { name: name(link) }) : undefined}
      actions={link.removable && onRemove ? <ContextActions label={t("actionsFor", { name: name(link) })} actions={[{ id: "remove", label: t("remove"), icon: X, destructive: true, disabled: busy, onSelect: () => onRemove(link) }]} /> : undefined} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("dc.noLinks")}</p>}
    {onAdd ? <Button type="button" variant="outline" className="w-fit" disabled={busy} onClick={onAdd}><Link2 aria-hidden="true" />{t("dc.act.LINK")}</Button> : null}
  </RecordSection>;
}

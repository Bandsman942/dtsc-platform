"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { UserPlus } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { DOCUMENT_ACCEPT, documentTypeIds, linkTargetLabel, linkTypeIds, localizedChoice, readLinkChoices, sendFile, visibilityIds, type DocumentPerson, type DocumentRow, type LinkTargetChoice, type LinkTypeId } from "@/components/enterprise/professional/document-parts";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import { workError, workText, type Choice } from "@/components/enterprise/professional/work-parts";
import { Input } from "@/components/ui/input";

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2";
const WIDE = "min-w-0 md:col-span-2";
const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
const keeping = (choices: Choice[], id: string | null | undefined, label: string | null | undefined) => id && !choices.some((choice) => choice.id === id) ? [{ id, label: label || id }, ...choices] : choices;
const FIELDS = ["title", "description", "documentType", "visibility", "ownerUserId", "departmentId", "category", "expiresAt"];
const written = (data: FormData) => Object.fromEntries(FIELDS.filter((name) => data.has(name)).map((name) => [name, text(data, name)]));

function FileField({ label, help, onFile }: { label: string; help: string; onFile?: (file: File | null) => void }) {
  return <Field label={label} help={help}><Input name="file" type="file" required accept={DOCUMENT_ACCEPT} onChange={(event) => onFile?.(event.target.files?.[0] || null)} className="h-auto min-h-11 py-2 file:mr-3 file:rounded-control file:border-0 file:bg-dtsc-page file:px-3 file:py-1.5 file:text-dtsc-ink" /></Field>;
}

/** What a document says, and who sees it. `mayShare` off: whoever only changes it does not decide who reads it. */
function Details({ value, members, departments, mayShare, title, onTitle }: { value: Partial<DocumentRow>; members: Choice[]; departments: Choice[]; mayShare: boolean; title: string; onTitle: (title: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [visibility, setVisibility] = useState(value.visibility || "RESTRICTED");
  const department = <Field label={t("department")} help=""><NativeSelect name="departmentId" required={visibility === "DEPARTMENT"} defaultValue={value.departmentId || ""} items={[{ id: "", label: t("noDepartment") }, ...keeping(departments, value.departmentId, null)]} /></Field>;
  return <>
    <div className={WIDE}><Field label={t("title")} help=""><Input name="title" required minLength={2} maxLength={240} value={title} onChange={(event) => onTitle(event.target.value)} autoComplete="off" /></Field></div>
    <Field label={t("dc.type")} help=""><NativeSelect name="documentType" required defaultValue={value.documentType || "GENERAL"} items={documentTypeIds.map((id) => localizedChoice(locale, "documents.type", id))} /></Field>
    <Field label={t("dc.expiry")} help={t("dc.expiryHelp")}><Input name="expiresAt" type="date" defaultValue={value.expiresDay || ""} /></Field>
    {mayShare ? <div className={visibility === "DEPARTMENT" ? "min-w-0" : WIDE}><Field label={t("dc.visibility")} help=""><NativeSelect name="visibility" required value={visibility} onChange={setVisibility} items={visibilityIds.map((id) => ({ id, label: t(`dc.seen.${id}`) }))} /></Field></div> : null}
    {mayShare && visibility === "DEPARTMENT" ? department : null}
    <details className={`group ${WIDE}`}>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-control text-body font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("dc.more")}</summary>
      <div className={`${GRID} pt-2`}>
        <div className={WIDE}><Field label={t("description")} help=""><textarea name="description" rows={3} maxLength={8000} defaultValue={value.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
        {mayShare ? <Field label={t("dc.holder")} help={t("dc.holderHelp")}><NativeSelect name="ownerUserId" defaultValue={value.ownerUserId || ""} items={[{ id: "", label: t("dc.holderAuthor") }, ...keeping(members, value.ownerUserId, value.holderName)]} /></Field> : null}
        {mayShare && visibility !== "DEPARTMENT" ? department : null}
        <Field label={t("dc.category")} help=""><Input name="category" maxLength={120} defaultValue={value.category || ""} autoComplete="off" /></Field>
      </div>
    </details>
  </>;
}

type Common = { endpoint: string; onClose: () => void; onChanged: () => void };
/** The module a document is added from: the new document is attached to that record. */
export type DocumentSource = { sourceModule: string; sourceEntityType: string; sourceEntityId: string; reference: string };

/** The file first: it gives its name to the document. Nothing is asked twice when the file could not be sent. */
export function NewDocumentForm({ endpoint, source, members, departments, onClose, onChanged, onCreated }: Common & { source?: DocumentSource; members: Choice[]; departments: Choice[]; onCreated: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const contract = source?.sourceEntityType === "EnterpriseContract";
  const [title, setTitle] = useState("");
  const typed = useRef(false);
  const created = useRef<{ id: string; revision: number; sent: string } | null>(null);
  function named(file: File | null) { if (file && !typed.current) setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 240)); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    const details = written(data);
    const sent = JSON.stringify(details);
    void save(async () => {
      try {
        if (source && !source.sourceModule) throw new Error(t("dc.sourceUnknown"));
        // A document that was written while its file was refused is taken up again, never written twice.
        if (!created.current) {
          const linked = source ? { sourceModule: source.sourceModule, sourceEntityType: source.sourceEntityType, sourceEntityId: source.sourceEntityId } : {};
          const { document } = await professionalMutation(endpoint, { ...details, ...linked }) as { document: { id: string; revision: number } };
          created.current = { id: document.id, revision: document.revision, sent };
          onChanged();
        } else if (created.current.sent !== sent) {
          const { document } = await professionalMutation(`${endpoint}/${created.current.id}`, { ...details, revision: created.current.revision }, "PATCH") as { document: { revision: number } };
          created.current = { ...created.current, revision: document.revision, sent };
          onChanged();
        }
        if (file instanceof File) await sendFile(`${endpoint}/${created.current.id}/versions`, created.current.revision, file);
      } catch (issue) { throw workError(locale, issue); }
    }, t(source ? "dc.createdLinked" : "dc.created"), () => { const id = created.current?.id; onClose(); if (id) onCreated(id); });
  }
  return <FinanceFormDialog open locale={locale} title={source ? t("dc.newFor", { reference: source.reference }) : t("dc.newTitle")} formId="new-document" submitLabel={t("dc.add")} busy={saving} error={error} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <div className={GRID}>
      <div className={WIDE}><FileField label={t("dc.file")} help={t("dc.fileHelp")} onFile={named} /></div>
      <Details value={{ documentType: contract ? "CONTRACT" : "GENERAL" }} members={members} departments={departments} mayShare title={title} onTitle={(next) => { typed.current = Boolean(next); setTitle(next); }} />
    </div>
  </FinanceFormDialog>;
}

export function EditDocumentForm({ document, members, departments, onClose, onChanged, send }: Omit<Common, "endpoint"> & { document: DocumentRow; members: Choice[]; departments: Choice[]; send: (body: Record<string, unknown>) => Promise<unknown> }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const [title, setTitle] = useState(document.title);
  return <FinanceFormDialog open locale={locale} title={t("dc.editTitle")} formId="edit-document" submitLabel={t("save")} busy={saving} error={error} className="max-w-2xl" onClose={onClose}
    onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); void save(() => send(written(data)), t("saved"), onClose); }}>
    <div className={GRID}><Details value={document} members={members} departments={departments} mayShare={document.actions.includes("SHARE")} title={title} onTitle={setTitle} /></div>
  </FinanceFormDialog>;
}

/** Another file under the same document: the former ones stay. */
export function UploadDocumentForm({ endpoint, document: uploadTarget, onClose, onChanged }: Common & { document: DocumentRow }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const first = uploadTarget.currentVersion === 0;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("file");
    if (file instanceof File) void save(async () => { try { await sendFile(`${endpoint}/${uploadTarget.id}/versions`, uploadTarget.revision, file); } catch (issue) { throw workError(locale, issue); } }, t("dc.uploaded"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(first ? "dc.act.FIRST" : "dc.act.UPLOAD")} formId="document-file" submitLabel={t("dc.add")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{uploadTarget.title}</p>
    {first ? null : <p className="text-meta text-dtsc-muted">{t("dc.uploadTold")}</p>}
    <FileField label={t("dc.file")} help={t("dc.fileHelp")} />
  </FinanceFormDialog>;
}

function Level({ value, label, help, chosen, onChoose }: { value: string; label: string; help: string; chosen: boolean; onChoose: () => void }) {
  return <label className={`flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-control border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus ${chosen ? "border-dtsc-ink bg-dtsc-page" : "border-dtsc-border"}`}>
    <input type="radio" name="accessLevel" value={value} checked={chosen} onChange={onChoose} className="mt-0.5 size-5 shrink-0 accent-[var(--dtsc-action)]" />
    <span className="min-w-0"><span className="block text-body font-semibold text-dtsc-ink">{label}</span><span className="block text-meta text-dtsc-muted">{help}</span></span>
  </label>;
}

/** With whom, and what for. Whoever already has an access gets the one that is chosen here. */
export function ShareDocumentForm({ endpoint, document, person, members, holders, onClose, onChanged }: Common & { document: DocumentRow; /** Someone whose access is changed. */ person?: DocumentPerson; members: Choice[]; /** They decide already: nothing to share with them. */ holders: string[] }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const [level, setLevel] = useState(person?.level === "EDIT" ? "EDIT" : "DOWNLOAD");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const userId = person?.userId || text(new FormData(event.currentTarget), "userId");
    void save(async () => { try { await professionalMutation(`${endpoint}/${document.id}/access`, { userId, accessLevel: level }); } catch (issue) { throw workError(locale, issue); } }, t(person ? "dc.levelSaved" : "dc.sharedDone"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(person ? "dc.level" : "dc.act.SHARE")} formId="share-document" submitLabel={t(person ? "save" : "dc.act.SHARE")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{person ? person.name || t("dc.someone") : document.title}</p>
    {person ? null : <Field label={t("dc.withWhom")} help=""><NativeSelect name="userId" required defaultValue="" items={[{ id: "", label: t("dc.choosePerson") }, ...members.filter((member) => !holders.includes(member.id))]} /></Field>}
    <fieldset className="grid min-w-0 gap-2"><legend className="mb-1.5 text-meta font-medium text-dtsc-ink">{t("dc.what")}</legend>
      <Level value="DOWNLOAD" label={t("dc.level.DOWNLOAD")} help={t("dc.levelHelp.DOWNLOAD")} chosen={level === "DOWNLOAD"} onChoose={() => setLevel("DOWNLOAD")} />
      <Level value="EDIT" label={t("dc.level.EDIT")} help={t("dc.levelHelp.EDIT")} chosen={level === "EDIT"} onChoose={() => setLevel("EDIT")} />
    </fieldset>
    {person ? null : <p className="flex items-start gap-2 text-meta text-dtsc-muted"><UserPlus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("dc.shareTold")}</p>}
  </FinanceFormDialog>;
}

/** What the document is about. Only what this person can open is proposed. */
export function LinkDocumentForm({ endpoint, document: linkTarget, onClose, onChanged }: Common & { document: DocumentRow }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [kind, setKind] = useState<LinkTypeId>("EnterpriseContract");
  const [targets, setTargets] = useState<LinkTargetChoice[] | null>(null);
  useEffect(() => {
    let active = true;
    setTargets(null);
    readLinkChoices(endpoint, kind).then((found) => { if (active) setTargets(found); }).catch((issue) => { if (active) { setTargets([]); setError(workError(locale, issue).message); } });
    return () => { active = false; };
  }, [endpoint, kind, locale, setError]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetEntityId = text(new FormData(event.currentTarget), "targetEntityId");
    void save(async () => { try { await professionalMutation(`${endpoint}/${linkTarget.id}/links`, { targetEntityType: kind, targetEntityId }); } catch (issue) { throw workError(locale, issue); } }, t("dc.linked"), onClose);
  }
  let help: ReactNode = null;
  if (targets && !targets.length) help = <p className="text-meta text-dtsc-muted">{t("dc.noTarget")}</p>;
  return <FinanceFormDialog open locale={locale} title={t("dc.act.LINK")} formId="link-document" submitLabel={t("dc.act.LINK")} busy={saving} disabled={!targets?.length} error={error} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{linkTarget.title}</p>
    <Field label={t("dc.targetKind")} help=""><NativeSelect name="targetEntityType" required value={kind} onChange={(value) => setKind(value as LinkTypeId)} items={linkTypeIds.map((id) => localizedChoice(locale, "documents.target", id))} /></Field>
    <Field label={t("dc.target")} help=""><NativeSelect key={`${kind}:${targets?.length ?? "…"}`} name="targetEntityId" required disabled={!targets?.length} items={[{ id: "", label: targets ? t("dc.chooseTarget") : "…" }, ...(targets || []).map((target) => ({ id: target.id, label: linkTargetLabel(locale, target) }))]} /></Field>
    {help}
  </FinanceFormDialog>;
}

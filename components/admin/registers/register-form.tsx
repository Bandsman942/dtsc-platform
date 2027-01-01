"use client";

import { Paperclip, Save, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useSurfaceHistory } from "@/components/admin/use-surface-history";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { RegisterDataset, RegisterDetail, RegisterField } from "@/lib/console/console-department";

const MAX_FILE = 6_000_000;
const FILE_TYPES = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,application/pdf,image/png,image/jpeg,image/webp";
/** Validated money, or money written by another module: only what documents it stays open. */
const OPEN_WHEN_LOCKED = { posted: ["status", "paymentMethod", "attachmentUrl", "notes"], managed: ["attachmentUrl", "notes"] };
const HEALTH_FIELDS = ["healthDigitalCategory", "healthObjective", "medicalDataConcerned", "medicalRisk", "confidentialityConstraint", "healthValidation", "ethicalCompliance"];
/** References that can hold more than the list shows: the server is searched. */
const SEARCHED = ["relatedProjectId", "relatedTechnicalProjectId", "relatedTaskId", "relatedBudgetId", "linkedEntityId"];

/** One form for every register. It sends only what the person changed, so it never writes over a colleague's work. */
export function RegisterForm({ dataset, detail, onClose }: { dataset: RegisterDataset; detail: RegisterDetail | null; onClose: () => void }) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const running = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<{ updatedAt: string; by: string | null } | null>(null);
  const [health, setHealth] = useState(HEALTH_FIELDS.some((name) => detail?.values[name]) || detail?.values.projectType === "DIGITAL_HEALTH");
  const { register } = dataset;

  const lock = detail?.lock ?? null;
  const shown = dataset.fields
    .filter((field) => !lock || OPEN_WHEN_LOCKED[lock].includes(field.name))
    .filter((field) => health || !HEALTH_FIELDS.includes(field.name))
    // The person of a staff record is chosen once.
    .filter((field) => !(detail && register.id === "employees" && field.name === "userId"));
  const first = shown.filter((field) => field.first || lock);
  const more = shown.filter((field) => !first.includes(field));
  const folded = more.length > 2;

  // The browser's Back closes the form first, and asks before losing what was typed.
  const surface = useRef<HTMLElement | null>(null);
  useEffect(() => { surface.current = form.current?.closest<HTMLElement>('[role="dialog"]') ?? null; }, []);
  useSurfaceHistory(true, surface, () => { void close(); return dirty || pending ? "stay" : undefined; });
  /** The form gives its history entry back before the page reads its data again. */
  async function leave() {
    const settled = new Promise<void>((resolve) => { window.addEventListener("popstate", () => resolve(), { once: true }); window.setTimeout(resolve, 400); });
    onClose();
    await settled;
  }

  async function close() {
    if (pending) return;
    if (dirty) {
      const { confirmed } = await confirmSensitiveAction({ title: tr("Quitter le formulaire ?"), description: tr("Ce que vous avez saisi sera perdu."), confirmLabel: tr("Quitter sans enregistrer"), cancelLabel: tr("Continuer la saisie"), tone: "warning" });
      if (!confirmed) return;
    }
    onClose();
  }

  /** Opens the folded part when the field to correct is inside it. */
  function mark(names: string[], sentence: string) {
    setErrors(Object.fromEntries(names.map((name) => [name, sentence])));
    window.setTimeout(() => {
      const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.current?.querySelector<HTMLElement>('[role="alert"]');
      field?.closest("details")?.setAttribute("open", "");
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    }, 50);
  }

  async function read(element: HTMLFormElement) {
    const data = new FormData(element);
    const values: Record<string, string> = {};
    for (const field of shown) {
      if (field.name === "isMedicalProject") continue;
      if (field.type === "file") {
        const file = data.get(`${field.name}__file`);
        if (file instanceof File && file.size) {
          const upload = new FormData();
          upload.set("file", file);
          const response = await fetch("/api/admin/operation-files", { method: "POST", body: upload }).catch(() => null);
          const body = await response?.json().catch(() => null) as { url?: string } | null;
          if (!response?.ok || !body?.url) { mark([field.name], tr("Le fichier n’a pas été envoyé. Réessayez.")); return null; }
          values[field.name] = body.url;
        } else values[field.name] = String(data.get(field.name) ?? "");
        continue;
      }
      values[field.name] = data.getAll(field.name).map(String).join(", ").trim();
    }
    return values;
  }

  async function save(over?: string) {
    if (!form.current || running.current) return;
    const empty = shown.filter((field) => field.required && !String(new FormData(form.current!).get(field.name) ?? "").trim());
    if (empty.length) { mark(empty.map((field) => field.name), tr("Ce champ est nécessaire.")); return; }
    running.current = true;
    setPending(true);
    setErrors({});
    const values = await read(form.current);
    if (!values) { running.current = false; setPending(false); return; }
    const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => detail ? value !== (detail.values[name] ?? "") : value !== ""));
    if (detail && !Object.keys(changed).length) { running.current = false; setPending(false); onClose(); return; }
    const response = await consoleFetch(detail ? `${register.endpoint}/${detail.id}` : register.endpoint, {
      method: detail ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(detail ? { ...changed, expectedUpdatedAt: over ?? detail.updatedAt } : changed),
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { message?: string; reasonCode?: string; fields?: string[]; updatedAt?: string; by?: string | null; record?: { id?: string } } | null;
    running.current = false;
    setPending(false);
    if (response?.ok) {
      if (!awaitsApproval(response)) toastSuccess(detail ? tr("Modifications enregistrées.") : tr("Dossier ajouté."));
      await leave();
      // A new record opens: the person sees what was saved and can go on.
      if (!detail && body?.record?.id) router.push(`${pathname}?${new URLSearchParams({ focus: register.id, open: body.record.id })}`);
      router.refresh();
      return;
    }
    if (body?.reasonCode === "CONCURRENT_MODIFICATION" && body.updatedAt) { setConflict({ updatedAt: body.updatedAt, by: body.by ?? null }); return; }
    if (body?.reasonCode === "INVALID_FIELDS" && body.fields?.some((name) => shown.some((field) => field.name === name))) { mark(body.fields, tr("Vérifiez cette valeur.")); return; }
    toastError(body?.message ?? (response ? tr("Rien n’a été enregistré. Votre saisie est conservée : réessayez.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez.")));
  }

  const render = (field: RegisterField) => <Control key={field.name} field={field} value={detail ? detail.values[field.name] ?? "" : field.name === "status" ? dataset.defaultStatus : ""} editing={Boolean(detail)} error={errors[field.name]} checked={health} onCheck={setHealth} />;

  return (
    <Dialog
      open title={detail ? detail.title : `${tr("Ajouter")} · ${register.label}`} presentation="panel" className="max-w-2xl" onClose={() => void close()}
      footer={<>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void close()}>{tr("Annuler")}</Button>
        <Button type="button" disabled={pending} onClick={() => void save()}><Save aria-hidden="true" />{pending ? tr("Enregistrement…") : tr("Enregistrer")}</Button>
      </>}
    >
      <div className="min-w-0 space-y-5 p-4 sm:p-5">
        {conflict ? (
          <div role="alert" data-register-conflict className="min-w-0 space-y-3 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4 text-sm text-dtsc-ink">
            <p>{conflict.by ? tr("{0} a modifié ce dossier pendant votre saisie. Rien n’est perdu : votre saisie est toujours ici.", [conflict.by]) : tr("Ce dossier a changé pendant votre saisie. Rien n’est perdu : votre saisie est toujours ici.")}</p>
            <p>{tr("Seuls les champs que vous avez changés remplaceront les siens.")}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={`${pathname}?${new URLSearchParams({ focus: register.id, open: detail?.id ?? "" })}`} target="_blank" rel="noopener noreferrer" className="min-h-11">{tr("Voir la version actuelle")}</a></Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => { const version = conflict.updatedAt; setConflict(null); void save(version); }}>{tr("Enregistrer mes changements")}</Button>
            </div>
          </div>
        ) : null}
        <form ref={form} noValidate onSubmit={(event) => { event.preventDefault(); void save(); }} onChange={(event) => { setDirty(true); const { name } = event.target as unknown as HTMLInputElement; if (errors[name]) setErrors(Object.fromEntries(Object.entries(errors).filter(([key]) => key !== name))); }} className="grid min-w-0 gap-5">
          {first.map(render)}
          {more.length ? folded ? (
            <details className="min-w-0 border-t border-dtsc-border">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-dtsc-ink">{tr("Plus de détails")}</summary>
              <div className="grid min-w-0 gap-5 pb-2">{more.map(render)}</div>
            </details>
          ) : more.map(render) : null}
          {/* Enter in a field saves, as the button of the footer does. */}
          <button type="submit" className="sr-only min-h-11" tabIndex={-1} aria-hidden="true">{tr("Enregistrer")}</button>
        </form>
      </div>
    </Dialog>
  );
}

function Control({ field, value, editing, error, checked, onCheck }: { field: RegisterField; value: string; editing: boolean; error?: string; checked: boolean; onCheck: (value: boolean) => void }) {
  const { tr } = useConsoleCopy();
  if (field.type === "hidden") return <input type="hidden" name={field.name} value={value || field.placeholder || ""} readOnly />;
  if (field.type === "file") return <FileControl field={field} value={value} error={error} />;
  if (field.type === "select-multiple") return <PeopleControl field={field} value={value} error={error} />;
  if (field.type === "checkbox") {
    return (
      <label className="flex min-h-11 min-w-0 items-start gap-3 border-t border-dtsc-border pt-3">
        <input type="checkbox" name={field.name} checked={checked} onChange={(event) => onCheck(event.target.checked)} className="mt-1 size-5 shrink-0 accent-dtsc-action" />
        <span className="min-w-0 text-sm font-medium text-dtsc-ink">{field.label}{field.helperText ? <span className="block font-normal text-dtsc-muted">{field.helperText}</span> : null}</span>
      </label>
    );
  }
  if (field.type === "select" && SEARCHED.includes(field.name)) return <ReferenceControl field={field} value={value} error={error} />;
  if (field.type === "select") {
    // A state or a kind that the record already has can change, not disappear.
    const canBeEmpty = !field.required && (!editing || !value || /(?:Id|Name|assignedTo)$/.test(field.name));
    return (
      <FormField label={field.label} hint={field.helperText} required={field.required} error={error}>
        <select name={field.name} defaultValue={value} className={`min-h-11 ${control}`}>
          {canBeEmpty || !value ? <option value="">{field.required ? tr("Choisir…") : tr("Non précisé")}</option> : null}
          {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </FormField>
    );
  }
  if (field.type === "textarea") return <FormField label={field.label} hint={field.helperText} required={field.required} error={error}><Input multiline rows={3} name={field.name} aria-label={field.label} defaultValue={value} placeholder={field.placeholder} /></FormField>;
  return (
    <FormField label={field.label} hint={field.helperText} required={field.required} error={error}>
      <Input name={field.name} aria-label={field.label} type={field.type === "email" ? "email" : field.type === "date" ? "date" : field.type === "number" ? "number" : "text"} step={field.type === "number" ? "any" : undefined} inputMode={field.type === "number" ? "decimal" : undefined} defaultValue={value} placeholder={field.placeholder} />
    </FormField>
  );
}

function FileControl({ field, value, error }: { field: RegisterField; value: string; error?: string }) {
  const { tr } = useConsoleCopy();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [name, setName] = useState("");
  const [large, setLarge] = useState(false);
  const problem = large ? tr("Ce fichier dépasse 6 Mo.") : error;
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-meta font-medium text-dtsc-ink">{field.label}</label>
      <input type="hidden" name={field.name} value={value} readOnly />
      <input
        id={id} ref={input} type="file" name={`${field.name}__file`} accept={FILE_TYPES} className="sr-only" aria-invalid={problem ? true : undefined}
        onChange={(event) => {
          const file = event.target.files?.[0];
          setLarge(Boolean(file && file.size > MAX_FILE));
          if (file && file.size > MAX_FILE) event.target.value = "";
          setName(file && file.size <= MAX_FILE ? file.name : "");
        }}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => input.current?.click()}><Paperclip aria-hidden="true" />{value ? tr("Remplacer le fichier") : tr("Joindre un fichier")}</Button>
        {name ? <span className="flex min-w-0 items-center gap-1 text-sm text-dtsc-ink"><span className="min-w-0 truncate">{name}</span><Button type="button" variant="ghost" size="icon" aria-label={tr("Retirer {0}", [name])} onClick={() => { if (input.current) input.current.value = ""; setName(""); }}><X aria-hidden="true" /></Button></span> : null}
        {value && !name ? <a href={value} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-dtsc-blue underline underline-offset-4">{tr("Fichier actuel")}</a> : null}
      </div>
      <span className="text-sm text-dtsc-muted">{field.helperText ?? tr("PDF, image, Word, Excel ou texte, jusqu’à 6 Mo.")}</span>
      {problem ? <span role="alert" className="text-sm font-semibold text-dtsc-danger">{problem}</span> : null}
    </div>
  );
}

/** Several people or departments. A search appears when the list is long; what is ticked stays in view. */
function PeopleControl({ field, value, error }: { field: RegisterField; value: string; error?: string }) {
  const { tr } = useConsoleCopy();
  const known = field.options ?? [];
  const [picked, setPicked] = useState(() => value.split(",").map((item) => item.trim()).filter(Boolean).map((item) => known.find((option) => option.value === item || option.label === item)?.value ?? item));
  const [query, setQuery] = useState("");
  const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visible = known.filter((option) => picked.includes(option.value) || fold(option.label).includes(fold(query.trim())));
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-meta font-medium text-dtsc-ink">{field.label}</legend>
      {/* Someone who left is no longer in the list: their name stays in the record. */}
      {picked.filter((item) => !known.some((option) => option.value === item)).map((item) => <input key={item} type="hidden" name={field.name} value={item} readOnly />)}
      {known.length > 8 ? <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={tr("Chercher dans {0}", [field.label.toLowerCase()])} placeholder={tr("Chercher un nom")} autoComplete="off" /> : null}
      <div className="max-h-60 min-w-0 overflow-y-auto rounded-group border border-dtsc-border">
        {visible.length ? visible.map((option) => (
          <label key={option.value} className="flex min-h-11 min-w-0 items-center gap-3 px-3 py-1.5 text-sm text-dtsc-ink hover:bg-dtsc-soft">
            <input type="checkbox" name={field.name} value={option.value} checked={picked.includes(option.value)} onChange={(event) => setPicked((current) => event.target.checked ? [...current, option.value] : current.filter((item) => item !== option.value))} className="size-5 shrink-0 accent-dtsc-action" />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        )) : <p className="px-3 py-3 text-sm text-dtsc-muted">{tr("Personne ne correspond.")}</p>}
      </div>
      {error ? <span role="alert" className="text-sm font-semibold text-dtsc-danger">{error}</span> : null}
    </fieldset>
  );
}

function ReferenceControl({ field, value, error }: { field: RegisterField; value: string; error?: string }) {
  const { tr } = useConsoleCopy();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(value);
  const [found, setFound] = useState<Array<{ value: string; label: string }> | null>(null);
  const [failed, setFailed] = useState(false);
  const search = query.trim();
  useEffect(() => {
    if (search.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const response = await fetch(`/api/admin/internal-registers/console/operation-references?${new URLSearchParams({ field: field.name, search })}`, { signal: controller.signal }).catch(() => null);
      const body = await response?.json().catch(() => null) as { options?: Array<{ value: string; label: string }> } | null;
      if (controller.signal.aborted) return;
      setFailed(!response?.ok || !body?.options);
      setFound(body?.options ?? null);
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [field.name, search]);
  const base = field.options ?? [];
  const options = search.length >= 2 && found ? found : base;
  const current = [...base, ...(found ?? [])].find((option) => option.value === chosen);
  return (
    <div className="grid min-w-0 gap-1.5">
      <FormField label={field.label} hint={field.helperText} error={error}>
        <select name={field.name} value={chosen} onChange={(event) => setChosen(event.target.value)} className={`min-h-11 ${control}`}>
          <option value="">{tr("Non précisé")}</option>
          {chosen && !options.some((option) => option.value === chosen) ? <option value={chosen}>{current?.label ?? tr("Garder le choix actuel")}</option> : null}
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </FormField>
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={tr("Chercher : {0}", [field.label])} placeholder={tr("Chercher un titre")} autoComplete="off" />
      <span role="status" className="text-sm text-dtsc-muted empty:hidden">{search.length < 2 ? "" : failed ? tr("Recherche indisponible.") : found ? tr("{0} résultat(s) dans la liste.", [found.length]) : tr("Recherche…")}</span>
    </div>
  );
}

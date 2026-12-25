"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { SiteImageField } from "@/components/admin/site-content/site-image-field";
import { blankRow, freePlaces, freeServices, placeName, serviceName, siteErrors, siteWording } from "@/components/admin/site-content/site-wording";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError } from "@/lib/client-toast";
import { issueCodes, siteItemSchemas, type SiteItem, type SiteSection } from "@/lib/public-content/site-content";
import { serviceIds } from "@/lib/public-urls";

type Draft = Record<string, unknown>;
type FieldOptions = { required?: boolean; hint?: string; max?: number; type?: "date" | "url"; rows?: number; className?: string };

const read = (source: unknown, path: string) => path.split(".").reduce<unknown>((value, key) => (value as Draft | undefined)?.[key], source);
function write<T>(source: T, path: string, value: unknown): T {
  const [key, ...rest] = path.split(".");
  const copy = (Array.isArray(source) ? [...source] : { ...source }) as Draft;
  copy[key] = rest.length ? write(copy[key], rest.join("."), value) : value;
  return copy as T;
}

/** One item of the public site. Nothing leaves this dialog before its checks pass, the same as those of the server. */
export function SiteItemDialog({ section, others, item, isNew, canEdit, initialErrors, onClose, onSave }: {
  section: SiteSection;
  /** The rest of the list: a service has its facts once. */
  others: SiteItem[];
  item: SiteItem;
  isNew: boolean;
  canEdit: boolean;
  initialErrors: Record<string, string>;
  onClose: () => void;
  onSave: (item: SiteItem) => void;
}) {
  const { tr, locale } = useConsoleCopy();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<SiteItem>(item);
  const [errors, setErrors] = useState(initialErrors);
  const [busy, setBusy] = useState(false);
  const wording = siteWording[section];
  const set = (path: string, value: unknown) => {
    setDraft((current) => write(current, path, value));
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== path)));
  };
  const message = (path: string) => (errors[path] ? tr(siteErrors[errors[path]] ?? "Vérifiez ce champ.") : undefined);

  const field = (path: string, label: string, { required, hint, max, type, rows, className }: FieldOptions = {}) => (
    <FormField key={path} label={label} hint={hint} required={required} error={message(path)} className={`content-start ${className ?? ""}`}>
      <Input name={`site.${path}`} type={type === "date" ? "date" : undefined} inputMode={type === "url" ? "url" : undefined} multiline={Boolean(rows)} rows={rows} maxLength={max} autoComplete="off"
        value={String(read(draft, path) ?? "")} onChange={(event) => set(path, event.target.value)} />
    </FormField>
  );
  /** The French text and its translation, side by side. */
  const pair = (path: string, label: string, options: FieldOptions = {}) => [
    field(`${path}Fr`, tr("{0} en français", [label]), options),
    field(`${path}En`, tr("{0} en anglais", [label]), { ...options, required: false, hint: undefined }),
  ];
  const choice = (path: string, legend: string, options: Array<[value: string, label: string]>) => (
    <fieldset className="min-w-0"><legend className="text-meta font-medium text-dtsc-ink">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">{options.map(([value, label]) => <ChoiceChip key={value} name={`site.${path}`} checked={(read(draft, path) ?? "") === value} onChange={() => set(path, value)}>{label}</ChoiceChip>)}</div>
    </fieldset>
  );
  const block = (title: string, children: ReactNode, text?: string) => (
    <fieldset className="min-w-0 border-t border-dtsc-border pt-5">
      <legend className="float-left w-full text-body font-semibold text-dtsc-ink">{title}</legend>
      {text ? <p className="clear-left pt-1 text-sm leading-6 text-dtsc-muted">{text}</p> : null}
      <div className="clear-left grid gap-x-5 gap-y-4 pt-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );

  async function close() {
    if (busy) return;
    if (canEdit && JSON.stringify(draft) !== JSON.stringify(item)) {
      const answer = await confirmSensitiveAction({ title: tr("Fermer sans garder vos changements ?"), description: tr("Ce que vous venez de saisir ici sera perdu."), confirmLabel: tr("Fermer"), cancelLabel: tr("Continuer"), tone: "warning" });
      if (!answer.confirmed) return;
    }
    onClose();
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = siteItemSchemas[section].safeParse(draft);
    if (parsed.success) { onSave(parsed.data); return; }
    const found = issueCodes(parsed.error.issues);
    setErrors(found);
    toastError(tr("Corrigez les champs signalés."));
    window.requestAnimationFrame(() => {
      const first = [...(formRef.current?.querySelectorAll<HTMLElement>("[name^='site.']") ?? [])].find((control) => found[(control.getAttribute("name") ?? "").slice(5)]);
      const details = first?.closest("details");
      if (details) details.open = true;
      (first ?? formRef.current?.querySelector<HTMLElement>("[role='alert']"))?.focus();
      if (!first) formRef.current?.querySelector("[role='alert']")?.scrollIntoView({ block: "center" });
    });
  }

  return (
    <Dialog open title={isNew ? tr(wording.add) : tr(wording.edit)} onClose={() => void close()} className="max-w-3xl" footer={<>
      <Button type="button" variant="outline" onClick={() => void close()}>{canEdit ? tr("Annuler") : tr("Fermer")}</Button>
      {canEdit ? <Button type="submit" form="site-item-form" disabled={busy}>{tr("Garder dans la liste")}</Button> : null}
    </>}>
      <form id="site-item-form" ref={formRef} data-site-item-form noValidate onSubmit={save}>
        <fieldset disabled={!canEdit} className="grid min-w-0 gap-5">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body font-medium text-dtsc-ink">
            <input type="checkbox" name="site.visible" checked={draft.visible} onChange={(event) => set("visible", event.target.checked)} className="size-5 shrink-0 accent-dtsc-action" />
            {tr("Afficher sur le site")}
          </label>
          {"tabFr" in draft ? <RegisterFields draft={draft} field={field} pair={pair} choice={choice} block={block} set={set} rowsError={message("rows")} /> : null}
          {"kind" in draft ? <>
            {choice("kind", tr("Rangée"), [["client", tr("Client")], ["partner", tr("Partenaire")]])}
            <p className="-mt-2 text-sm leading-6 text-dtsc-muted">{tr("Un partenaire a signé un accord avec DTSC. Un outil que DTSC utilise n’est pas un partenaire.")}</p>
            <SiteImageField label={tr("Logo")} hint={tr("SVG ou PNG transparent, de préférence. Il s’affiche en une seule couleur.")} shape="logo" value={draft.image} alt={draft.name} error={message("image")} onChange={(url) => set("image", url)} onBusy={setBusy} />
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {field("name", tr("Nom exact de l’entreprise"), { required: true, max: 60 })}
              {field("link", tr("Site web"), { type: "url", max: 300, hint: tr("Facultatif. Adresse complète, avec https://.") })}
              {field("agreedOn", tr("Date de l’accord écrit"), { type: "date", hint: tr("Obligatoire pour afficher le logo. Elle n’apparaît pas sur le site.") })}
            </div>
          </> : null}
          {"quoteFr" in draft ? <>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("quote", tr("Témoignage"), { required: true, max: 280, rows: 5, hint: tr("Les mots exacts du client, deux ou trois phrases, sans guillemets.") })}
              {field("person", tr("Nom de la personne"), { required: true, max: 60 })}
              {field("company", tr("Entreprise"), { required: true, max: 60 })}
              {pair("role", tr("Fonction"), { required: true, max: 60 })}
              {field("agreedOn", tr("Date de l’accord écrit"), { type: "date", hint: tr("Obligatoire pour afficher le témoignage. Elle n’apparaît pas sur le site.") })}
            </div>
            <SiteImageField label={tr("Portrait")} hint={tr("Facultatif. Photo en hauteur, avec l’accord de la personne. Jamais une image créée par IA.")} shape="portrait" value={draft.photo} alt={draft.person} error={message("photo")} onChange={(url) => set("photo", url)} onBusy={setBusy} />
          </> : null}
          {"delayFr" in draft ? <>
            {choice("service", tr("Service"), freeServices(others).map((id) => [id, serviceName(id, locale)]))}
            <p className="rounded-control bg-dtsc-soft p-3 text-sm leading-6 text-dtsc-ink">{tr("Écrivez seulement ce que DTSC peut tenir. Un champ vide n’apparaît pas sur le site.")}</p>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("delay", tr("Délai habituel"), { max: 60, hint: tr("Par exemple : deux à quatre semaines.") })}
              {pair("price", tr("Prix de départ"), { max: 60, hint: tr("Par exemple : à partir de 200 USD.") })}
              {pair("example", tr("Exemple réel"), { max: 600, rows: 6, hint: tr("Un travail déjà livré : le problème, ce que vous avez fait, le résultat. Ne nommez le client qu’avec son accord écrit.") })}
            </div>
          </> : null}
          {"problemFr" in draft ? <>
            {choice("origin", tr("Qui a commandé ce travail"), [["own", tr("DTSC")], ["client", tr("Un client")]])}
            {choice("service", tr("Service"), [["", tr("Aucun")], ...serviceIds.map((id): [string, string] => [id, serviceName(id, locale)])])}
            <p className="rounded-control bg-dtsc-soft p-3 text-sm leading-6 text-dtsc-ink">{tr("Montrez seulement un travail livré. Un chiffre se publie quand le client l’a confirmé.")}</p>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("title", tr("Titre"), { required: true, max: 80 })}
              {draft.origin === "client" ? <>
                {field("client", tr("Client, comme il accepte d’être nommé"), { required: true, max: 80, hint: tr("Son nom, ou par exemple : une pharmacie de Kinshasa.") })}
                {field("agreedOn", tr("Date de l’accord écrit"), { type: "date", hint: tr("Obligatoire pour afficher ce projet. Elle n’apparaît pas sur le site.") })}
              </> : null}
              {pair("problem", tr("Le problème"), { required: true, max: 400, rows: 4 })}
              {pair("work", tr("Ce que vous avez fait"), { required: true, max: 600, rows: 5 })}
              {pair("result", tr("Le résultat"), { max: 400, rows: 4, hint: tr("Facultatif, mais c’est ce que le visiteur cherche.") })}
              {field("link", tr("Lien"), { type: "url", max: 300, hint: tr("Facultatif. Une adresse en https://, ou une page de ce site comme /dtsc-platform.") })}
            </div>
            <SiteImageField label={tr("Photo ou capture")} hint={tr("Facultatif. En largeur. Cachez les données personnelles et les chiffres du client.")} shape="photo" value={draft.picture} alt={draft.titleFr} error={message("picture")} onChange={(url) => set("picture", url)} onBusy={setBusy} />
          </> : null}
          {"purposeFr" in draft ? <>
            {choice("service", tr("Service"), serviceIds.map((id) => [id, serviceName(id, locale)]))}
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("title", tr("Projet"), { required: true, max: 80 })}
              {pair("purpose", tr("À quoi il sert"), { required: true, max: 120 })}
              {pair("audience", tr("Pour qui"), { required: true, max: 80 })}
            </div>
          </> : null}
          {"bioFr" in draft ? <>
            <SiteImageField label={tr("Portrait")} hint={tr("Photo en hauteur, visage vers le haut, avec l’accord de la personne. Jamais une image créée par IA.")} shape="portrait" value={draft.portrait} alt={draft.name} error={message("portrait")} onChange={(url) => set("portrait", url)} onBusy={setBusy} />
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {field("name", tr("Nom et prénom"), { required: true, max: 80 })}
              {field("agreedOn", tr("Date de l’accord écrit"), { type: "date", hint: tr("Obligatoire pour afficher cette personne. Elle n’apparaît pas sur le site.") })}
              {pair("role", tr("Fonction"), { required: true, max: 80 })}
              {pair("bio", tr("Présentation"), { max: 500, rows: 6, hint: tr("Deux ou trois phrases : ce que cette personne fait pour vos clients, puis son parcours.") })}
              {field("profile", tr("Profil professionnel"), { type: "url", max: 300, hint: tr("Facultatif. Par exemple son profil LinkedIn, en https://.") })}
            </div>
          </> : null}
          {"altFr" in draft ? <>
            {choice("place", tr("Page"), freePlaces(others).map((place) => [place, placeName(place, locale) ?? tr("Page À propos")]))}
            <SiteImageField label={tr("Photo")} hint={tr("En largeur, prise par DTSC ou pour DTSC, avec l’accord des personnes que l’on reconnaît. Jamais une image créée par IA.")} shape="photo" value={draft.picture} alt={draft.altFr} error={message("picture")} onChange={(url) => set("picture", url)} onBusy={setBusy} />
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("alt", tr("Ce que montre la photo"), { required: true, max: 140, hint: tr("Lu aux personnes qui ne voient pas l’image. Par exemple : l’équipe DTSC autour d’une table.") })}
              {pair("caption", tr("Légende"), { max: 120, hint: tr("Facultatif. Elle s’affiche sous la photo.") })}
            </div>
          </> : null}
          {"questionFr" in draft ? <>
            {choice("page", tr("Page"), [["home", tr("Page d’accueil")], ["platform", tr("Page DTSC Platform")], ["pricing", tr("Page Tarifs")], ["contact", tr("Page Contact")]])}
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {pair("question", tr("Question"), { required: true, max: 140 })}
              {pair("answer", tr("Réponse"), { required: true, max: 900, rows: 7 })}
            </div>
          </> : null}
        </fieldset>
      </form>
    </Dialog>
  );
}

function RegisterFields({ draft, field, pair, choice, block, set, rowsError }: {
  draft: SiteItem<"registers">;
  field: (path: string, label: string, options?: FieldOptions) => ReactNode;
  pair: (path: string, label: string, options?: FieldOptions) => ReactNode;
  choice: (path: string, legend: string, options: Array<[string, string]>) => ReactNode;
  block: (title: string, children: ReactNode, text?: string) => ReactNode;
  set: (path: string, value: unknown) => void;
  rowsError?: string;
}) {
  const { tr, locale } = useConsoleCopy();
  const column = (index: number) => (locale === "en" ? draft.columnsEn[index] : null) || draft.columnsFr[index] || tr("Colonne {0}", [index + 1]);
  return <>
    <p className="rounded-control bg-dtsc-soft p-3 text-sm leading-6 text-dtsc-ink">{tr("Le site écrit toujours « Exemple, données fictives » sur un registre. N’y mettez jamais les chiffres d’un client.")}</p>
    <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
      {pair("tab", tr("Onglet"), { required: true, max: 12 })}
      {pair("title", tr("Titre"), { required: true, max: 40 })}
      {field("from", tr("Afficher à partir du"), { type: "date", hint: tr("Facultatif. Sans dates, le registre reste affiché.") })}
      {field("until", tr("Jusqu’au"), { type: "date" })}
    </div>
    {block(tr("Colonnes"), [0, 1, 2, 3].flatMap((index) => [
      field(`columnsFr.${index}`, tr("Colonne {0} en français", [index + 1]), { required: true, max: 14 }),
      field(`columnsEn.${index}`, tr("Colonne {0} en anglais", [index + 1]), { max: 14 }),
    ]))}
    {draft.rows.map((_, index) => (
      <div key={index} data-register-row>
        {block(tr("Ligne {0}", [index + 1]), <>
          {pair(`rows.${index}.label`, column(0), { required: true, max: 24 })}
          <div className="grid gap-x-3 gap-y-4 sm:col-span-2 sm:grid-cols-3">
            {field(`rows.${index}.first`, column(1), { max: 12 })}
            {field(`rows.${index}.second`, column(2), { max: 12 })}
            {field(`rows.${index}.result`, column(3), { required: true, max: 12 })}
          </div>
          <Disclosure title={tr("Ce que DTSC signale sur cette ligne")} initial={Boolean(draft.rows[index].signalFr)}>
              {pair(`rows.${index}.signal`, tr("Signalement"), { max: 32 })}
              <div className="sm:col-span-2">{choice(`rows.${index}.tone`, tr("Couleur du signalement"), [["danger", tr("Rouge, urgent")], ["warning", tr("Jaune, à surveiller")], ["success", tr("Vert, à faire")]])}</div>
              {field(`rows.${index}.firstWritten`, tr("Écrit à la main dans « {0} »", [column(1)]), { max: 12, hint: tr("Seulement si le cahier contient une erreur que DTSC corrige.") })}
              {field(`rows.${index}.resultWritten`, tr("Écrit à la main dans « {0} »", [column(3)]), { max: 12 })}
          </Disclosure>
          {draft.rows.length > 3 ? <Button type="button" variant="ghost" className="justify-self-start" onClick={() => set("rows", draft.rows.filter((_row, position) => position !== index))}><Trash2 aria-hidden="true" />{tr("Supprimer la ligne {0}", [index + 1])}</Button> : null}
        </>)}
      </div>
    ))}
    {rowsError ? <p role="alert" className="text-sm font-semibold text-dtsc-danger">{rowsError}</p> : null}
    {draft.rows.length < 6 ? <Button type="button" variant="outline" className="justify-self-start" onClick={() => set("rows", [...draft.rows, blankRow()])}><Plus aria-hidden="true" />{tr("Ajouter une ligne")}</Button> : null}
  </>;
}

/** Opened at first when it holds something; afterwards only the person opens or closes it. */
function Disclosure({ title, initial, children }: { title: string; initial: boolean; children: ReactNode }) {
  const [open] = useState(initial);
  return (
    <details className="sm:col-span-2" open={open}>
      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{title}</summary>
      <div className="grid gap-x-5 gap-y-4 pt-3 sm:grid-cols-2">{children}</div>
    </details>
  );
}

"use client";

import { ArrowDown, ArrowUp, ArrowUpRight, Eye, EyeOff, History, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SiteItemDialog } from "@/components/admin/site-content/site-item-dialog";
import { blankItem, groupOf, nameOf, pictureOf, serviceName, siteErrors, siteWording, tooManyVisible } from "@/components/admin/site-content/site-wording";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { englishMissing, issueCodes, kinshasaToday, siteItemSchemas, siteLimits, siteSectionSchemas, type SiteItem, type SiteItems, type SiteSection } from "@/lib/public-content/site-content";

const SitePreview = dynamic(() => import("@/components/admin/site-content/site-preview").then((module) => module.SitePreview), { ssr: false });

export type SiteVersion = { id: string; date: string; author: string; reason: string; items: SiteItem[] };
type Editing = { item: SiteItem; isNew: boolean; errors: Record<string, string> };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const shortDate = (value: string) => value.split("-").reverse().join("/");

/** One section of the public site. Changes stay on this screen until « Publier », which asks for a reason. */
export function SiteContentEditor({ section, items: published, revision, lastChange, versions, original, siteHref, canEdit }: {
  section: SiteSection;
  items: SiteItem[];
  revision: number;
  lastChange: { date: string; author: string } | null;
  versions: SiteVersion[];
  /** Content written in the code, offered again once the section has been changed. */
  original: SiteItem[] | null;
  siteHref: string;
  canEdit: boolean;
}) {
  const { tr, locale } = useConsoleCopy();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [items, setItems] = useState(published);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [panel, setPanel] = useState<"preview" | "versions" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const wording = siteWording[section];
  const dirty = !same(items, published);
  const today = kinshasaToday();

  // Leaving the screen loses the changes: the browser, the Back button and the links ask first.
  useEffect(() => {
    formRef.current?.dispatchEvent(new Event(dirty ? "change" : "dtsc:form-saved", { bubbles: true }));
    if (!dirty) return;
    const closing = (event: BeforeUnloadEvent) => event.preventDefault();
    const leaving = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || link.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      void confirmSensitiveAction({ title: tr("Quitter sans publier ?"), description: tr("Vos changements ne sont pas publiés. Ils seront perdus."), confirmLabel: tr("Quitter"), cancelLabel: tr("Rester"), tone: "warning" })
        .then(({ confirmed }) => { if (confirmed) router.push(link.pathname + link.search + link.hash); });
    };
    window.addEventListener("beforeunload", closing);
    document.addEventListener("click", leaving, true);
    return () => { window.removeEventListener("beforeunload", closing); document.removeEventListener("click", leaving, true); };
  }, [dirty, router, tr]);

  const problem = (code: string) => tr(code === "TOO_MANY_VISIBLE" ? tooManyVisible[section] : siteErrors[code] ?? "Vérifiez ce champ.");
  const label = (item: SiteItem) => nameOf(item, locale) ?? tr("Page À propos");
  const replace = (item: SiteItem) => setItems((current) => (current.some(({ id }) => id === item.id) ? current.map((entry) => (entry.id === item.id ? item : entry)) : [...current, item]));

  function toggle(item: SiteItem) {
    const next = { ...item, visible: !item.visible };
    const parsed = siteItemSchemas[section].safeParse(next);
    if (parsed.success) replace(parsed.data);
    else setEditing({ item: next, isNew: false, errors: issueCodes(parsed.error.issues) });
  }

  function move(item: SiteItem, step: -1 | 1) {
    const group = items.filter((entry) => groupOf(entry) === groupOf(item));
    const other = group[group.indexOf(item) + step];
    if (other) setItems(items.map((entry) => (entry === item ? other : entry === other ? item : entry)));
  }

  function showProblems(fields: Record<string, string>) {
    if (fields[""]) { toastError(problem(fields[""])); return; }
    const [path] = Object.keys(fields);
    const item = items[Number(path?.split(".")[0])];
    if (!item) { toastError(tr("La section n’a pas été publiée. Vos changements restent sur cet écran.")); return; }
    const prefix = `${path.split(".")[0]}.`;
    setEditing({ item, isNew: false, errors: Object.fromEntries(Object.entries(fields).filter(([key]) => key.startsWith(prefix)).map(([key, code]) => [key.slice(prefix.length), code])) });
    toastError(tr("Corrigez les champs signalés."));
  }

  async function publish() {
    if (submitting) return;
    const parsed = siteSectionSchemas[section].safeParse(items);
    if (!parsed.success) { showProblems(issueCodes(parsed.error.issues)); return; }
    const shown = items.filter(({ visible }) => visible);
    const untranslated = shown.filter(englishMissing).length;
    setSubmitting(true);
    const answer = await confirmSensitiveAction({
      title: tr("Publier cette section ?"),
      description: [
        shown.length ? tr("Le site montrera tout de suite : {0}.", [shown.length > 8 ? tr("{0} et {1} autres", [shown.slice(0, 8).map(label).join(", "), shown.length - 8]) : shown.map(label).join(", ")]) : tr("Aucun élément affiché : la section disparaît du site tout de suite."),
        untranslated ? tr("Version anglaise manquante pour {0} : la page en anglais montrera le texte français.", [untranslated]) : "",
      ].filter(Boolean).join(" "),
      confirmLabel: tr("Publier"), cancelLabel: tr("Annuler"), reason: { label: tr("Motif"), minLength: 3 },
    });
    if (!answer.confirmed) { setSubmitting(false); return; }
    const response = await fetch("/api/admin/publications", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section, revision, reason: answer.reason, items: parsed.data }),
    }).catch(() => null);
    setSubmitting(false);
    if (response?.ok) { toastSuccess(tr("Section publiée.")); router.refresh(); return; }
    const body = await response?.json().catch(() => null);
    if (response?.status === 400 && body?.fields) showProblems(body.fields);
    else if (response?.status === 409) toastError(tr("Une autre personne vient de publier cette section. Rechargez la page, puis recommencez."));
    else toastError(response ? tr("La section n’a pas été publiée. Vos changements restent sur cet écran.") : tr("Connexion interrompue. Réessayez."));
  }

  function take(version: SiteItem[]) {
    setItems(version);
    setPanel(null);
    toastSuccess(tr("Version reprise. Relisez-la, puis publiez."));
  }

  function row(item: SiteItem, position: number, last: number) {
    const picture = pictureOf(item);
    const shape = "image" in item ? "h-12 w-20 dtsc-logo-label" : "photo" in item || "portrait" in item ? "h-14 w-11 bg-dtsc-soft" : "picture" in item ? "h-12 w-20 bg-dtsc-soft" : null;
    const before = published.find(({ id }) => id === item.id);
    const scheduled = "from" in item && item.visible && ((item.from && item.from > today) || (item.until && item.until < today));
    const name = label(item);
    const agreed = (value: string | null) => value ? tr("accord du {0}", [shortDate(value)]) : tr("sans accord écrit");
    const meta = "tabFr" in item ? [item.titleFr, item.from ? tr("à partir du {0}", [shortDate(item.from)]) : "", item.until ? tr("jusqu’au {0}", [shortDate(item.until)]) : ""]
      : "kind" in item ? [item.link?.replace(/^https:\/\//, ""), agreed(item.agreedOn)]
      : "person" in item ? [`${item.roleFr}, ${item.company}`, agreed(item.agreedOn)]
      : "delayFr" in item ? [item.delayFr, item.priceFr]
      : "problemFr" in item ? [item.service && serviceName(item.service, locale), ...(item.origin === "client" ? [item.client, agreed(item.agreedOn)] : [])]
      : "purposeFr" in item ? [serviceName(item.service, locale), item.audienceFr]
      : "bioFr" in item ? [item.roleFr, agreed(item.agreedOn)] : [];
    return (
      <BusinessListItem
        key={item.id}
        className="px-4 sm:px-6"
        leading={shape ? (
          <span className={`relative block overflow-hidden rounded-control border border-dtsc-border ${shape}`}>
            {picture ? <Image src={picture} alt="" fill sizes="80px" unoptimized className={"image" in item ? "object-contain p-1" : "object-cover"} /> : null}
          </span>
        ) : undefined}
        title={name}
        openLabel={tr("Ouvrir {0}", [name])}
        onOpen={() => setEditing({ item, isNew: false, errors: {} })}
        meta={meta.filter(Boolean).join(" · ")}
        description={"quoteFr" in item ? item.quoteFr : "answerFr" in item ? item.answerFr : "exampleFr" in item ? item.exampleFr ?? undefined : "problemFr" in item ? item.problemFr : "purposeFr" in item ? item.purposeFr : "bioFr" in item ? item.bioFr ?? undefined : "altFr" in item ? item.altFr : undefined}
        status={<span className="flex flex-wrap gap-1.5">
          <StatusBadge tone={item.visible && !scheduled ? "success" : "neutral"}>{scheduled ? tr("Hors dates") : item.visible ? tr("Affiché") : tr("Masqué")}</StatusBadge>
          {same(item, before) ? null : <StatusBadge tone="warning">{before ? tr("Modifié, non publié") : tr("Nouveau, non publié")}</StatusBadge>}
          {englishMissing(item) ? <StatusBadge tone="info">{tr("Anglais à compléter")}</StatusBadge> : null}
        </span>}
        actions={canEdit ? <ActionMenu label={tr("Actions pour {0}", [name])} items={[
          { key: "edit", label: tr("Modifier"), icon: Pencil, onSelect: () => setEditing({ item, isNew: false, errors: {} }) },
          { key: "toggle", label: item.visible ? tr("Masquer") : tr("Afficher"), icon: item.visible ? EyeOff : Eye, onSelect: () => toggle(item) },
          { key: "up", label: tr("Monter"), icon: ArrowUp, disabled: position === 0, onSelect: () => move(item, -1) },
          { key: "down", label: tr("Descendre"), icon: ArrowDown, disabled: position === last, onSelect: () => move(item, 1) },
          { key: "remove", label: tr("Supprimer"), icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setItems(items.filter((entry) => entry !== item)) },
        ]} /> : undefined}
      />
    );
  }

  return <>
    <form ref={formRef} data-site-content-form={section} onSubmit={(event) => { event.preventDefault(); void publish(); }} className="dtsc-card min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-dtsc-border p-4 sm:px-6">
        <div className="min-w-0 text-sm">
          <p role="status" className="font-semibold text-dtsc-ink">{dirty ? tr("Changements non publiés") : tr("Le site est à jour")}</p>
          <p className="text-dtsc-muted">{lastChange ? tr("Publiée le {0} par {1}", [lastChange.date, lastChange.author]) : tr("Jamais modifiée depuis la Console")}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setPanel("preview")}><Eye aria-hidden="true" />{tr("Aperçu")}</Button>
          {canEdit ? <Button type="submit" disabled={!dirty || submitting}>{submitting ? tr("Publication…") : tr("Publier")}</Button> : null}
          <ActionMenu label={tr("Autres actions")} orientation="horizontal" items={[
            { key: "versions", label: tr("Versions précédentes"), icon: History, onSelect: () => setPanel("versions") },
            ...(dirty ? [{ key: "reset", label: tr("Annuler mes changements"), icon: RotateCcw, onSelect: () => setItems(published) }] : []),
            { key: "site", label: tr("Voir sur le site"), icon: ArrowUpRight, onSelect: () => window.open(siteHref, "_blank", "noopener") },
          ]} />
        </div>
      </div>
      {wording.groups.map(({ key, title }) => {
        const group = items.filter((item) => groupOf(item) === key);
        return (
          <section key={key} aria-label={title ? tr(title) : tr("Éléments de la section")} className="border-b border-dtsc-border">
            {title ? <h3 className="px-4 pt-5 text-body font-semibold text-dtsc-ink sm:px-6">{tr(title)}</h3> : null}
            {group.some(({ visible }) => visible) ? null : <p className="px-4 py-4 text-sm text-dtsc-muted sm:px-6">{tr(wording.empty)}</p>}
            {group.length ? <BusinessList ariaLabel={title ? tr(title) : tr("Éléments de la section")} className="border-y-0">{group.map((item, index) => row(item, index, group.length - 1))}</BusinessList> : null}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:px-6">
        {canEdit ? <Button type="button" variant="outline" disabled={items.length >= siteLimits[section].stored} onClick={() => setEditing({ item: blankItem(section, items), isNew: true, errors: {} })}><Plus aria-hidden="true" />{tr(wording.add)}</Button>
          : <p className="text-sm text-dtsc-muted">{tr("Vous pouvez consulter ces informations, pas les modifier.")}</p>}
      </div>
    </form>

      {editing ? <SiteItemDialog key={editing.item.id} section={section} others={items.filter(({ id }) => id !== editing.item.id)} item={editing.item} isNew={editing.isNew} canEdit={canEdit} initialErrors={editing.errors} onClose={() => setEditing(null)} onSave={(item) => { replace(item); setEditing(null); }} /> : null}
      {panel === "preview" ? <SitePreview section={section} items={items as SiteItems[SiteSection]} onClose={() => setPanel(null)} /> : null}
      <Dialog open={panel === "versions"} title={tr("Versions précédentes")} description={tr("Reprendre une version la remet dans la liste. Le site ne change qu’après « Publier ».")} onClose={() => setPanel(null)}>
        {versions.length || original ? (
          <BusinessList ariaLabel={tr("Versions précédentes")}>
            {versions.map((version, index) => (
              <BusinessListItem key={version.id} title={version.date} meta={version.author} description={version.reason}
                status={index === 0 ? <StatusBadge tone="success">{tr("En ligne")}</StatusBadge> : undefined}
                actions={canEdit && index > 0 ? <Button type="button" variant="outline" onClick={() => take(version.items)}>{tr("Reprendre")}</Button> : undefined} />
            ))}
            {original ? <BusinessListItem title={tr("Contenu d’origine")} meta={tr("Ce qui est livré avec le site")} actions={canEdit ? <Button type="button" variant="outline" onClick={() => take(original)}>{tr("Reprendre")}</Button> : undefined} /> : null}
          </BusinessList>
        ) : <p className="text-body text-dtsc-muted">{tr("Aucune version pour l’instant : elles apparaissent ici après chaque publication.")}</p>}
      </Dialog>
  </>;
}

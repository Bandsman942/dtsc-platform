"use client";

import { Eye, Globe2, History, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { ChoiceChip, ViewSwitch } from "@/components/workspace/view-switch";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { sanitizeRichHtml } from "@/lib/rich-content";

export type Publication = {
  id: string; authorId: string | null; title: string; slug: string; category: string; excerpt: string; content: string; coverLabel: string | null; locale: string;
  seoJson?: unknown; archivedAt?: string | null; published: boolean; createdAt: string; updatedAt: string; author?: { name: string } | null;
};
type Version = { version: number; title: string; category: string; createdAt: string };
type Field = "title" | "slug" | "excerpt" | "content";

const CATEGORIES = ["RESSOURCE", "ARTICLE", "GUIDE", "CAS_PRATIQUE", "DEMONSTRATION", "PROJET", "ANNONCE", "REFLEXION_BUSINESS_TECH"];
const FORM = "publication-editor";

/** « L’offre d’été 2027 » → « l-offre-d-ete-2027 ». */
const slugOf = (title: string) => title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/, "");
const seoOf = (publication: Publication | null, key: "title" | "description") => {
  const seo = publication?.seoJson;
  const value = seo && typeof seo === "object" && !Array.isArray(seo) ? (seo as Record<string, unknown>)[key] : null;
  return typeof value === "string" ? value : "";
};

/** One editor for a new text and for a page already online. Its buttons say what the site will show. */
export function PublicationEditor({ publication, siteUrl, canPublish, onClose }: { publication: Publication | null; siteUrl: string; canPublish: boolean; onClose: () => void }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const running = useRef(false);
  const [title, setTitle] = useState(publication?.title ?? "");
  const [slug, setSlug] = useState(publication?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(publication));
  const [locale, setLocale] = useState(publication?.locale === "en" ? "en" : "fr");
  const [excerpt, setExcerpt] = useState(publication?.excerpt ?? "");
  const [html, setHtml] = useState(publication?.content ?? "");
  const [dirty, setDirty] = useState(false);
  const [reading, setReading] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[] | "loading" | "error" | null>(null);
  const online = Boolean(publication?.published);

  async function close() {
    if (pending) return;
    if (dirty) {
      const { confirmed } = await confirmSensitiveAction({
        title: tr("Quitter l’éditeur ?"), description: tr("Vos modifications non enregistrées seront perdues."),
        confirmLabel: tr("Quitter sans enregistrer"), cancelLabel: tr("Continuer la rédaction"), tone: "warning",
      });
      if (!confirmed) return;
    }
    onClose();
  }

  /** The buttons are far from the field: the person is taken to what is missing. */
  function showFirstError() {
    setReading(false);
    window.setTimeout(() => {
      const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    }, 50);
  }

  async function save(published: boolean, over?: string) {
    if (!form.current || running.current) return;
    const values = Object.fromEntries(new FormData(form.current).entries()) as Record<string, string>;
    const text = (values.content ?? "").trim();
    const found: typeof errors = {
      ...(title.trim().length < 3 ? { title: tr("Écrivez un titre d’au moins 3 caractères.") } : {}),
      ...(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 ? {} : { slug: tr("Utilisez des lettres sans accent, des chiffres et des tirets.") }),
      ...(excerpt.trim().length < 20 ? { excerpt: tr("Le résumé demande au moins 20 caractères.") } : {}),
      ...(text.length < 80 ? { content: tr("Le texte demande au moins 80 caractères.") } : text.length > 12_000 ? { content: tr("Le texte dépasse 12 000 caractères.") } : {}),
    };
    setErrors(found);
    if (Object.keys(found).length) { showFirstError(); return; }
    if (online && !published) {
      const { confirmed } = await confirmSensitiveAction({ title: tr("Retirer cette page du site ?"), description: tr("Les visiteurs ne la verront plus. Le texte reste ici, en brouillon."), confirmLabel: tr("Retirer du site"), cancelLabel: tr("Annuler"), tone: "warning" });
      if (!confirmed) return;
    }
    running.current = true;
    setPending(true);
    const response = await fetch(publication ? `/api/admin/publications/${publication.id}` : "/api/admin/publications", {
      method: publication ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, title: title.trim(), slug, excerpt: excerpt.trim(), locale, content: text, published, ...(publication ? { expectedUpdatedAt: over ?? publication.updatedAt } : {}) }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { reasonCode?: string; updatedAt?: string | null } | null;
    running.current = false;
    setPending(false);
    if (response?.ok) {
      toastSuccess(!published ? (online ? tr("Page retirée du site. Le texte est en brouillon.") : tr("Brouillon enregistré.")) : online ? tr("Page mise à jour sur le site.") : tr("Page en ligne."));
      onClose();
      router.refresh();
    } else if (body?.reasonCode === "CONCURRENT_MODIFICATION" && body.updatedAt) setConflict(body.updatedAt);
    else if (body?.reasonCode === "SLUG_TAKEN") { setErrors({ slug: tr("Cette adresse est déjà prise. Choisissez-en une autre.") }); showFirstError(); }
    else toastError(response ? tr("La publication n’est pas enregistrée. Votre texte est conservé : réessayez.") : tr("Connexion interrompue. Votre texte est conservé : réessayez."));
  }

  async function loadVersions() {
    if (!publication || Array.isArray(versions) || versions === "loading") return;
    setVersions("loading");
    const response = await fetch(`/api/admin/publications/${publication.id}/versions`, { cache: "no-store" }).catch(() => null);
    const body = await response?.json().catch(() => null) as { versions?: Version[] } | null;
    setVersions(response?.ok && body?.versions ? body.versions : "error");
  }
  async function restore(version: number) {
    if (!publication || running.current) return;
    const { confirmed } = await confirmSensitiveAction({
      title: tr("Reprendre la version {0} ?", [version]),
      description: online ? tr("Son texte remplace aussitôt celui de la page en ligne. La version actuelle reste dans l’historique.") : tr("Son texte remplace le brouillon. La version actuelle reste dans l’historique."),
      confirmLabel: tr("Reprendre cette version"), cancelLabel: tr("Annuler"), tone: "warning",
    });
    if (!confirmed) return;
    running.current = true;
    const response = await fetch(`/api/admin/publications/${publication.id}/restore`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version }) }).catch(() => null);
    running.current = false;
    if (!response?.ok) { toastError(tr("Cette version n’a pas été reprise. Réessayez.")); return; }
    toastSuccess(tr("Version {0} reprise.", [version]));
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open title={publication ? tr("Modifier la publication") : tr("Nouvelle publication")} presentation="editor" className="sm:max-w-[min(96vw,72rem)]" onClose={() => void close()}
      footer={<>
        {canPublish && online
          ? <Button type="button" variant="outline" disabled={pending} onClick={() => void save(false)}>{tr("Retirer du site")}</Button>
          : <Button type="button" variant={canPublish ? "outline" : "default"} disabled={pending} onClick={() => void save(false)}><Save aria-hidden="true" />{tr("Enregistrer le brouillon")}</Button>}
        {canPublish ? <Button type="button" disabled={pending} onClick={() => void save(true)}><Globe2 aria-hidden="true" />{pending ? tr("Enregistrement…") : online ? tr("Mettre à jour la page") : tr("Mettre en ligne")}</Button> : null}
      </>}
    >
      <div className="min-w-0 space-y-5 px-3 py-3 sm:px-2">
        <ViewSwitch label={tr("Affichage")} items={[{ label: tr("Rédiger"), active: !reading, onSelect: () => setReading(false) }, { label: tr("Aperçu"), active: reading, onSelect: () => setReading(true) }]} />
        {conflict ? (
          <div role="alert" data-publication-conflict className="min-w-0 space-y-3 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4 text-sm text-dtsc-ink">
            <p>{tr("Une autre personne a enregistré cette publication pendant votre rédaction. Rien n’est perdu : votre texte est toujours ici, et le sien est dans l’historique.")}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={`/admin/content/preview/${publication?.id}`} target="_blank" rel="noopener noreferrer" className="min-h-11"><Eye aria-hidden="true" />{tr("Lire sa version")}</a></Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => { const date = conflict; setConflict(null); void save(online, date); }}>{tr("Garder la mienne")}</Button>
            </div>
          </div>
        ) : null}
        {!canPublish ? <p className="text-sm text-dtsc-muted">{tr("Votre texte est enregistré en brouillon, sous votre nom. Un administrateur le relit et le met en ligne.")}</p> : null}

        {reading ? (
          <article data-publication-preview lang={locale} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-4 sm:p-6">
            <h3 className="break-words text-title text-dtsc-ink">{title || tr("Sans titre")}</h3>
            <p className="mt-2 break-words text-body text-dtsc-muted">{excerpt}</p>
            <div className="dtsc-publication-content mt-5 min-w-0 break-words text-sm text-dtsc-ink" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }} />
          </article>
        ) : null}

        <form id={FORM} ref={form} hidden={reading} onSubmit={(event) => event.preventDefault()} onChange={() => setDirty(true)} className="grid min-w-0 gap-5 [&[hidden]]:hidden">
          <FormField label={tr("Titre")} required error={errors.title}><Input name="title" value={title} maxLength={180} onChange={(event) => { setTitle(event.target.value); if (!slugTouched) setSlug(slugOf(event.target.value)); }} /></FormField>
          <div className="grid min-w-0 gap-5 sm:grid-cols-2">
            <fieldset className="min-w-0"><legend className="mb-1.5 text-meta font-medium text-dtsc-ink">{tr("Langue du texte")}</legend><div className="flex flex-wrap gap-2">
              <ChoiceChip name="textLanguage" checked={locale === "fr"} onChange={() => { setLocale("fr"); setDirty(true); }}>{tr("Français")}</ChoiceChip>
              <ChoiceChip name="textLanguage" checked={locale === "en"} onChange={() => { setLocale("en"); setDirty(true); }}>{tr("Anglais")}</ChoiceChip>
            </div></fieldset>
            <FormField label={tr("Catégorie")} hint={tr("Elle range la page dans la liste des ressources.")}>
              <select name="category" defaultValue={publication?.category ?? "RESSOURCE"} className={`min-h-11 ${control}`}>{CATEGORIES.map((category) => <option key={category} value={category}>{trStatus(category)}</option>)}</select>
            </FormField>
          </div>
          <FormField label={tr("Résumé")} hint={tr("Une ou deux phrases, montrées dans la liste des ressources et par les moteurs de recherche.")} required error={errors.excerpt}><Input multiline rows={3} name="excerpt" maxLength={500} value={excerpt} onChange={(event) => setExcerpt(event.target.value)} /></FormField>
          <div className="min-w-0 space-y-1.5">
            <p className="text-meta font-medium text-dtsc-ink">{tr("Texte")}</p>
            <RichTextEditor
              textName="content" htmlName="contentHtml" defaultValue={publication?.content ?? ""} allowVideoEmbed allowImageUpload minHeightClassName="min-h-[40dvh]" maxHeightClassName="max-h-[70dvh]"
              onContentChange={(content) => { setHtml(content.html); setDirty(true); }} placeholder={tr("Écrivez ici, ou collez un texte déjà mis en forme.")}
            />
            {errors.content ? <p role="alert" className="text-sm text-dtsc-danger">{errors.content}</p> : null}
          </div>
          <details open={Boolean(errors.slug) || undefined} className="min-w-0 border-t border-dtsc-border">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-dtsc-ink">{tr("Adresse et moteurs de recherche")}</summary>
            <div className="grid min-w-0 gap-5 pb-2">
              <FormField label={tr("Adresse de la page")} hint={online ? tr("Page en ligne : changer l’adresse casse les liens déjà partagés.") : `${siteUrl}${slug || "…"}`} required error={errors.slug}><Input name="slug" value={slug} maxLength={140} autoCapitalize="none" spellCheck={false} onChange={(event) => { setSlugTouched(true); setSlug(event.target.value.toLowerCase()); }} /></FormField>
              <FormField label={tr("Étiquette au-dessus du titre")} hint={tr("Facultatif. Par exemple : Étude, Santé.")}><Input name="coverLabel" maxLength={80} defaultValue={publication?.coverLabel ?? ""} /></FormField>
              <FormField label={tr("Titre pour les moteurs de recherche")} hint={tr("Facultatif. Sans lui, le titre de la page est repris.")}><Input name="seoTitle" maxLength={180} defaultValue={seoOf(publication, "title")} /></FormField>
              <FormField label={tr("Description pour les moteurs de recherche")} hint={tr("Facultatif. Sans elle, le résumé est repris.")}><Input multiline rows={3} name="seoDescription" maxLength={500} defaultValue={seoOf(publication, "description")} /></FormField>
            </div>
          </details>
          {publication && canPublish ? (
            <details className="min-w-0 border-t border-dtsc-border" onToggle={(event) => { if (event.currentTarget.open) void loadVersions(); }}>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-dtsc-ink">{tr("Versions précédentes")}</summary>
              {versions === "loading" ? <p role="status" className="py-2 text-sm text-dtsc-muted">{tr("Chargement…")}</p> : null}
              {versions === "error" ? <p role="alert" className="py-2 text-sm text-dtsc-danger">{tr("Les versions ne sont pas disponibles pour le moment.")}</p> : null}
              {Array.isArray(versions) ? (
                <ol className="divide-y divide-dtsc-border">
                  {versions.map((item) => (
                    <li key={item.version} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                      <p className="min-w-0 break-words text-sm text-dtsc-ink">{tr("Version {0}", [item.version])} · {item.title}<span className="block text-meta text-dtsc-muted">{new Date(item.createdAt).toLocaleString(dateLocale, { dateStyle: "medium", timeStyle: "short" })}</span></p>
                      <Button type="button" variant="outline" aria-label={tr("Reprendre la version {0}", [item.version])} onClick={() => void restore(item.version)}><History aria-hidden="true" />{tr("Reprendre")}</Button>
                    </li>
                  ))}
                  {versions.length ? null : <li className="py-3 text-sm text-dtsc-muted">{tr("Aucune version enregistrée.")}</li>}
                </ol>
              ) : null}
            </details>
          ) : null}
        </form>
      </div>
    </Dialog>
  );
}

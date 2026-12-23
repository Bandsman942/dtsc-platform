"use client";

import { StatusBadge } from "@/components/workspace/status-badge";
import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Edit3, Eye, Globe2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { sanitizeRichHtml } from "@/lib/rich-content";
import { confirmSensitiveAction } from "@/lib/client-confirmation";

type Publication = {
  id: string;
  authorId: string | null;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  coverLabel: string | null;
  seoJson?: unknown;
  archivedAt?: string | null;
  published: boolean;
  createdAt: string;
  updatedAt: string;
  author?: {
    name: string;
    email: string;
  } | null;
};

type PublicationVersionSummary = {
  version: number;
  title: string;
  category: string;
  archivedAt?: string | null;
  published: boolean;
  createdAt: string;
};

const versionCopy = {
  section: "Historique des versions",
  load: "Afficher les versions",
  loading: "Chargement de l’historique…",
  empty: "Aucune version enregistrée.",
  restore: "Restaurer cette version",
  restoreTitle: "Restaurer une ancienne version ?",
  restoreDescription: "Le contenu public sera remplacé par cette version. Une nouvelle version conservera l’historique.",
  confirmed: "Version restaurée.",
  failed: "Restauration refusée. Vérifiez vos autorisations ou la version.",
} as const;

type PublicationDraft = Pick<Publication, "title" | "slug" | "category" | "excerpt" | "coverLabel" | "published"> & {
  content: string;
  contentHtml: string;
  seoTitle: string;
  seoDescription: string;
};

const categories = ["RESSOURCE", "ARTICLE", "GUIDE", "CAS_PRATIQUE", "DEMONSTRATION", "PROJET", "ANNONCE", "REFLEXION_BUSINESS_TECH"];
const seoLabels = {
  section: "Référencement (SEO) · facultatif",
  title: "Titre SEO",
  description: "Description SEO",
} as const;

export function PublicPublicationsManager({
  publications,
  currentUserId,
  canCreateDrafts = false,
  canPublish = false,
  canDelete = false,
}: {
  publications: Publication[];
  currentUserId: string;
  canCreateDrafts?: boolean;
  canPublish?: boolean;
  canDelete?: boolean;
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const router = useRouter();
  const [items, setItems] = useState(publications);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Publication | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [editingDirty, setEditingDirty] = useState(false);
  const [versionHistory, setVersionHistory] = useState<PublicationVersionSummary[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<PublicationDraft | null>(null);
  const editingFormRef = useRef<HTMLFormElement | null>(null);
  const [confirmEditSave, setConfirmEditSave] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Publication | null>(null);
  const [createPreviewHtml, setCreatePreviewHtml] = useState("");
  const [editingPreviewHtml, setEditingPreviewHtml] = useState("");
  useToastMessage(message);
  const getPublicationSearchText = useCallback((publication: Publication) => {
    return [
      publication.title,
      publication.slug,
      publication.excerpt,
      publication.category,
      trStatus(publication.category),
      publication.published ? "publie publié publication" : "brouillon draft",
      publication.createdAt,
      publication.updatedAt,
      publication.author?.name,
      publication.author?.email,
    ].join(" ");
  }, [trStatus]);
  const publicationList = useSmartList({
    items,
    pageSize: 5,
    getSearchText: getPublicationSearchText,
  });
  const canEditPublication = useCallback((publication: Publication) => {
    return canPublish || (!publication.published && publication.authorId === currentUserId);
  }, [canPublish, currentUserId]);

  async function confirmDiscardIfDirty(dirty: boolean) {
    if (!dirty) return true;
    const result = await confirmSensitiveAction({
      title: tr("Quitter l’éditeur ?"),
      description: tr("Vos modifications non enregistrées seront perdues."),
      confirmLabel: tr("Quitter sans enregistrer"),
      cancelLabel: tr("Continuer la rédaction"),
      tone: "warning",
    });
    return result.confirmed;
  }

  async function loadVersionHistory(publicationId: string) {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await fetch("/api/admin/publications/" + publicationId + "/versions", { cache: "no-store" });
      if (!response.ok) throw new Error("History unavailable");
      const data = await response.json() as { versions: PublicationVersionSummary[] };
      setVersionHistory(data.versions);
    } catch {
      setHistoryError(tr("Impossible de consulter cet historique."));
    } finally {
      setHistoryLoading(false);
    }
  }

  async function restoreVersion(publication: Publication, version: number) {
    if (!canPublish || restoringVersion !== null) return;
    const decision = await confirmSensitiveAction({
      title: tr(versionCopy.restoreTitle),
      description: tr(versionCopy.restoreDescription),
      tone: "warning",
      confirmLabel: tr("Restaurer"),
      cancelLabel: tr("Annuler"),
    });
    if (!decision.confirmed) return;
    setRestoringVersion(version);
    try {
      const response = await fetch("/api/admin/publications/" + publication.id + "/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      if (!response.ok) {
        setMessage(tr(versionCopy.failed));
        return;
      }
      const body = await response.json() as { publication?: Publication };
      const restoredPublication = body.publication;
      if (restoredPublication) {
        setItems((current) => current.map((item) => item.id === publication.id ? { ...item, ...restoredPublication } : item));
      }
      setEditing(null);
      setEditingDraft(null);
      setEditingDirty(false);
      setVersionHistory(null);
      setMessage(tr(versionCopy.confirmed));
      router.refresh();
    } catch {
      setMessage(tr(versionCopy.failed));
    } finally {
      setRestoringVersion(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, publicationId?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch(publicationId ? `/api/admin/publications/${publicationId}` : "/api/admin/publications", {
      method: publicationId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, published: canPublish && payload.published === "on" }),
    });

    const body = (await response.json().catch(() => null)) as { publication?: Publication } | null;
    setMessage(response.ok ? tr("Publication publique enregistrée.") : tr("Impossible d'enregistrer cette publication."));
    if (response.ok) {
      form.reset();
      if (body?.publication) {
        const savedPublication = body.publication;
        setItems((current) =>
          publicationId
            ? current.map((publication) => publication.id === savedPublication.id ? savedPublication : publication)
            : [savedPublication, ...current]
        );
      }
      setEditing(null);
      setShowCreate(false);
      setCreateDirty(false);
      setEditingDirty(false);
      setEditingDraft(null);
      setCreatePreviewHtml("");
      setEditingPreviewHtml("");
      router.refresh();
    }
  }

  async function remove(publication: Publication) {
    const response = await fetch(`/api/admin/publications/${publication.id}`, { method: "DELETE" });
    setMessage(response.ok ? tr("Publication archivée.") : tr("Impossible d’archiver cette publication."));
    if (response.ok) {
      setItems((current) => current.filter((item) => item.id !== publication.id));
      setPendingDelete(null);
      router.refresh();
    }
  }

  return (
    <section className="dtsc-card p-6">
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,0.4fr)_minmax(0,1fr)]">
        <div>
          <p className="text-sm font-black uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">{tr("Publications publiques")}</p>
          <h2 className="mt-2 text-2xl font-black text-dtsc-ink">{tr("Contenus administrables pour les pages publiques")}</h2>
          <p className="mt-3 text-sm leading-6 text-dtsc-muted">
            {tr("Réservez ici les articles, guides, annonces publiques, projets ou cas pratiques qui alimenteront la page Ressources. Les publications non publiées restent en brouillon.")}
          </p>
          <Button type="button" disabled={!canCreateDrafts} onClick={() => { setCreateDirty(false); setShowCreate(true); }} className="mt-6 w-full rounded-xl bg-dtsc-action px-5 py-3 text-dtsc-action-text">
            <Edit3 className="h-4 w-4" />
            {tr("Rédiger une publication")}
          </Button>
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-sm font-black uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">{tr("Catalogue public")}</p>
            <h3 className="mt-2 text-xl font-black text-dtsc-ink">{tr("Articles publiés et brouillons")}</h3>
            <p className="mt-2 text-sm leading-6 text-dtsc-muted">
              {tr("Recherchez instantanément par titre, statut, catégorie ou slug, puis parcourez la liste paginée.")}
            </p>
          </div>
          {items.length > 0 && (
            <ListControls
              query={publicationList.query}
              onQueryChange={publicationList.setQuery}
              page={publicationList.page}
              pageCount={publicationList.pageCount}
              totalCount={publicationList.totalCount}
              filteredCount={publicationList.filteredCount}
              placeholder={tr("Rechercher un article, brouillon, statut ou slug...")}
              onPageChange={publicationList.setPage}
            />
          )}
          {publicationList.paginatedItems.map((publication) => (
            <article key={publication.id} className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{trStatus(publication.category)} · {publication.archivedAt ? tr("Archivé") : publication.published ? tr("Publié") : tr("Brouillon")}</p>
                  <h3 className="mt-1 font-black text-dtsc-ink">{publication.title}</h3>
                  <p className="mt-1 text-xs text-dtsc-muted">/{publication.slug}</p>
                  <p className="mt-2 text-xs font-semibold leading-5 text-dtsc-muted">
                    {publication.archivedAt ? tr("Archivé") : publication.published ? tr("Publié") : tr("Mis en brouillon")} {tr("par")} {publication.author?.name || "DTSC"} · {formatPublicationDate(publication.updatedAt || publication.createdAt, dateLocale)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => window.open(`/admin/content/preview/${publication.id}`, "_blank", "noopener,noreferrer")} className="rounded-xl" aria-label={tr("Prévisualiser")}><Eye className="h-4 w-4" /></Button>
                  <Button type="button" variant="outline" disabled={!canEditPublication(publication)} onClick={() => {
                    setEditing(publication);
                    setEditingDirty(false);
                    setVersionHistory(null);
                    setHistoryError("");
                    setEditingDraft({
                      seoTitle: typeof publication.seoJson === "object" && publication.seoJson && !Array.isArray(publication.seoJson) && typeof (publication.seoJson as Record<string, unknown>).title === "string" ? (publication.seoJson as { title: string }).title : "",
                      seoDescription: typeof publication.seoJson === "object" && publication.seoJson && !Array.isArray(publication.seoJson) && typeof (publication.seoJson as Record<string, unknown>).description === "string" ? (publication.seoJson as { description: string }).description : "",
                      title: publication.title,
                      slug: publication.slug,
                      category: publication.category,
                      excerpt: publication.excerpt,
                      coverLabel: publication.coverLabel,
                      content: publication.content,
                      contentHtml: publication.content,
                      published: publication.published,
                    });
                    setEditingPreviewHtml(publication.content);
                  }} className="rounded-xl">
                    <Edit3 className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="outline" disabled={!canDelete} onClick={() => setPendingDelete(publication)} className="rounded-xl text-red-700 dark:text-red-300">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-sm leading-6 text-dtsc-muted">{publication.excerpt}</p>
            </article>
          ))}
          {items.length > 0 && publicationList.filteredCount === 0 && (
            <p className="rounded-2xl border border-dtsc-border bg-dtsc-page p-5 text-sm text-dtsc-muted">
              {tr("Aucun contenu ne correspond à cette recherche.")}
            </p>
          )}
          {!items.length && <EmptyState compact title={tr("Aucune publication publique enregistrée.")} />}
        </div>
      </div>

      <Dialog
        open={showCreate}
        title={tr("Studio éditorial · nouvelle publication")}
        description={tr("Préparez votre article, ajoutez des médias, vérifiez son aperçu et enregistrez selon vos autorisations.")}
        presentation="editor"
        className="sm:max-w-[min(96vw,84rem)]"
        onClose={() => { void (async () => {
          if (!(await confirmDiscardIfDirty(createDirty))) return;
          setShowCreate(false); setCreateDirty(false); setCreatePreviewHtml("");
        })(); }}
      >
        <form onSubmit={(event) => submit(event)} onChangeCapture={() => setCreateDirty(true)} onInputCapture={() => setCreateDirty(true)} className="grid min-w-0 gap-4 px-1 pb-5 sm:px-2">
            <Input name="title" placeholder={tr("Titre de la publication")} required disabled={!canCreateDrafts} />
            <Input name="slug" placeholder={tr("slug-url-sans-accents")} pattern="[a-z0-9]+(-[a-z0-9]+)*" required disabled={!canCreateDrafts} />
            <div className="grid gap-3 sm:grid-cols-2">
              <select name="category" disabled={!canCreateDrafts} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-ink">
                {categories.map((category) => (
                  <option key={category} value={category}>{trStatus(category)}</option>
                ))}
              </select>
              <Input name="coverLabel" placeholder={tr("Label visuel court")} disabled={!canCreateDrafts} />
            </div>
            <textarea name="excerpt" placeholder={tr("Résumé court pour le catalogue et les moteurs de recherche")} disabled={!canCreateDrafts} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" required />
            <details className="rounded-xl border border-dtsc-border px-4 py-3">
              <summary className="min-h-11 py-3 cursor-pointer text-sm font-semibold text-dtsc-blue">{tr(seoLabels.section)}</summary>
              <div className="mt-4 grid gap-3">
                <Input name="seoTitle" placeholder={tr(seoLabels.title)} aria-label={tr(seoLabels.title)} maxLength={180} disabled={!canCreateDrafts} />
                <textarea name="seoDescription" placeholder={tr(seoLabels.description)} aria-label={tr(seoLabels.description)} maxLength={500} disabled={!canCreateDrafts} className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
              </div>
            </details>
            <RichTextEditor
              minHeightClassName="min-h-[40dvh]"
              maxHeightClassName="max-h-[70dvh]"
              allowVideoEmbed
              textName="content"
              htmlName="contentHtml"
              disabled={!canCreateDrafts}
              allowImageUpload
              onContentChange={({ html }) => setCreatePreviewHtml(html)}
              placeholder={tr("Contenu long de la publication. Collez ici un texte déjà mis en forme ou rédigez avec la barre d'outils.")}
            />
            <PublicationPreview html={createPreviewHtml} />
            <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
              {tr("Publier sur la page Ressources")}
              <input name="published" type="checkbox" disabled={!canPublish} className="h-4 w-4 accent-cyan-500" />
            </label>
            {!canPublish && (
              <p className="text-xs leading-5 text-dtsc-muted">
                {tr("Votre contribution sera enregistrée en brouillon sous votre nom. Seul un administrateur peut la publier ou la supprimer.")}
              </p>
            )}
            <Button disabled={!canCreateDrafts} title={canCreateDrafts ? tr("Enregistrer un brouillon public.") : tr("Création de brouillon désactivée par l'administrateur.")} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">
              <Globe2 className="h-4 w-4" />
              {canPublish ? tr("Enregistrer la publication") : tr("Enregistrer en brouillon")}
            </Button>
          </form>
      </Dialog>

      <Dialog open={Boolean(editing)} title={tr("Modifier la publication")} presentation="editor" className="sm:max-w-[min(96vw,84rem)]" onClose={() => { void (async () => {
        if (!(await confirmDiscardIfDirty(editingDirty))) return;
        setEditingDirty(false);
        setEditing(null);
        setEditingDraft(null);
        setEditingPreviewHtml("");
        setConfirmEditSave(false);
      })(); }}>
        {editing && editingDraft && (
          <form
            ref={editingFormRef}
            onChangeCapture={() => setEditingDirty(true)}
            onInputCapture={() => setEditingDirty(true)}
            onSubmit={(event) => {
              event.preventDefault();
              setConfirmEditSave(true);
            }}
            className="grid min-w-0 gap-4 px-1 pb-5 sm:px-2"
          >
            <Input name="title" value={editingDraft.title} onChange={(event) => setEditingDraft((current) => current ? { ...current, title: event.target.value } : current)} required disabled={!canEditPublication(editing)} />
            <Input name="slug" value={editingDraft.slug} onChange={(event) => setEditingDraft((current) => current ? { ...current, slug: event.target.value } : current)} pattern="[a-z0-9]+(-[a-z0-9]+)*" required disabled={!canEditPublication(editing)} />
            <select name="category" value={editingDraft.category} onChange={(event) => setEditingDraft((current) => current ? { ...current, category: event.target.value } : current)} disabled={!canEditPublication(editing)} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-ink">
              {categories.map((category) => (
                <option key={category} value={category}>{trStatus(category)}</option>
              ))}
            </select>
            <Input name="coverLabel" value={editingDraft.coverLabel || ""} onChange={(event) => setEditingDraft((current) => current ? { ...current, coverLabel: event.target.value } : current)} disabled={!canEditPublication(editing)} />
            <textarea name="excerpt" value={editingDraft.excerpt} onChange={(event) => setEditingDraft((current) => current ? { ...current, excerpt: event.target.value } : current)} disabled={!canEditPublication(editing)} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" required />
            <details className="rounded-xl border border-dtsc-border px-4 py-3">
              <summary className="min-h-11 py-3 cursor-pointer text-sm font-semibold text-dtsc-blue">{tr(seoLabels.section)}</summary>
              <div className="mt-4 grid gap-3">
                <Input name="seoTitle" maxLength={180} placeholder={tr(seoLabels.title)} aria-label={tr(seoLabels.title)} value={editingDraft.seoTitle} onChange={(event) => setEditingDraft((current) => current ? { ...current, seoTitle: event.target.value } : current)} disabled={!canEditPublication(editing)} />
                <textarea name="seoDescription" maxLength={500} placeholder={tr(seoLabels.description)} aria-label={tr(seoLabels.description)} value={editingDraft.seoDescription} onChange={(event) => setEditingDraft((current) => current ? { ...current, seoDescription: event.target.value } : current)} disabled={!canEditPublication(editing)} className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
              </div>
            </details>
            <RichTextEditor
              key={editing.id}
              minHeightClassName="min-h-[40dvh]"
              maxHeightClassName="max-h-[70dvh]"
              allowVideoEmbed
              textName="content"
              htmlName="contentHtml"
              defaultValue={editingDraft.contentHtml || editingDraft.content}
              disabled={!canEditPublication(editing)}
              allowImageUpload
              onContentChange={(content) => {
                setEditingDraft((current) => current ? { ...current, content: content.text, contentHtml: content.html } : current);
                setEditingPreviewHtml(content.html);
              }}
              placeholder={tr("Contenu long de la publication")}
            />
            <PublicationPreview html={editingPreviewHtml} />
            {canPublish ? (
              <details className="rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3">
                <summary className="min-h-11 py-3 cursor-pointer font-semibold text-dtsc-blue">{tr(versionCopy.section)}</summary>
                <div className="mt-4">
                  <Button type="button" variant="outline" disabled={historyLoading} onClick={() => void loadVersionHistory(editing.id)}>
                    {historyLoading ? tr(versionCopy.loading) : tr(versionCopy.load)}
                  </Button>
                  {historyError ? <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{historyError}</p> : null}
                  {versionHistory ? (
                    versionHistory.length ? (
                      <ol className="mt-4 divide-y divide-dtsc-border">
                        {versionHistory.map((version) => (
                          <li key={version.version} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-dtsc-ink">V{version.version} · {version.title}</p>
                              <p className="mt-1 text-xs text-dtsc-muted">{formatPublicationDate(version.createdAt, dateLocale)} · {trStatus(version.category)}</p>
                            </div>
                            <Button type="button" variant="outline"
                              disabled={restoringVersion !== null}
                              onClick={() => void restoreVersion(editing, version.version)}
                              aria-label={tr(versionCopy.restore) + " " + version.version}>
                              {tr(versionCopy.restore)}
                            </Button>
                          </li>
                        ))}
                      </ol>
                    ) : <p className="mt-3 text-sm text-dtsc-muted">{tr(versionCopy.empty)}</p>
                  ) : null}
                </div>
              </details>
            ) : null}

            <p className="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-700 dark:text-cyan-100">{tr("Vous modifiez une copie locale. La publication publique sera synchronisée uniquement après confirmation.")}</p>
            <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
              {tr("Publié")}
              <input name="published" type="checkbox" checked={editingDraft.published} onChange={(event) => setEditingDraft((current) => current ? { ...current, published: event.target.checked } : current)} disabled={!canPublish} className="h-4 w-4 accent-cyan-500" />
            </label>
            <Button disabled={!canEditPublication(editing)} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{tr("Enregistrer")}</Button>
          </form>
        )}
      </Dialog>

      <Dialog
        open={confirmEditSave}
        title={tr("Confirmer la modification")}
        description={tr("Cette action modifiera le contenu public visible ou préparé pour la page Ressources.")}
        onClose={() => setConfirmEditSave(false)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setConfirmEditSave(false)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">
              {tr("Annuler")}
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-dtsc-action text-dtsc-action-text"
              onClick={() => {
                if (editing && editingFormRef.current) {
                  const submitEvent = { preventDefault() {}, currentTarget: editingFormRef.current } as FormEvent<HTMLFormElement>;
                  submit(submitEvent, editing.id);
                  setConfirmEditSave(false);
                }
              }}
            >
              {tr("Confirmer la modification")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">{tr("Vérifiez le titre, le statut publié/brouillon et le contenu avant de confirmer.")}</p>
      </Dialog>

      <Dialog
        open={Boolean(pendingDelete)}
        title={tr("Confirmer la suppression")}
        description={tr("Cette action supprimera définitivement la publication publique sélectionnée.")}
        onClose={() => setPendingDelete(null)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">
              {tr("Annuler")}
            </Button>
            <Button type="button" variant="destructive" onClick={() => pendingDelete && remove(pendingDelete)} className="rounded-xl">
              {tr("Supprimer définitivement")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">
          {pendingDelete ? tr("Vous allez supprimer \"{0}\". Cette publication ne sera plus disponible dans les ressources publiques.", [pendingDelete.title]) : ""}
        </p>
      </Dialog>
    </section>
  );
}

function formatPublicationDate(value: string, dateLocale: string) {
  return new Date(value).toLocaleString(dateLocale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PublicationPreview({ html }: { html: string }) {
  const { tr } = useConsoleCopy();
  const cleanHtml = sanitizeRichHtml(html);

  if (!cleanHtml) {
    return (
      <div className="rounded-2xl border border-dashed border-dtsc-border bg-dtsc-page p-4 text-sm text-dtsc-muted">
        {tr("L'aperçu public apparaîtra ici dès que le contenu sera rédigé ou qu'une image sera ajoutée.")}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{tr("Aperçu public")}</p>
        <StatusBadge>{tr("Avant publication")}</StatusBadge>
      </div>
      <div
        className="dtsc-publication-content max-h-[420px] overflow-y-auto rounded-xl border border-dtsc-border bg-dtsc-surface p-4 text-sm"
        dangerouslySetInnerHTML={{ __html: cleanHtml }}
      />
    </div>
  );
}

"use client";

import { Archive, Edit3, ExternalLink, Eye, FileText, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { PublicationEditor, type Publication } from "@/components/admin/publication-editor";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";

/** The publications of the site. Archiving takes a page off the site and loses nothing. */
export function PublicPublicationsManager({ publications, currentUserId, siteUrl, canCreateDrafts = false, canPublish = false, canDelete = false }: {
  publications: Publication[];
  currentUserId: string;
  /** Address of the articles, ending with « / ». */
  siteUrl: string;
  canCreateDrafts?: boolean;
  canPublish?: boolean;
  canDelete?: boolean;
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const router = useRouter();
  const running = useRef(false);
  const [open, setOpen] = useState<Publication | "new" | null>(null);
  const mayEdit = (publication: Publication) => !publication.archivedAt && (canPublish || (!publication.published && publication.authorId === currentUserId));
  const preview = (publication: Publication) => { window.open(`/admin/content/preview/${publication.id}`, "_blank", "noopener,noreferrer"); };

  async function change(publication: Publication, init: RequestInit, done: string) {
    if (running.current) return;
    running.current = true;
    const response = await fetch(`/api/admin/publications/${publication.id}`, init).catch(() => null);
    running.current = false;
    if (response?.ok) toastSuccess(done);
    else toastError(response ? tr("Le changement n’est pas enregistré. Réessayez.") : tr("Connexion interrompue. Réessayez."));
    if (response?.ok || response?.status === 409) router.refresh();
  }
  async function archive(publication: Publication) {
    const { confirmed } = await confirmSensitiveAction({
      title: tr("Archiver « {0} » ?", [publication.title]),
      description: publication.published ? tr("La page quitte le site. Le texte et ses versions sont gardés : vous pourrez la remettre en brouillon.") : tr("Le brouillon quitte la liste. Le texte et ses versions sont gardés : vous pourrez le reprendre."),
      confirmLabel: tr("Archiver"), cancelLabel: tr("Annuler"), tone: "warning",
    });
    if (confirmed) await change(publication, { method: "DELETE" }, tr("Publication archivée."));
  }
  const back = (publication: Publication) => change(publication, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "RETURN_TO_DRAFT" }) }, tr("Publication remise en brouillon."));

  return (
    <section data-publications className="min-w-0">
      {canCreateDrafts ? <ConsolePrimaryAction>
        <Button type="button" aria-label={tr("Rédiger une publication")} onClick={() => setOpen("new")}><Edit3 aria-hidden="true" /><HeaderActionLabel label={tr("Rédiger une publication")} /></Button>
      </ConsolePrimaryAction> : null}
      {publications.length ? (
        <BusinessList ariaLabel={tr("Publications")}>
          {publications.map((publication) => (
            <BusinessListItem
              key={publication.id}
              title={publication.title}
              status={<StatusBadge tone={publication.archivedAt ? "neutral" : publication.published ? "success" : "warning"}>{publication.archivedAt ? tr("Archivé") : publication.published ? tr("En ligne") : tr("Brouillon")}</StatusBadge>}
              meta={[trStatus(publication.category), publication.locale === "en" ? tr("Anglais") : tr("Français"), publication.author?.name || "DTSC", new Date(publication.updatedAt).toLocaleDateString(dateLocale)].join(" · ")}
              description={publication.excerpt}
              onOpen={() => (mayEdit(publication) ? setOpen(publication) : preview(publication))}
              openLabel={tr("Ouvrir {0}", [publication.title])}
              actions={<ActionMenu label={tr("Actions sur {0}", [publication.title])} items={[
                { key: "edit", label: tr("Modifier"), icon: Edit3, disabled: !mayEdit(publication), onSelect: () => setOpen(publication) },
                { key: "preview", label: tr("Aperçu"), icon: Eye, onSelect: () => preview(publication) },
                { key: "site", label: tr("Voir sur le site"), icon: ExternalLink, disabled: !publication.published || Boolean(publication.archivedAt), onSelect: () => { window.open(siteUrl + publication.slug, "_blank", "noopener,noreferrer"); } },
                { key: "back", label: tr("Remettre en brouillon"), icon: RotateCcw, disabled: !canDelete || !publication.archivedAt, onSelect: () => void back(publication) },
                { key: "archive", label: tr("Archiver"), icon: Archive, separatorBefore: true, disabled: !canDelete || Boolean(publication.archivedAt), onSelect: () => void archive(publication) },
              ]} />}
            />
          ))}
        </BusinessList>
      ) : <EmptyState compact icon={FileText} title={tr("Aucune publication ici.")} />}
      {open ? <PublicationEditor key={open === "new" ? "new" : open.id} publication={open === "new" ? null : open} siteUrl={siteUrl} canPublish={canPublish} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

"use client";

import { Archive, Megaphone, Pause, Pencil, Play, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { PromotionalBannerCard } from "@/components/promotions/promotional-banner-card";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { bannerAudience, bannerState, normalizeBannerSurfaces, promotionalBannerSurfaces, type BannerState } from "@/lib/promotional-banner-shared";

type BannerItem = {
  id: string; title: string; description: string; status: string; surfacesJson: unknown; includeRoles: unknown; excludeRoles: unknown; ctaLabel: string | null; ctaUrl: string | null;
  priority: number; startsAt: string | null; endsAt: string | null; archivedAt: string | null; _count?: { dismissals: number };
};
const ROLES = ["CLIENT", "SUPPORT", "MANAGER", "ADMIN"];
const TONES: Record<BannerState, StatusBadgeTone> = { VISIBLE: "success", PLANNED: "info", ENDED: "neutral", PAUSED: "warning", DRAFT: "warning", ARCHIVED: "neutral" };

/** Short messages shown inside the application. Each line says what users see right now. */
export function PromotionalBannerManager({ banners, canManage }: { banners: BannerItem[]; canManage: boolean }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const router = useRouter();
  const running = useRef(false);
  const [open, setOpen] = useState<BannerItem | "new" | null>(null);
  const states: Record<BannerState, string> = { VISIBLE: tr("Visible"), PLANNED: tr("Prévue"), ENDED: tr("Terminée"), PAUSED: tr("En pause"), DRAFT: tr("Brouillon"), ARCHIVED: tr("Archivée") };
  const day = (value: string) => new Date(value).toLocaleString(dateLocale, { dateStyle: "medium", timeStyle: "short" });
  const period = ({ startsAt, endsAt }: BannerItem) => startsAt && endsAt ? tr("Du {0} au {1}", [day(startsAt), day(endsAt)]) : startsAt ? tr("À partir du {0}", [day(startsAt)]) : endsAt ? tr("Jusqu’au {0}", [day(endsAt)]) : null;
  const audience = (banner: BannerItem) => {
    const roles = bannerAudience(banner.includeRoles, banner.excludeRoles);
    return roles.length === ROLES.length ? tr("Tous les comptes") : roles.length ? roles.map(trStatus).join(", ") : tr("Aucun compte");
  };

  async function change(banner: BannerItem, status: "ACTIVE" | "PAUSED" | "ARCHIVED") {
    if (running.current) return;
    if (status === "ARCHIVED") {
      const { confirmed } = await confirmSensitiveAction({ title: tr("Archiver « {0} » ?", [banner.title]), description: tr("Les utilisateurs ne verront plus cette bannière."), confirmLabel: tr("Archiver"), cancelLabel: tr("Annuler"), tone: "warning" });
      if (!confirmed) return;
    }
    running.current = true;
    const response = await fetch(`/api/admin/promotional-banners/${encodeURIComponent(banner.id)}`, status === "ARCHIVED" ? { method: "DELETE" } : {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: banner.title, description: banner.description, status, surfaces: normalizeBannerSurfaces(banner.surfacesJson), includeRoles: banner.includeRoles ?? [], excludeRoles: banner.excludeRoles ?? [],
        ctaLabel: banner.ctaLabel ?? "", ctaUrl: banner.ctaUrl ?? "", priority: banner.priority, startsAt: banner.startsAt ?? "", endsAt: banner.endsAt ?? "",
      }),
    }).catch(() => null);
    running.current = false;
    if (!response?.ok) { toastError(response ? tr("Le changement n’est pas enregistré. Réessayez.") : tr("Connexion interrompue. Réessayez.")); return; }
    toastSuccess(status === "ARCHIVED" ? tr("Bannière archivée.") : status === "PAUSED" ? tr("Bannière en pause.") : tr("Bannière affichée."));
    router.refresh();
  }

  return (
    <section data-banners className="min-w-0">
      {canManage ? <ConsolePrimaryAction>
        <Button type="button" aria-label={tr("Créer une bannière")} onClick={() => setOpen("new")}><Plus aria-hidden="true" /><HeaderActionLabel label={tr("Créer une bannière")} /></Button>
      </ConsolePrimaryAction> : null}
      {banners.length ? (
        <BusinessList ariaLabel={tr("Bannières")}>
          {banners.map((banner) => {
            const state = bannerState(banner);
            const archived = state === "ARCHIVED";
            return (
              <BusinessListItem
                key={banner.id} title={banner.title}
                status={<StatusBadge tone={TONES[state]}>{states[state]}</StatusBadge>}
                meta={<>{normalizeBannerSurfaces(banner.surfacesJson).map((surface) => tr(promotionalBannerSurfaces.find(({ id }) => id === surface)!.label)).join(", ")}<span className="block">{[audience(banner), period(banner), banner._count?.dismissals ? tr("Fermetures : {0}", [banner._count.dismissals]) : null].filter(Boolean).join(" · ")}</span></>}
                description={banner.description}
                onOpen={canManage && !archived ? () => setOpen(banner) : undefined} openLabel={tr("Ouvrir {0}", [banner.title])}
                actions={canManage ? <ActionMenu label={tr("Actions sur {0}", [banner.title])} items={[
                  { key: "edit", label: tr("Modifier"), icon: Pencil, disabled: archived, onSelect: () => setOpen(banner) },
                  { key: "pause", label: tr("Mettre en pause"), icon: Pause, disabled: state !== "VISIBLE" && state !== "PLANNED", onSelect: () => void change(banner, "PAUSED") },
                  { key: "show", label: tr("Afficher"), icon: Play, disabled: state !== "PAUSED" && state !== "DRAFT", onSelect: () => void change(banner, "ACTIVE") },
                  { key: "archive", label: tr("Archiver"), icon: Archive, separatorBefore: true, disabled: archived, onSelect: () => void change(banner, "ARCHIVED") },
                ]} /> : undefined}
              />
            );
          })}
        </BusinessList>
      ) : <EmptyState compact icon={Megaphone} title={tr("Aucune bannière pour le moment.")} />}
      {open ? <BannerEditor key={open === "new" ? "new" : open.id} banner={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function BannerEditor({ banner, onClose }: { banner: BannerItem | null; onClose: () => void }) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const running = useRef(false);
  const [title, setTitle] = useState(banner?.title ?? "");
  const [description, setDescription] = useState(banner?.description ?? "");
  const [linkLabel, setLinkLabel] = useState(banner?.ctaLabel ?? "");
  const [linkUrl, setLinkUrl] = useState(banner?.ctaUrl ?? "");
  const [surfaces, setSurfaces] = useState<string[]>(banner ? normalizeBannerSurfaces(banner.surfacesJson) : promotionalBannerSurfaces.map(({ id }) => id));
  const [roles, setRoles] = useState<string[]>(banner ? bannerAudience(banner.includeRoles, banner.excludeRoles) : ROLES);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const shown = banner?.status === "ACTIVE";
  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = new FormData(event.currentTarget);
    const visible = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "show";
    const [startsAt, endsAt] = ["startsAt", "endsAt"].map((name) => form.get(name) ? new Date(String(form.get(name))).toISOString() : "");
    const problem = !surfaces.length ? tr("Choisissez au moins un endroit où l’afficher.")
      : !roles.length ? tr("Choisissez au moins un type de compte.")
        : Boolean(linkLabel.trim()) !== Boolean(linkUrl.trim()) ? tr("Un lien demande son texte et son adresse.")
          : linkUrl.trim() && !/^(?:\/(?!\/)|https?:\/\/)\S*$/i.test(linkUrl.trim()) ? tr("L’adresse du lien commence par / ou par https://.")
            : startsAt && endsAt && endsAt <= startsAt ? tr("La fin doit venir après le début.") : "";
    setError(problem);
    if (problem) return;
    running.current = true;
    setPending(true);
    const response = await fetch(banner ? `/api/admin/promotional-banners/${encodeURIComponent(banner.id)}` : "/api/admin/promotional-banners", {
      method: banner ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(), description: description.trim(), status: visible ? "ACTIVE" : banner && banner.status !== "ARCHIVED" && banner.status !== "ACTIVE" ? banner.status : "DRAFT",
        surfaces, includeRoles: roles.length === ROLES.length ? [] : roles, excludeRoles: [], ctaLabel: linkLabel.trim(), ctaUrl: linkUrl.trim(), priority: form.get("priority") || 0, startsAt, endsAt,
      }),
    }).catch(() => null);
    running.current = false;
    setPending(false);
    if (!response?.ok) { setError(response ? tr("La bannière n’est pas enregistrée. Vérifiez les champs.") : tr("Connexion interrompue. Réessayez.")); return; }
    toastSuccess(visible ? tr("Bannière enregistrée. Elle suit ses dates d’affichage.") : tr("Brouillon enregistré."));
    onClose();
    router.refresh();
  }
  const check = (label: string, checked: boolean, change: () => void) => (
    <label key={label} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-sm text-dtsc-ink"><input type="checkbox" checked={checked} onChange={change} className="size-5 shrink-0 accent-dtsc-action" /><span className="min-w-0 break-words">{label}</span></label>
  );
  return (
    <Dialog open title={banner ? tr("Modifier la bannière") : tr("Nouvelle bannière")} onClose={() => { if (!pending) onClose(); }} className="sm:max-w-3xl" footer={<>
      <Button type="submit" form="banner-editor" name="intent" value="draft" variant="outline" disabled={pending}>{shown ? tr("Retirer de l’affichage") : tr("Enregistrer le brouillon")}</Button>
      <Button type="submit" form="banner-editor" name="intent" value="show" disabled={pending}>{pending ? tr("Enregistrement…") : shown ? tr("Enregistrer") : tr("Afficher")}</Button>
    </>}>
      <form id="banner-editor" onSubmit={save} className="grid min-w-0 gap-5">
        <div data-banner-preview className="min-w-0 rounded-group bg-dtsc-page p-3">
          <p className="mb-2 text-meta text-dtsc-muted">{tr("Aperçu")}</p>
          <PromotionalBannerCard title={title || tr("Titre du message")} description={description || tr("Une phrase courte, visible par vos utilisateurs.")} linkLabel={linkLabel} linkUrl={linkUrl} closeLabel={tr("Fermer")} />
        </div>
        {error ? <p role="alert" className="text-sm text-dtsc-danger">{error}</p> : null}
        <FormField label={tr("Titre")} required><Input name="bannerTitle" value={title} onChange={(event) => setTitle(event.target.value)} minLength={2} maxLength={90} required /></FormField>
        <FormField label={tr("Texte")} hint={tr("180 caractères au plus.")} required><Input multiline rows={3} name="bannerText" value={description} onChange={(event) => setDescription(event.target.value)} minLength={2} maxLength={180} required /></FormField>
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <FormField label={tr("Texte du lien")} hint={tr("Facultatif.")}><Input name="linkLabel" value={linkLabel} onChange={(event) => setLinkLabel(event.target.value)} maxLength={48} /></FormField>
          <FormField label={tr("Adresse du lien")} hint={tr("Une page de l’application, par exemple /billing, ou une adresse https.")}><Input name="linkUrl" value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} maxLength={500} autoCapitalize="none" spellCheck={false} /></FormField>
        </div>
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <fieldset className="min-w-0"><legend className="mb-1 text-meta font-medium text-dtsc-ink">{tr("Où l’afficher")}</legend>{promotionalBannerSurfaces.map(({ id, label }) => check(tr(label), surfaces.includes(id), () => setSurfaces(toggle(surfaces, id))))}</fieldset>
          <fieldset className="min-w-0"><legend className="mb-1 text-meta font-medium text-dtsc-ink">{tr("Pour qui")}</legend>{ROLES.map((role) => check(trStatus(role), roles.includes(role), () => setRoles(toggle(roles, role))))}</fieldset>
        </div>
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <FormField label={tr("Début")} hint={tr("Vide : dès maintenant. Heure de votre appareil.")}><Input name="startsAt" type="datetime-local" defaultValue={localDateTime(banner?.startsAt)} /></FormField>
          <FormField label={tr("Fin")} hint={tr("Vide : sans limite.")}><Input name="endsAt" type="datetime-local" defaultValue={localDateTime(banner?.endsAt)} /></FormField>
        </div>
        <FormField label={tr("Ordre d’affichage")} hint={tr("De 0 à 100. Une seule bannière s’affiche à la fois : la plus haute passe d’abord.")} className="max-w-sm"><Input name="priority" type="number" inputMode="numeric" min={0} max={100} defaultValue={banner?.priority ?? 0} /></FormField>
      </form>
    </Dialog>
  );
}

/** The date in the form a date field expects, in the time zone of the device. */
function localDateTime(value?: string | null) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
}

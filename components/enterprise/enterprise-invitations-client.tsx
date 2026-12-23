"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Building2, CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

import { useAppLocale } from "@/components/i18n/locale-provider";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { publishEnterpriseCrmUpdate } from "@/lib/enterprise/crm-sales/client-sync";
export type EnterpriseInvitationItem = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
  logoUrl: string | null;
  role: string;
  invitedByName: string | null;
  createdAt: string;
  highlighted: boolean;
};

export function EnterpriseInvitationsClient({ invitations, timezone }: { invitations: EnterpriseInvitationItem[]; timezone?: string }) {
  const locale = useAppLocale();
  const t = (fr: string, en: string) => locale === "en" ? en : fr;
  const lock = useRef(false);
  const router = useRouter();
  const [items, setItems] = useState(invitations);
  useEffect(() => setItems(invitations), [invitations]);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const [acceptedOrganizationId, setAcceptedOrganizationId] = useState<string | null>(null);

  async function switchToOrganization(organizationId: string) {
    const contextResponse = await fetch("/api/account/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }).catch(() => null);
    if (!contextResponse?.ok) {
      setAcceptedOrganizationId(organizationId);
      toastError(t("Invitation acceptée. Ouvrez votre nouvel espace depuis Entreprise.", "Invitation accepted. Open your new workspace from Companies."));
      router.refresh();
      return;
    }
    router.refresh();
    router.push("/dashboard");
  }

  async function respond(invitation: EnterpriseInvitationItem, action: "ACCEPT" | "DECLINE") {
    if (lock.current) return;
    lock.current = true;
    setPendingId(invitation.id);
    try {
      const response = await fetch(`/api/enterprise/invitations/${invitation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string; organizationId?: string } | null;


      if (!response.ok) {
        toastError(t("Cette invitation est indisponible. Actualisez la liste.", "This invitation is unavailable. Refresh the list."));
        return;
      }

      publishEnterpriseCrmUpdate(invitation.organizationId);
      if (action === "ACCEPT") {
        const nextOrganizationId = body?.organizationId || invitation.organizationId;
        setItems((currentItems) => currentItems.filter((item) => item.id !== invitation.id));
        setAcceptedOrganizationId(nextOrganizationId);
        toastSuccess(t("Invitation acceptée.", "Invitation accepted."));
        await switchToOrganization(nextOrganizationId);
        return;
      }

      setItems((currentItems) => currentItems.filter((item) => item.id !== invitation.id));
      toastSuccess(t("Invitation refusée.", "Invitation declined."));
      router.refresh();
    } catch {
      toastError(t("Vérifiez votre connexion et réessayez.", "Check your connection and try again."));
    } finally {
      lock.current = false;
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {acceptedOrganizationId && (
        <Button type="button" onClick={() => void switchToOrganization(acceptedOrganizationId)} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
          <ExternalLink className="h-4 w-4" />
          {locale === "en" ? "Open workspace" : <>Accéder à l&apos;entreprise</>}
        </Button>
      )}
      {items.map((invitation) => {
        const pending = pendingId === invitation.id;
        return (
          <article
            key={invitation.id}
            className={`min-w-0 border-b border-dtsc-border py-3 [overflow-wrap:anywhere] ${invitation.highlighted ? "ring-2 ring-cyan-300" : ""}`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-dtsc-soft text-cyan-700 dark:text-cyan-300">
                  {invitation.logoUrl ? <Image src={invitation.logoUrl} alt="" width={48} height={48} unoptimized className="h-full w-full object-cover" /> : <Building2 className="h-5 w-5" />}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{t("Invitation entreprise", "Company invitation")}</p>
                  <h2 className="mt-1 break-words text-base font-black text-dtsc-ink">{invitation.organizationName}</h2>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs font-black text-dtsc-blue">
                    <span className="rounded-full bg-dtsc-soft px-3 py-1">{formatEnumLabelForLocale(invitation.role, locale)}</span>
                    {invitation.invitedByName && <span className="rounded-full bg-dtsc-soft px-3 py-1">{t("Invité par", "Invited by")} {invitation.invitedByName}</span>}
                    <span className="rounded-full bg-dtsc-soft px-3 py-1">{new Date(invitation.createdAt).toLocaleString(locale === "en" ? "en" : "fr", { timeZone: timezone })}</span>
                  </div>
                  <p className="mt-4 max-w-2xl text-sm leading-7 text-dtsc-muted">
                    {t("En acceptant, vous rejoignez cet espace de travail.", "Accept to join this workspace.")}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:min-w-40">
                <Button type="button" onClick={() => void respond(invitation, "ACCEPT")} disabled={pendingId !== null} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {t("Accepter", "Accept")}
                </Button>
                <Button type="button" variant="outline" onClick={() => void respond(invitation, "DECLINE")} disabled={pendingId !== null} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
                  <XCircle className="h-4 w-4" />
                  {t("Refuser", "Decline")}
                </Button>
              </div>
            </div>
          </article>
        );
      })}
      {!items.length && (
        <div className="dtsc-card p-8 text-center">
          <p className="text-lg font-black text-dtsc-ink">{t("Aucune invitation en attente.", "No pending invitations.")}</p>
          <p className="mt-2 text-sm leading-6 text-dtsc-muted">{t("Vos prochaines invitations apparaîtront ici.", "New invitations will appear here.")}</p>
        </div>
      )}
    </div>
  );
}
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Handshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { notifyToast } from "@/lib/client-toast";

/**
 * Partner access of an establishment (lot 3b of #1537), on
 * /api/enterprise/[organizationId]/partner-access (lot 3). The server decides
 * everything: who may act, which data a sector may share, and whether a
 * consent text is published. Without one, no authorization form is shown.
 */
type Grant = {
  id: string;
  partner: { id: string; name: string };
  environment: "TEST" | "LIVE";
  scopes: string[];
  purpose: string;
  grantedAt: string;
  grantedBy: string | null;
  expiresAt: string | null;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "REPLACED" | "PARTNER_SUSPENDED";
};
type AccessView = {
  grantableScopes: string[];
  consentTexts: { version: string; publishedOn: string }[];
  partners: { id: string; name: string }[];
  grants: Grant[];
};

const tx = (locale: string, fr: string, en: string) => (locale === "en" ? en : fr);

const SCOPE_LABELS: Record<string, { fr: string; en: string }> = {
  "pharmacy.catalog:read": { fr: "Catalogue des produits", en: "Product catalogue" },
  "pharmacy.stock:read": { fr: "Stock disponible", en: "Available stock" },
  "health.appointment-slots:read": { fr: "Créneaux de rendez-vous libres", en: "Free appointment slots" },
};
const STATUS: Record<Grant["status"], { fr: string; en: string; tone: StatusBadgeTone }> = {
  ACTIVE: { fr: "Actif", en: "Active", tone: "success" },
  EXPIRED: { fr: "Expiré", en: "Expired", tone: "neutral" },
  REVOKED: { fr: "Retiré", en: "Withdrawn", tone: "neutral" },
  REPLACED: { fr: "Remplacé", en: "Replaced", tone: "neutral" },
  PARTNER_SUSPENDED: { fr: "Partenaire suspendu", en: "Partner suspended", tone: "warning" },
};
const ENVIRONMENT = { TEST: { fr: "Test", en: "Test" }, LIVE: { fr: "Production", en: "Production" } } as const;

function scopeLabel(scope: string, locale: string) {
  const label = SCOPE_LABELS[scope];
  return label ? (locale === "en" ? label.en : label.fr) : scope;
}

function formatDate(value: string | null, locale: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium" }).format(new Date(value));
}

export function EnterprisePartnerAccessPanel({ organizationId, locale }: { organizationId: string; locale: string }) {
  const [view, setView] = useState<AccessView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const endpoint = `/api/enterprise/${organizationId}/partner-access`;

  const load = useCallback(async () => {
    setLoadFailed(false);
    const response = await fetch(endpoint, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setLoadFailed(true);
      return;
    }
    setView((await response.json()) as AccessView);
  }, [endpoint]);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>, success: string) {
    setSaving(true);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) {
        notifyToast(payload.message || tx(locale, "L’opération n’a pas abouti.", "The operation did not go through."), "error");
        return false;
      }
      notifyToast(success, "success");
      await load();
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const scopes = data.getAll("scopes").map(String);
    const expiresOn = String(data.get("expiresOn") || "");
    const done = await post(
      {
        action: "grant",
        partnerId: String(data.get("partnerId") || ""),
        environment: String(data.get("environment") || "LIVE"),
        scopes,
        purpose: String(data.get("purpose") || ""),
        consentTextVersion: String(data.get("consentTextVersion") || ""),
        expiresAt: expiresOn ? new Date(`${expiresOn}T23:59:59Z`).toISOString() : null,
      },
      tx(locale, "Accès du partenaire accordé.", "Partner access granted."),
    );
    if (done) form.reset();
  }

  async function withdraw(item: Grant) {
    const answer = await confirmSensitiveAction({
      title: tx(locale, `Retirer l’accès de ${item.partner.name} ?`, `Withdraw ${item.partner.name}'s access?`),
      description: tx(locale, "Le partenaire ne pourra plus lire ces données dès maintenant. Vous pourrez l’autoriser de nouveau plus tard.", "The partner can no longer read this data from now on. You can authorize it again later."),
      confirmLabel: tx(locale, "Retirer l’accès", "Withdraw access"),
      tone: "danger",
      reason: { label: tx(locale, "Raison du retrait", "Reason for withdrawal"), minLength: 3 },
    });
    if (!answer.confirmed) return;
    await post({ action: "revoke", grantId: item.id, reason: answer.reason || "" }, tx(locale, "Accès retiré.", "Access withdrawn."));
  }

  if (loadFailed) {
    return (
      <EmptyState
        compact
        title={tx(locale, "Accès partenaires indisponibles", "Partner access unavailable")}
        description={tx(locale, "La liste n’a pas pu être chargée.", "The list could not be loaded.")}
        action={<Button type="button" variant="outline" onClick={() => void load()}>{tx(locale, "Réessayer", "Try again")}</Button>}
      />
    );
  }
  if (!view) return <p className="text-sm font-semibold text-dtsc-muted" aria-live="polite">{tx(locale, "Chargement…", "Loading…")}</p>;

  const canShare = view.grantableScopes.length > 0;
  const consentPublished = view.consentTexts.length > 0;

  return (
    <div className="grid min-w-0 gap-4">
      <p className="text-sm font-semibold text-dtsc-muted">
        {tx(
          locale,
          "Un partenaire, par exemple un éditeur de logiciel, ne lit les données de votre établissement que si vous l’avez autorisé ici. Aucune donnée de patient n’est partagée.",
          "A partner, such as a software vendor, reads your establishment's data only if you authorize it here. No patient data is shared.",
        )}
      </p>

      {!canShare ? (
        <p className="rounded-xl border border-dtsc-border bg-dtsc-soft p-4 text-sm font-semibold text-dtsc-ink">
          {tx(locale, "Aucune donnée de votre secteur ne peut encore être partagée avec un partenaire.", "No data from your sector can be shared with a partner yet.")}
        </p>
      ) : !consentPublished ? (
        <p className="rounded-xl border border-dtsc-border bg-dtsc-soft p-4 text-sm font-semibold text-dtsc-ink">
          {tx(
            locale,
            "L’autorisation d’un partenaire sera possible quand DTSC aura publié le texte de consentement qui l’encadre.",
            "Authorizing a partner will be possible once DTSC publishes the consent text that governs it.",
          )}
        </p>
      ) : view.partners.length === 0 ? (
        <p className="rounded-xl border border-dtsc-border bg-dtsc-soft p-4 text-sm font-semibold text-dtsc-ink">
          {tx(locale, "Aucun partenaire n’est encore inscrit chez DTSC.", "No partner is registered with DTSC yet.")}
        </p>
      ) : (
        <form onSubmit={(event) => void grant(event)} className="grid min-w-0 gap-3 rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 md:grid-cols-2">
          <div className="grid gap-1 text-sm font-bold text-dtsc-ink">
            <span id="partner-access-partner">{tx(locale, "Partenaire", "Partner")}</span>
            <Select name="partnerId" required defaultValue={view.partners[0]?.id}>
              <SelectTrigger aria-labelledby="partner-access-partner" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {view.partners.map((partner) => <SelectItem key={partner.id} value={partner.id}>{partner.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1 text-sm font-bold text-dtsc-ink">
            <span id="partner-access-environment">{tx(locale, "Environnement", "Environment")}</span>
            <Select name="environment" defaultValue="LIVE">
              <SelectTrigger aria-labelledby="partner-access-environment" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="LIVE">{tx(locale, "Production", "Production")}</SelectItem>
                <SelectItem value="TEST">{tx(locale, "Test", "Test")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <fieldset className="grid gap-2 md:col-span-2">
            <legend className="text-sm font-bold text-dtsc-ink">{tx(locale, "Données partagées", "Shared data")}</legend>
            {view.grantableScopes.map((scope) => (
              <label key={scope} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-ink">
                <input type="checkbox" name="scopes" value={scope} defaultChecked />
                {scopeLabel(scope, locale)}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1 text-sm font-bold text-dtsc-ink md:col-span-2">
            {tx(locale, "À quoi servira cet accès", "What this access is for")}
            <textarea name="purpose" required minLength={10} maxLength={500} rows={2} className="rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm font-semibold text-dtsc-ink" />
          </label>
          <div className="grid gap-1 text-sm font-bold text-dtsc-ink">
            <span id="partner-access-consent">{tx(locale, "Texte de consentement", "Consent text")}</span>
            <Select name="consentTextVersion" required defaultValue={view.consentTexts[0]?.version}>
              <SelectTrigger aria-labelledby="partner-access-consent" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {view.consentTexts.map((text) => <SelectItem key={text.version} value={text.version}>{text.version}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="grid gap-1 text-sm font-bold text-dtsc-ink">
            {tx(locale, "Fin de l’accès (un an au plus)", "Access ends (one year at most)")}
            <input type="date" name="expiresOn" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink" />
          </label>
          <Button type="submit" disabled={saving} className="w-fit md:col-span-2">
            <Handshake className="h-4 w-4" aria-hidden />
            {tx(locale, "Autoriser ce partenaire", "Authorize this partner")}
          </Button>
        </form>
      )}

      {view.grants.length === 0 ? (
        <EmptyState compact title={tx(locale, "Aucun partenaire autorisé", "No authorized partner")} description={tx(locale, "Les autorisations accordées et retirées apparaîtront ici.", "Granted and withdrawn authorizations will appear here.")} />
      ) : (
        <ul className="grid min-w-0 gap-3" aria-label={tx(locale, "Autorisations des partenaires", "Partner authorizations")}>
          {view.grants.map((item) => {
            const status = STATUS[item.status];
            return (
              <li key={item.id} className="grid min-w-0 gap-2 rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words font-semibold text-dtsc-ink">{item.partner.name}</h3>
                  <StatusBadge tone={status.tone}>{locale === "en" ? status.en : status.fr}</StatusBadge>
                </div>
                <p className="text-sm font-semibold text-dtsc-ink">
                  {(locale === "en" ? ENVIRONMENT[item.environment].en : ENVIRONMENT[item.environment].fr)} · {item.scopes.map((scope) => scopeLabel(scope, locale)).join(", ")}
                </p>
                <p className="break-words text-sm font-semibold text-dtsc-muted">{item.purpose}</p>
                <p className="text-xs font-semibold text-dtsc-muted">
                  {tx(locale, "Accordé le", "Granted on")} {formatDate(item.grantedAt, locale)}
                  {item.grantedBy ? ` ${tx(locale, "par", "by")} ${item.grantedBy}` : ""}
                  {item.expiresAt ? ` · ${tx(locale, "jusqu’au", "until")} ${formatDate(item.expiresAt, locale)}` : ""}
                </p>
                {item.status === "ACTIVE" || item.status === "PARTNER_SUSPENDED" ? (
                  <Button type="button" variant="outline" disabled={saving} className="w-fit" onClick={() => void withdraw(item)}>
                    {tx(locale, "Retirer l’accès", "Withdraw access")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

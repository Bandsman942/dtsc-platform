"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { NgoNavigationPreferences } from "@/lib/enterprise/sector-experience";

const copy = {
  fr: { title: "Navigation ONG / ASBL", description: "Personnalisez les menus de l’organisation. Les données, abonnements et permissions ne changent pas. Les opérations historiques restent accessibles aux personnes autorisées.",
    commercial: "Afficher les activités commerciales (CRM, devis et commandes)", benefits: "Afficher les avantages accordés aux membres et partenaires",
    pending: "Aucune préférence enregistrée. Tous les menus autorisés restent visibles jusqu’à la première sauvegarde.",
    load: "Chargement des préférences…", failed: "Impossible de charger ou enregistrer les préférences.", conflict: "Les paramètres ont changé. Rechargez avant de réessayer.",
    retry: "Recharger", save: "Enregistrer les préférences", saving: "Enregistrement…", success: "Préférences de navigation enregistrées." },
  en: { title: "NGO / nonprofit navigation", description: "Customize organization menus. Data, subscriptions and permissions are unchanged. Authorized users retain access to historical operations.",
    commercial: "Show commercial activities (CRM, quotations and orders)", benefits: "Show benefits for members and partners",
    pending: "No preferences saved. All authorized menus remain visible until the first save.",
    load: "Loading preferences…", failed: "Unable to load or save preferences.", conflict: "Settings changed. Reload before trying again.",
    retry: "Reload", save: "Save preferences", saving: "Saving…", success: "Navigation preferences saved." },
};
type Payload = { version: string; preferences: NgoNavigationPreferences | null };
export function NgoNavigationPreferencesPanel({ organizationId, locale }: { organizationId: string; locale: "fr" | "en" }) {
  const t = copy[locale];
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(null);
  const [preferences, setPreferences] = useState<NgoNavigationPreferences>({ commercialActivities: false, memberBenefits: false });
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const endpoint = `/api/enterprise/${encodeURIComponent(organizationId)}/administration?ngoOperation=navigation-preferences`;
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError("");
    void fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error(t.failed);
      const body: Payload = await response.json();
      if (controller.signal.aborted) return;
      setData(body);
      setPreferences(body.preferences ?? { commercialActivities: false, memberBenefits: false });
    }).catch(() => { if (!controller.signal.aborted) setError(t.failed); });
    return () => controller.abort();
  }, [endpoint, reload, t.failed]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: data.version, preferences }) });
      if (!response.ok) throw new Error(response.status === 409 ? t.conflict : t.failed);
      const saved: Payload = await response.json();
      setData(saved); toastSuccess(t.success); router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t.failed;
      setError(message); toastError(message);
    } finally { setSaving(false); }
  }
  return <section className="mt-4 min-w-0 space-y-3 rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
    <h3 className="font-bold text-dtsc-ink">{t.title}</h3>
    <p className="text-sm text-dtsc-muted">{t.description}</p>
    {error ? <div role="alert" className="space-y-2 text-sm"><p>{error}</p><Button variant="outline" disabled={saving} onClick={() => setReload(value => value + 1)}>{t.retry}</Button></div> : null}
    {!data && !error ? <p role="status" className="text-sm text-dtsc-muted">{t.load}</p> : null}
    {data ? <form onSubmit={submit} className="grid gap-3">
      {!data.preferences ? <p className="text-sm text-dtsc-muted">{t.pending}</p> : null}
      <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={preferences.commercialActivities} disabled={saving} onChange={event => setPreferences(value => ({ ...value, commercialActivities: event.target.checked }))} />{t.commercial}</label>
      <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={preferences.memberBenefits} disabled={saving} onChange={event => setPreferences(value => ({ ...value, memberBenefits: event.target.checked }))} />{t.benefits}</label>
      <div><Button type="submit" disabled={saving}>{saving ? t.saving : t.save}</Button></div>
    </form> : null}
  </section>;
}

"use client";

import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastSuccess } from "@/lib/client-toast";

const steps = [
  ["Identité professionnelle", "Professional identity"],
  ["Organisation", "Organization"],
  ["Produits et marchés", "Products and markets"],
  ["Processus et outils", "Processes and tools"],
  ["Objectifs et indicateurs", "Goals and indicators"],
] as const;
const fields = [
  ["organizationName", "Organisation", "Company", 0, 180],
  ["userPosition", "Votre poste", "Position", 0, 140],
  ["department", "Département", "Department", 0, 140],
  ["responsibilities", "Responsabilités", "Responsibilities", 0, 2000],
  ["decisionRole", "Rôle décisionnel", "Decision-making role", 0, 800],
  ["legalForm", "Forme juridique", "Legal form", 1, 120],
  ["sector", "Secteur", "Sector", 1, 140],
  ["sizeRange", "Taille", "Size", 1, 80],
  ["country", "Pays", "Country", 1, 100],
  ["city", "Ville", "City", 1, 100],
  ["website", "Site web", "Website", 1, 180],
  ["description", "Présentation", "Overview", 1, 1200],
  ["mission", "Mission", "Mission", 1, 1200],
  ["productsServices", "Produits et services", "Products and services", 2, 2000],
  ["customers", "Clients", "Customers", 2, 1200],
  ["markets", "Marchés", "Markets", 2, 1200],
  ["competitors", "Concurrents", "Competitors", 2, 1200],
  ["processes", "Processus clés", "Key processes", 3, 2000],
  ["tools", "Outils", "Tools", 3, 1600],
  ["dataSystems", "Données et systèmes", "Data and systems", 3, 1600],
  ["compliance", "Conformité", "Compliance", 3, 1600],
  ["challenges", "Défis", "Challenges", 4, 2000],
  ["goals", "Objectifs", "Goals", 4, 1600],
  ["kpis", "Indicateurs", "Performance indicators", 4, 1600],
] as const;
type Profile = Record<typeof fields[number][0], string | null>;
type Activity = { id: string; priority: string; title: string; description: string; frequency: string | null; tools: string | null; dataInputs: string | null; dataOutputs: string | null; painPoints: string | null };
const activityFields = [
  ["title", "Intitulé", "Title", 180], ["description", "Description", "Description", 2000],
  ["frequency", "Fréquence", "Frequency", 100], ["tools", "Outils", "Tools", 1200],
  ["dataInputs", "Entrées", "Inputs", 1200], ["dataOutputs", "Livrables", "Outputs", 1200],
  ["painPoints", "Difficultés", "Pain points", 1600],
] as const;
const priorities: Record<string, [string, string]> = { LOW: ["Basse", "Low"], MEDIUM: ["Moyenne", "Medium"], HIGH: ["Haute", "High"], CRITICAL: ["Critique", "Critical"] };
const button = "inline-flex min-h-11 min-w-0 items-center rounded-xl px-3 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft disabled:opacity-50";
const input = "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-dtsc-ink";
type Editor = { type: "profile" | "activity"; item?: Activity; remove?: boolean };

export function CompanyManager({ profile, activities, total, name, avatar, scope }: {
  profile: Profile | null; activities: Activity[]; total: number; name: string; avatar: string | null; scope: string | null;
}) {
  const en = useAppLocale() === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const router = useRouter();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const completion = Math.round(fields.filter(([key]) => profile?.[key]?.trim()).length * 100 / fields.length);
  const editingProfile = editor?.type === "profile";
  const item = editor?.item;
  function open(next: Editor | null) {
    if (lock.current) return;
    setError(""); setStep(0); setEditor(next);
  }
  function move(index: number) {
    if (step === 0 && !form.current?.reportValidity()) return;
    setStep(index);
    form.current?.scrollIntoView({ block: "start" });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || lock.current) return;
    if (!editor.remove && editingProfile && step < 4) { move(step + 1); return; }
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const url = editingProfile ? "/api/company/profile" : "/api/company/activities" + (item ? "/" + encodeURIComponent(item.id) : "");
    lock.current = true; setBusy(true); setError("");
    try {
      const response = await fetch(url, {
        method: editor.remove ? "DELETE" : editingProfile || item ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "X-Company-Scope": scope ?? "" },
        body: editor.remove ? undefined : JSON.stringify(values),
      });
      if (!response.ok || !(await response.json()).ok) throw Error();
      toastSuccess(editor.remove ? t("Suppression effectuée.", "Removed.") : t("Modifications enregistrées.", "Changes saved."));
      setEditor(null);
      router.refresh();
    } catch {
      const message = t("Échec de l’opération. Vérifiez les champs, votre espace et la connexion.", "Unable to save. Check your entries, workspace and connection.");
      setError(message); toastError(message);
    } finally { lock.current = false; setBusy(false); }
  }
  const remove = t("Supprimer", "Delete"), edit = t("Modifier", "Edit");
  return <div className="min-w-0 space-y-4 text-sm text-dtsc-ink">
    <section className="space-y-2 border-b border-dtsc-border pb-3">
      <div className="flex min-w-0 items-center gap-3">
        {avatar && /^(https:\/\/|\/[^/])/.test(avatar) ? <Image unoptimized alt="" src={avatar} width={48} height={48} className="size-12 rounded-full object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-full bg-dtsc-soft text-lg font-bold text-dtsc-blue">{name.slice(0, 1)}</span>}
        <div className="min-w-0"><h2 className="text-lg font-bold">{name}</h2><p>{[profile?.userPosition, profile?.organizationName, profile?.sector].filter(Boolean).join(" · ") || t("Profil à compléter", "Complete your profile")}</p></div>
      </div>
      <p>{t("Champs renseignés", "Fields completed")} · {completion}%</p>
      <progress className="h-2 w-full accent-teal-600" value={completion} max={100} aria-label={t("Profil", "Profile")} />
      <div className="flex flex-wrap gap-2">
        <button data-edit-profile className={button + " bg-dtsc-soft"} onClick={() => open({ type: "profile" })}>{t("Modifier mon profil", "Edit profile")}</button>
        {profile && <button className={button + " text-rose-700 dark:text-rose-300"} onClick={() => open({ type: "profile", remove: true })}>{remove}</button>}
      </div>
    </section>
    <div className="flex flex-wrap items-center justify-between"><h2 className="text-base font-bold">{t("Activités", "Activities")} · {total}</h2>
      <button data-add-activity className={button + " bg-dtsc-soft"} onClick={() => open({ type: "activity" })}>{t("Ajouter une activité", "Add activity")}</button>
    </div>
    {activities.length === 0 && <p>{t("Aucune activité trouvée.", "No matching activities.")}</p>}
    {activities.map(a => <article key={a.id} data-activity className="min-w-0 border-b border-dtsc-border pb-2">
      <h3 className="font-bold">{a.title}</h3>
      <p className="text-xs text-dtsc-muted">{[priorities[a.priority]?.[en ? 1 : 0], a.frequency].filter(Boolean).join(" · ")}</p>
      <p className="mt-1 whitespace-pre-wrap">{a.description}</p>
      <button className={button} onClick={() => open({ type: "activity", item: a })}>{edit}</button>
      <button className={button + " text-rose-700 dark:text-rose-300"} onClick={() => open({ type: "activity", item: a, remove: true })}>{remove}</button>
    </article>)}
    <Dialog open={Boolean(editor)} mobileFullscreen className="max-w-2xl" title={editor?.remove ? t("Confirmer la suppression", "Confirm deletion") : editingProfile ? t("Profil professionnel", "Professional profile") : t("Activité professionnelle", "Professional activity")} onClose={() => open(null)}>
      {editor && <form ref={form} onSubmit={save} className="min-w-0 space-y-4 text-sm text-dtsc-ink">
        {editor.remove ? <p className="break-words">{t("Suppression définitive de", "Permanently delete")} « {item?.title ?? profile?.organizationName} » ?</p> : editingProfile ? <>
          <nav className="flex flex-wrap gap-1" aria-label={t("Étapes", "Steps")}>
            {steps.map(([fr, english], i) => <button type="button" key={fr} className={button + " aria-[current=step]:bg-dtsc-soft"} aria-current={i === step ? "step" : undefined} onClick={() => move(i)}>{i + 1} · {t(fr, english)}</button>)}
          </nav>
          {fields.map(([key, fr, english, index, max]) => <div key={key} hidden={index !== step}>
            <label>{t(fr, english)}{key === "organizationName" ? " *" : ""}
              {max > 200 ? <textarea name={key} rows={3} className={input} defaultValue={profile?.[key] ?? ""} maxLength={max} /> :
                <input name={key} className={input} required={key === "organizationName"} minLength={key === "organizationName" ? 2 : undefined} maxLength={max} defaultValue={profile?.[key] ?? ""} />}
            </label>
          </div>)}
        </> : <>
          {activityFields.map(([key, fr, english, max]) => <label key={key} className="block">{t(fr, english)}{["title", "description"].includes(key) ? " *" : ""}
            {max > 200 ? <textarea name={key} className={input} rows={3} maxLength={max} required={key === "description"} minLength={key === "description" ? 10 : undefined} defaultValue={item?.[key] ?? ""} /> :
              <input className={input} name={key} maxLength={max} required={key === "title"} minLength={key === "title" ? 3 : undefined} defaultValue={item?.[key] ?? ""} />}
          </label>)}
          <label className="block">{t("Priorité", "Priority")}<select name="priority" defaultValue={item?.priority ?? "MEDIUM"} className={input}>
            {Object.entries(priorities).map(([key, names]) => <option key={key} value={key}>{names[en ? 1 : 0]}</option>)}
          </select></label>
        </>}
        {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => open(null)} className={button}>{t("Annuler", "Cancel")}</button>
          {step > 0 && <button type="button" disabled={busy} className={button} onClick={() => move(step - 1)}>{t("Précédent", "Previous")}</button>}
          <button data-company-save className={button + " bg-dtsc-soft"} disabled={busy}>{busy ? t("Traitement…", "Working…") : editor.remove ? remove : editingProfile && step < 4 ? t("Suivant", "Next") : t("Enregistrer", "Save")}</button>
        </div>
      </form>}
    </Dialog>
  </div>;
}

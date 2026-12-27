"use client";

import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { dtscIdentityFields, dtscIdentitySchema, legalIdentityFields, type DtscIdentity, type DtscIdentityField } from "@/lib/identity/dtsc-identity";

type Field = { name: DtscIdentityField; label: string; hint?: string; type?: "email" | "tel" | "url" };
const REQUIRED = new Set<DtscIdentityField>(["name", "fullName", "sloganFr", "sloganEn", "email", "whatsapp", "website", "city", "countryFr", "countryEn"]);
const ERRORS: Record<string, string> = {
  REQUIRED: "Ce champ est obligatoire.",
  TOO_LONG: "Ce texte est trop long.",
  CHARACTERS: "Retirez les caractères < et >.",
  EMAIL: "Saisissez une adresse e-mail valide.",
  PHONE: "Commencez par + et l’indicatif du pays, puis des chiffres.",
  WEBSITE: "Saisissez un nom de site, par exemple dtsc-platform.com.",
  LINK: "Collez le lien complet du profil, qui commence par https://.",
};

/** Identity and contacts of DTSC: one form for the public site, the legal texts, the emails and the assistant. */
export function DtscIdentityPanel({ identity, revision, lastChange, mailbox, links, canEdit }: {
  identity: DtscIdentity;
  revision: number;
  lastChange: { date: string; author: string } | null;
  mailbox: string;
  links: { contact: string; legal: string; about: string };
  canEdit: boolean;
}) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Partial<Record<DtscIdentityField, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const provided = legalIdentityFields.filter((field) => identity[field]).length;

  const sections: Array<{ title: string; text?: string; fields: Field[] }> = [
    { title: tr("Nom et présentation"), fields: [
      { name: "name", label: tr("Nom court"), hint: tr("Logo, pied de page et textes légaux. Les pages de présentation et les articles gardent le nom écrit dans leurs phrases.") },
      { name: "fullName", label: tr("Nom complet") },
      { name: "sloganFr", label: tr("Slogan en français") },
      { name: "sloganEn", label: tr("Slogan en anglais") },
    ] },
    { title: tr("Contacts"), fields: [
      { name: "email", type: "email", label: tr("E-mail public"), hint: tr("Les messages du site arrivent toujours dans {0}. Changer l’e-mail public ne déplace pas cette boîte.", [mailbox]) },
      { name: "whatsapp", type: "tel", label: tr("WhatsApp"), hint: tr("Avec l’indicatif du pays : +243…") },
      { name: "phone", type: "tel", label: tr("Autre téléphone"), hint: tr("Laissez vide si WhatsApp est le seul numéro.") },
      { name: "website", type: "url", label: tr("Site web"), hint: tr("Adresse affichée. Le nom de domaine lui-même se règle chez l’hébergeur.") },
      { name: "hoursFr", label: tr("Horaires en français"), hint: tr("Par exemple : du lundi au vendredi, de 8 h à 17 h. Vide, rien ne s’affiche.") },
      { name: "hoursEn", label: tr("Horaires en anglais") },
      { name: "replyFr", label: tr("Délai de réponse en français"), hint: tr("Par exemple : dans la journée. Écrivez seulement ce que DTSC tient toujours.") },
      { name: "replyEn", label: tr("Délai de réponse en anglais") },
    ] },
    { title: tr("Siège"), fields: [
      { name: "address", label: tr("Adresse") },
      { name: "city", label: tr("Ville") },
      { name: "countryFr", label: tr("Pays en français") },
      { name: "countryEn", label: tr("Pays en anglais") },
    ] },
    { title: tr("Mentions légales"), text: tr("Une mention vide n’apparaît pas sur le site. Saisissez-la comme sur vos documents officiels."), fields: [
      { name: "legalForm", label: tr("Forme juridique") },
      { name: "shareCapital", label: tr("Capital social") },
      { name: "tradeRegister", label: tr("RCCM") },
      { name: "nationalId", label: tr("Identification nationale") },
      { name: "taxId", label: tr("Numéro d’impôt") },
    ] },
    { title: tr("Réseaux sociaux"), text: tr("Utilisés par les moteurs de recherche, l’assistant et la signature des e-mails."), fields: [
      { name: "facebookUrl", type: "url", label: "Facebook" },
      { name: "instagramUrl", type: "url", label: "Instagram" },
      { name: "xUrl", type: "url", label: "X" },
      { name: "linkedinUrl", type: "url", label: "LinkedIn" },
    ] },
  ];

  function showErrors(found: Record<string, string>) {
    setErrors(found);
    const first = dtscIdentityFields.find((field) => found[field]);
    if (first) formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
    toastError(tr("Corrigez les champs signalés."));
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const parsed = dtscIdentitySchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      showErrors(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
      return;
    }
    setErrors({});
    const labels = sections.flatMap((section) => section.fields).filter(({ name }) => parsed.data[name] !== identity[name]).map(({ label }) => label);
    if (!labels.length) { toastSuccess(tr("Aucun changement à publier.")); return; }

    setSubmitting(true);
    const answer = await confirmSensitiveAction({
      title: tr("Publier ces changements ?"),
      description: tr("Visibles tout de suite sur le site public et dans les textes légaux : {0}.", [labels.join(", ")]),
      confirmLabel: tr("Publier"), cancelLabel: tr("Annuler"), reason: { label: tr("Motif"), minLength: 3 },
    });
    if (!answer.confirmed) { setSubmitting(false); return; }
    const response = await consoleFetch("/api/admin/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, reason: answer.reason, identity: parsed.data }),
    }).catch(() => null);
    setSubmitting(false);
    if (response?.ok) {
      toastSuccess(tr("Identité publiée."));
      router.refresh();
      return;
    }
    const body = await response?.json().catch(() => null);
    if (response?.status === 400 && body?.fields) showErrors(body.fields);
    else if (response?.status === 409) toastError(tr("Une autre personne vient de modifier l’identité. Rechargez la page, puis recommencez."));
    else toastError(response ? tr("L’identité n’a pas été publiée. Vos saisies restent dans le formulaire.") : tr("Connexion interrompue. Réessayez."));
  }

  return (
    <form ref={formRef} data-dtsc-identity-form noValidate onSubmit={publish} className="dtsc-card min-w-0 divide-y divide-dtsc-border">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-4 text-sm sm:px-6">
        <p className="text-dtsc-ink">{tr("Mentions légales renseignées : {0} sur {1}", [provided, legalIdentityFields.length])}</p>
        <p className="text-dtsc-muted">{lastChange ? tr("Modifiée le {0} par {1}", [lastChange.date, lastChange.author]) : tr("Valeurs d’origine, jamais modifiées")}</p>
      </div>
      {sections.map((section) => (
        <fieldset key={section.title} disabled={!canEdit} className="min-w-0 p-4 sm:p-6">
          <legend className="float-left w-full text-base font-semibold text-dtsc-ink">{section.title}</legend>
          {section.text ? <p className="clear-left pt-1 text-sm text-dtsc-muted">{section.text}</p> : null}
          <div className="clear-left grid gap-x-5 gap-y-4 pt-4 md:grid-cols-2">
            {section.fields.map(({ name, label, hint, type }) => (
              <FormField key={name} className="content-start" label={label} hint={hint} required={REQUIRED.has(name)} error={errors[name] ? tr(ERRORS[errors[name]] ?? "Vérifiez ce champ.") : undefined}>
                <Input name={name} inputMode={type} autoComplete="off" defaultValue={identity[name] ?? ""} />
              </FormField>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:px-6">
        <Button type="submit" disabled={!canEdit || submitting}>{submitting ? tr("Publication…") : tr("Publier")}</Button>
        {canEdit ? null : <p className="text-sm text-dtsc-muted">{tr("Vous pouvez consulter ces informations, pas les modifier.")}</p>}
        <p className="flex flex-wrap items-center gap-x-4 text-sm text-dtsc-muted">
          {tr("Vérifier sur le site :")}
          {([[links.contact, tr("Contact")], [links.legal, tr("Textes légaux")], [links.about, tr("À propos")]] as const).map(([href, label]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-control text-dtsc-blue underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
              {label}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only"> ({tr("nouvel onglet")})</span>
            </a>
          ))}
        </p>
      </div>
    </form>
  );
}

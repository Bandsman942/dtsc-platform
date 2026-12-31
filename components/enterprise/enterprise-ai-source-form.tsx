"use client";

import { Upload } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isHealthSector, isKnowledgePreparationRefused, KNOWLEDGE_SENSITIVE_REFUSED, KNOWLEDGE_SUBJECTS } from "@/lib/enterprise-ai/knowledge-classification";
import { translate } from "@/lib/i18n";
import { toastError, toastSuccess } from "@/lib/client-toast";

// A list cannot hold an empty value: the general subject has a name on the page only.
const GENERAL = "GENERAL";

function Field({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<[value: string, label: string]> }) {
  const id = useId();
  return <div className="grid gap-1">
    <label htmlFor={id} className="text-meta font-semibold text-dtsc-muted">{label}</label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full sm:data-[size=default]:h-11"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([option, text]) => <SelectItem key={option} value={option} className="min-h-11">{text}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
}

/** Adds a document to the sources of the company assistant. A sensitive one is explained before it is sent (#1514). */
export function EnterpriseAiSourceForm({ organizationId, sectorCode, canUpload, locale, onAdded }: { organizationId: string; sectorCode: string | null; canUpload: boolean; locale: "fr" | "en"; onAdded: () => Promise<unknown> }) {
  const en = locale === "en";
  const fileRef = useRef<HTMLInputElement>(null);
  const [moduleCode, setModuleCode] = useState("");
  const [confidentiality, setConfidentiality] = useState("INTERNAL");
  const [language, setLanguage] = useState<string>(locale);
  const [sending, setSending] = useState(false);
  const refused = isKnowledgePreparationRefused({ confidentiality, sectorCode, moduleCode });
  const refusal = translate(locale, isHealthSector(sectorCode) ? "aiHarness.sourceSensitiveHealth" : "aiHarness.sourceSensitive");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept before the wait: React empties `event.currentTarget` afterwards.
    const formElement = event.currentTarget;
    const file = fileRef.current?.files?.[0];
    if (sending || refused) return;
    if (!file) return toastError(en ? "Choose a file." : "Sélectionnez un fichier.");
    const form = new FormData(formElement);
    form.set("organizationId", organizationId);
    form.set("file", file);
    form.set("moduleCode", moduleCode);
    form.set("confidentiality", confidentiality);
    form.set("language", language);
    setSending(true);
    try {
      const response = await fetch("/api/enterprise/ai/knowledge-sources", { method: "POST", body: form }).catch(() => null);
      const body = await response?.json().catch(() => null);
      if (!response?.ok) return toastError(body?.reasonCode === KNOWLEDGE_SENSITIVE_REFUSED ? refusal : (!en && body?.message) || translate(locale, "aiHarness.sourceAddError"));
      formElement.reset();
      setModuleCode("");
      setConfidentiality("INTERNAL");
      toastSuccess(translate(locale, "aiHarness.sourceReceived"));
      await onAdded();
    } finally {
      setSending(false);
    }
  }

  return <form onSubmit={submit} data-enterprise-ai-source-form className="h-fit rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
    <h3 className="flex items-center gap-2 font-semibold text-dtsc-ink"><Upload aria-hidden="true" className="h-4 w-4" />{en ? "Add source" : "Ajouter une source"}</h3>
    {canUpload ? <div className="mt-3 grid gap-3">
      <Input name="title" aria-label={en ? "Readable title" : "Titre lisible"} placeholder={en ? "Readable title" : "Titre lisible"} />
      <Field label={translate(locale, "aiHarness.sourceSubject")} value={moduleCode || GENERAL} onChange={(value) => setModuleCode(value === GENERAL ? "" : value)} options={KNOWLEDGE_SUBJECTS.map((subject) => [subject || GENERAL, translate(locale, `aiHarness.sourceSubject${subject || GENERAL}`)])} />
      <Field label={en ? "Who can read it" : "Qui peut le lire"} value={confidentiality} onChange={setConfidentiality} options={["INTERNAL", "PUBLIC", "CONFIDENTIAL", "MANAGERS_ONLY"].map((access) => [access, translate(locale, `aiHarness.sourceAccess${access}`)])} />
      <Field label={en ? "Language of the document" : "Langue du document"} value={language} onChange={setLanguage} options={[["fr", "Français"], ["en", "English"]]} />
      <input ref={fileRef} name="file" type="file" aria-label={en ? "File" : "Fichier"} className="block w-full min-w-0 text-sm" />
      <div role="status">{refused ? <p data-enterprise-ai-source-refused className="rounded-xl bg-dtsc-soft p-3 text-sm text-dtsc-ink">{refusal}</p> : null}</div>
      <Button type="submit" disabled={refused || sending}><Upload aria-hidden="true" className="h-4 w-4" />{sending ? translate(locale, "aiHarness.sourceSending") : en ? "Add" : "Ajouter"}</Button>
    </div> : <p className="mt-3 text-sm text-dtsc-muted">{en ? "Source upload is not allowed for your role." : "L’ajout de sources n’est pas autorisé pour votre rôle."}</p>}
  </form>;
}

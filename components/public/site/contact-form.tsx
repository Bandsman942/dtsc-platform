"use client";

import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import { identityWhatsappHref } from "@/lib/identity/dtsc-identity";
import { contactCopy, readContact } from "@/lib/public-i18n/contact";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

export type Situation = { id: string; quote: string; subject: string };
type Promise = { text: string; lang?: "fr" } | null;

const line = "dtsc-hand mt-1 block w-full min-w-0 rounded-none border-0 border-b border-dtsc-ink bg-transparent px-0 text-lg leading-8 placeholder:text-dtsc-muted focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-dtsc-focus aria-invalid:border-b-2 aria-invalid:border-dtsc-danger";

/** One sheet: what the visitor thinks, a name, one way to answer. WhatsApp opens with the same words. */
export function ContactForm({ situations, initial, email, whatsapp, reply, locale, children }: { situations: Situation[]; initial: string; email: string; whatsapp: string; reply: Promise; locale: PublicLocale; children: ReactNode }) {
  const { form: copy, whatsapp: talk } = contactCopy[locale];
  const [chosen, setChosen] = useState(initial);
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<{ name?: string; answer?: string; sending?: string }>({});
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<{ name: string; answer: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const sentRef = useRef<HTMLHeadingElement>(null);
  const situation = situations.find(({ id }) => id === chosen) ?? situations[situations.length - 1];
  const words = [situation.quote, details.trim()].filter(Boolean).join("\n\n");

  // Another service or industry can lead to this page while it is already open.
  useEffect(() => setChosen(initial), [initial]);
  useEffect(() => { if (sent) sentRef.current?.focus(); }, [sent]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    const [name, company, answer] = ["name", "companyName", "answer"].map((field) => String(values.get(field) ?? "").trim());
    const contact = readContact(answer);
    const found = { ...(name.length < 2 ? { name: copy.errors.name } : {}), ...(contact ? {} : { answer: copy.errors.answer }) };
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first || !contact) { formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(); return; }
    setPending(true);
    const response = await fetch("/api/public/contact", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, companyName: company, ...contact, subject: situation.subject, message: words, source: "landing-contact" }),
    }).catch(() => null);
    setPending(false);
    if (response?.ok) setSent({ name, answer });
    else setErrors({ sending: (response?.status === 429 ? copy.errors.limit : copy.errors.sending).replace("{0}", email) });
  }

  const field = (name: "name" | "companyName" | "answer", label: string, placeholder: string, options: InputHTMLAttributes<HTMLInputElement> & { note?: string } = {}) => {
    const { note, ...input } = options;
    const error = name === "companyName" ? undefined : errors[name];
    return (
      <div className="min-w-0">
        <label className="block font-semibold">
          {label}{note ? <span className="font-normal text-dtsc-muted"> ({note})</span> : null}
          <input name={name} type="text" placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={error ? `contact-${name}-error` : undefined} className={cn(line, "h-13 font-normal")} {...input} />
        </label>
        {error ? <p id={`contact-${name}-error`} className="mt-2 text-base font-medium text-dtsc-danger">{error}</p> : null}
      </div>
    );
  };

  return (
    <div className="grid items-start gap-x-16 gap-y-9 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      {/* On a phone, WhatsApp comes before the sheet: many visitors never need the rest. */}
      <div id="contact" className="min-w-0 lg:row-span-2 scroll-mt-24 border-t-2 border-dtsc-bordeaux bg-dtsc-surface px-5 py-7 text-dtsc-ink sm:p-10 xl:p-12">
        {sent ? (
          <div className="py-6 sm:py-12">
            <h2 ref={sentRef} tabIndex={-1} className="dtsc-h2 break-words outline-none">{copy.sent.title.replace("{0}", () => sent.name)}</h2>
            <p className="mt-4 break-words text-xl leading-8">{copy.sent.text.replace("{0}", () => sent.answer)}</p>
            {reply ? <p lang={reply.lang} className="mt-1 text-xl leading-8">{contactCopy[reply.lang ?? locale].form.sent.delay.replace("{0}", () => reply.text)}</p> : null}
            <button type="button" onClick={() => { setSent(null); setDetails(""); }} className={cn(publicAction.link, "mt-6")}>{copy.sent.again}</button>
          </div>
        ) : (
          <form ref={formRef} noValidate onSubmit={submit}>
            <fieldset className="min-w-0">
              <legend className="font-semibold">{copy.situation}</legend>
              <div className="mt-2">
                {situations.map((item) => (
                  <label key={item.id} className="flex min-h-12 cursor-pointer items-center gap-3.5 border-b border-dtsc-ledger py-1.5 has-checked:bg-dtsc-soft has-focus-visible:outline-2 has-focus-visible:outline-dtsc-focus sm:px-2">
                    <input type="radio" name="situation" value={item.id} checked={item.id === situation.id} onChange={() => setChosen(item.id)} className="size-5 shrink-0 accent-dtsc-action outline-none" />
                    <span className="dtsc-hand min-w-0 text-base leading-8 sm:text-lg sm:leading-8">{item.quote}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-8 grid gap-x-9 gap-y-6 sm:grid-cols-2">
              {field("name", copy.name, copy.namePlaceholder, { autoComplete: "name", maxLength: 120, required: true })}
              {field("companyName", copy.company, copy.companyPlaceholder, { autoComplete: "organization", maxLength: 160, note: copy.optional })}
            </div>
            <label className="mt-6 block font-semibold">
              {copy.details} <span className="font-normal text-dtsc-muted">({copy.optional})</span>
              <textarea name="details" rows={2} maxLength={2_800} value={details} onChange={(event) => setDetails(event.target.value)} placeholder={copy.detailsPlaceholder} className={cn(line, "field-sizing-content min-h-20 resize-y py-2 font-normal")} />
            </label>
            <div className="mt-6">{field("answer", copy.answer, copy.answerPlaceholder, { autoComplete: "tel", maxLength: 180, required: true })}</div>
            <button type="submit" disabled={pending} className={cn(publicAction.navy, "mt-8 min-h-14 text-lg disabled:opacity-70 max-sm:w-full")}>{pending ? copy.pending : copy.submit}</button>
            <p role="alert" className="text-base font-medium text-dtsc-danger">{errors.sending ? <span className="mt-4 block">{errors.sending}</span> : null}</p>
            <PublicLink locale={locale} href="/politique-confidentialite" className={cn(publicAction.link, "mt-2 text-base font-normal")}>{copy.privacy}</PublicLink>
          </form>
        )}
      </div>
      <div className="min-w-0 max-lg:order-first">
        <p className="max-w-[26rem] text-xl leading-8">{talk.text}</p>
        <a href={identityWhatsappHref({ whatsapp }, `${talk.greeting}\n${words}`)} target="_blank" rel="noreferrer" className={cn(publicAction.gold, "mt-5")}>{talk.link}</a>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

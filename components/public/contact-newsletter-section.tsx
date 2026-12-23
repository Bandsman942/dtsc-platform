"use client";

import { useState } from "react";
import { Mail, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { contactNewsletterCopy } from "@/lib/public-i18n/contact-newsletter";
import type { PublicLocale } from "@/lib/public-locale";

export function ContactNewsletterSection({ contactEmail = "contact@dtsc-platform.com", locale }: { contactEmail?: string; locale: PublicLocale }) {
  const { contact, newsletter } = contactNewsletterCopy[locale];
  const [contactMessage, setContactMessage] = useState("");
  const [newsletterMessage, setNewsletterMessage] = useState("");
  const [isContactPending, setIsContactPending] = useState(false);
  const [isNewsletterPending, setIsNewsletterPending] = useState(false);

  async function submitContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsContactPending(true);
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/public/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, source: "landing-contact" }),
    });
    setIsContactPending(false);
    if (response.ok) {
      setContactMessage(contact.success);
      form.reset();
    } else {
      setContactMessage(contact.error.replace("{email}", contactEmail));
    }
  }

  async function submitNewsletter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsNewsletterPending(true);
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/public/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, consent: payload.consent === "on" }),
    });
    setIsNewsletterPending(false);
    if (response.ok) {
      setNewsletterMessage(newsletter.success);
      form.reset();
    } else {
      setNewsletterMessage(newsletter.error);
    }
  }

  return (
    <section id="contact" className="mx-auto w-full max-w-7xl min-w-0 px-4 pb-16 sm:px-6 lg:px-8">
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 overflow-hidden rounded-[1.5rem] border border-dtsc-border bg-[#001736] p-6 text-white shadow-[0_24px_80px_rgba(0,23,54,0.2)] sm:p-8">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-black text-cyan-200">
            <Mail className="h-4 w-4" />
            {contact.badge}
          </p>
          <h2 className="mt-5 text-3xl font-black">{contact.title}</h2>
          <p className="mt-4 max-w-2xl leading-7 text-slate-300">
            {contact.text}
          </p>
          <a href={`mailto:${contactEmail}`} className="mt-5 inline-flex max-w-full break-words font-black text-cyan-200 underline underline-offset-4 hover:text-white">
            {contactEmail}
          </a>
          <form onSubmit={submitContact} className="mt-8 grid min-w-0 gap-3 md:grid-cols-2">
            <Input name="name" placeholder={contact.name} required className="min-w-0 bg-white/10 text-white placeholder:text-slate-300" />
            <Input name="email" type="email" placeholder={contact.email} required className="min-w-0 bg-white/10 text-white placeholder:text-slate-300" />
            <Input name="phone" placeholder={contact.phone} className="min-w-0 bg-white/10 text-white placeholder:text-slate-300" />
            <Input name="companyName" placeholder={contact.company} className="min-w-0 bg-white/10 text-white placeholder:text-slate-300" />
            <Input name="subject" placeholder={contact.subject} required className="min-w-0 bg-white/10 text-white placeholder:text-slate-300 md:col-span-2" />
            <textarea
              name="message"
              placeholder={contact.message}
              className="min-h-36 w-full min-w-0 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-300 focus-visible:ring-2 focus-visible:ring-dtsc-focus md:col-span-2"
              required
            />
            <Button disabled={isContactPending} className="rounded-xl bg-cyan-400 text-dtsc-on-accent hover:bg-cyan-300 md:col-span-2">
              <Send className="h-4 w-4" />
              {isContactPending ? contact.pending : contact.submit}
            </Button>
          </form>
        </div>

        <div className="dtsc-card-alt min-w-0 p-6 sm:p-8">
          <p className="inline-flex items-center gap-2 rounded-full bg-dtsc-soft px-3 py-1.5 text-sm font-black text-dtsc-blue">
            <Sparkles className="h-4 w-4 text-cyan-500" />
            {newsletter.badge}
          </p>
          <h2 className="mt-5 text-2xl font-black text-dtsc-ink">{newsletter.title}</h2>
          <p className="mt-3 leading-7 text-dtsc-muted">
            {newsletter.text}
          </p>
          <form onSubmit={submitNewsletter} className="mt-6 min-w-0 space-y-3">
            <Input name="name" placeholder={contact.name} required className="min-w-0" />
            <Input name="email" type="email" placeholder={contact.email} required className="min-w-0" />
            <Input name="companyName" placeholder={contact.company} className="min-w-0" />
            <Input name="interest" placeholder={newsletter.interest} className="min-w-0" />
            <label className="flex items-start gap-3 rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm leading-6 text-dtsc-muted">
              <input name="consent" type="checkbox" required className="mt-1 h-4 w-4 accent-cyan-500" />
              <span>{newsletter.consent}</span>
            </label>
            <Button disabled={isNewsletterPending} className="w-full rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
              {isNewsletterPending ? newsletter.pending : newsletter.submit}
            </Button>
          </form>
        </div>
      </div>
      <Dialog open={Boolean(contactMessage)} title={contact.dialog} onClose={() => setContactMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{contactMessage}</p>
      </Dialog>
      <Dialog open={Boolean(newsletterMessage)} title={newsletter.dialog} onClose={() => setNewsletterMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{newsletterMessage}</p>
      </Dialog>
    </section>
  );
}

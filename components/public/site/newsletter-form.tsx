"use client";

import { useState, type FormEvent } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import { resourcesCopy } from "@/lib/public-i18n/resources";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

const input = "mt-1.5 block h-12 w-full min-w-0 rounded-label border border-dtsc-muted bg-dtsc-surface px-3 font-normal text-dtsc-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";

export function NewsletterForm({ locale }: { locale: PublicLocale }) {
  const copy = resourcesCopy[locale].newsletter;
  const [state, setState] = useState<"idle" | "pending" | "sent" | "failed">("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "pending") return;
    const values = new FormData(event.currentTarget);
    setState("pending");
    const response = await fetch("/api/public/newsletter", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: values.get("name"), email: values.get("email"), consent: values.get("consent") === "on" }),
    }).catch(() => null);
    setState(response?.ok ? "sent" : "failed");
  }

  return (
    <div>
      {state === "sent" ? null : (
        <form onSubmit={submit} className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <label className="block min-w-0 font-semibold">{copy.name}<input name="name" autoComplete="name" minLength={2} maxLength={120} required className={input} /></label>
          <label className="block min-w-0 font-semibold">{copy.email}<input name="email" type="email" autoComplete="email" maxLength={180} required className={input} /></label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-base leading-6 sm:col-span-2">
            <input name="consent" type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-dtsc-action" />
            <span>{copy.consent}</span>
          </label>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-2">
            <button type="submit" disabled={state === "pending"} className={cn(publicAction.navy, "disabled:opacity-70")}>{state === "pending" ? copy.pending : copy.submit}</button>
            <PublicLink locale={locale} href="/politique-confidentialite" className={cn(publicAction.link, "text-base font-normal")}>{copy.privacy}</PublicLink>
          </div>
        </form>
      )}
      <p role="status" className={cn("font-semibold", state === "sent" ? "text-xl leading-8" : "text-dtsc-danger")}>
        {state === "sent" ? copy.success : state === "failed" ? <span className="mt-4 block">{copy.error}</span> : null}
      </p>
    </div>
  );
}

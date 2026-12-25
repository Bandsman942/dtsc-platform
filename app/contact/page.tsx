import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Gauge,
  GraduationCap,
  Layers3,
  Megaphone,
  Sparkles,
  Target,
} from "lucide-react";
import { platformCopy } from "@/lib/public-i18n/platform";
import { sectorsCopy } from "@/lib/public-i18n/sectors";
import { servicesCopy } from "@/lib/public-i18n/services";
import { serviceIds, serviceSlugs } from "@/lib/public-urls";
import { ContactNewsletterSection } from "@/components/public/contact-newsletter-section";
import { PublicLink } from "@/components/public/public-link";
import { filledRows } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { Accordion, AccordionItem } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { contactPageCopy } from "@/lib/public-i18n/contact-page";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/contact", { fr: publicPagesMetadata.fr.contact, en: publicPagesMetadata.en.contact });

// Wording lives in lib/public-i18n/contact-page.ts.
const needs = [
  { key: "data", icon: BarChart3, accent: "from-sky-500 to-cyan-400", iconClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
  { key: "ai", icon: Bot, accent: "from-violet-500 to-fuchsia-400", iconClass: "bg-violet-500/12 text-violet-600 dark:text-violet-300" },
  { key: "digital", icon: Layers3, accent: "from-indigo-500 to-blue-400", iconClass: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300" },
  { key: "audit", icon: ClipboardCheck, accent: "from-emerald-500 to-teal-400", iconClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  { key: "training", icon: GraduationCap, accent: "from-amber-500 to-yellow-300", iconClass: "bg-amber-500/12 text-amber-800 dark:text-amber-300" },
  { key: "marketing", icon: Megaphone, accent: "from-pink-500 to-rose-400", iconClass: "bg-pink-500/12 text-pink-700 dark:text-pink-300" },
  { key: "printing", icon: FileText, accent: "from-orange-500 to-amber-400", iconClass: "bg-orange-500/12 text-orange-700 dark:text-orange-300" },
] as const;

const proofs = [
  { key: "need", icon: Target },
  { key: "result", icon: Gauge },
  { key: "decision", icon: CheckCircle2 },
] as const;

/** A service page or an industry opens the form with its name as the subject. Anything else is ignored. */
function subjectOf({ service, sector }: Query, locale: PublicLocale) {
  if (service === "dtsc-platform") return platformCopy[locale].subject;
  const industry = sectorsCopy[locale].items.find(({ id }) => id === sector);
  if (industry) return sectorsCopy[locale].subject.replace("{0}", industry.name);
  const id = serviceIds.find((item) => serviceSlugs[item] === service);
  return servicesCopy[locale].items.find((item) => item.id === id)?.name;
}
type Query = { service?: string | string[]; sector?: string | string[] };

export default async function ContactPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [locale, identity, query] = await Promise.all([getPublicLocale(), getDtscIdentity(), searchParams]);
  const copy = contactPageCopy[locale];
  const qualificationCards = needs.map((need) => ({ ...need, ...copy.needs[need.key] }));
  const cards = filledRows(qualificationCards.length);
  return (
    <main lang={locale} className="min-h-screen w-full max-w-[100vw] overflow-x-clip bg-dtsc-page text-dtsc-ink">
      <PublicHeader />

      <section className="relative isolate overflow-hidden border-b border-white/10 bg-[#041326] text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_14%,rgba(34,211,238,0.24),transparent_30%),radial-gradient(circle_at_88%_18%,rgba(139,92,246,0.28),transparent_32%),radial-gradient(circle_at_72%_82%,rgba(236,72,153,0.18),transparent_28%),radial-gradient(circle_at_18%_90%,rgba(245,158,11,0.16),transparent_30%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.1] [background-image:linear-gradient(rgba(255,255,255,.16)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.16)_1px,transparent_1px)] [background-size:36px_36px]" />
        <div className="dtsc-pulse-ring pointer-events-none absolute -right-28 top-12 h-72 w-72 rounded-full border border-cyan-300/30" />
        <div className="dtsc-floating-visual pointer-events-none absolute -left-16 bottom-10 h-44 w-44 rounded-[3rem] border border-violet-300/20 bg-violet-400/10 blur-sm" />

        <div className="relative mx-auto grid w-full max-w-[92rem] items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)] lg:px-8 lg:py-24">
          <div className="dtsc-premium-reveal min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-2 text-xs font-black uppercase tracking-[0.18em] text-cyan-200 backdrop-blur-xl">
              <Sparkles className="h-4 w-4" />
              {copy.hero.badge}
            </p>
            <h1 className="dtsc-display mt-7 max-w-5xl text-white">
              {copy.hero.title} <span className="text-dtsc-gold-action">{copy.hero.titleHighlight}</span>
            </h1>
            <p className="dtsc-premium-reveal-delay dtsc-body-lg mt-7 max-w-3xl text-slate-200">
              {copy.hero.lead}
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="min-h-12 rounded-label border-0 bg-dtsc-gold-action px-6 font-semibold text-dtsc-on-accent hover:bg-dtsc-gold-action-hover">
                <Link href="#contact-form">
                  {copy.hero.expert}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="min-h-12 rounded-2xl border-white/20 bg-white/10 px-6 font-black text-white backdrop-blur-xl hover:-translate-y-0.5 hover:bg-white/16">
                <PublicLink locale={locale} href="/services">{copy.hero.services}</PublicLink>
              </Button>
            </div>

            <div className="mt-9 grid gap-3 sm:grid-cols-3">
              {proofs.map(({ key, icon: ItemIcon }) => (
                <div key={key} className="rounded-2xl border border-white/10 bg-white/8 p-4 backdrop-blur-xl">
                  <ItemIcon className="h-5 w-5 text-cyan-300" />
                  <p className="mt-3 font-black text-white">{copy.hero.proofs[key].title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-300">{copy.hero.proofs[key].text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="dtsc-floating-visual relative min-w-0">
            <div className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-cyan-400/20 via-violet-500/20 to-pink-500/20 blur-3xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/15 bg-white/10 p-5 shadow-[0_32px_100px_rgba(0,0,0,.34)] backdrop-blur-2xl sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-200">{copy.hero.quickLabel}</p>
                  <h2 className="mt-2 text-2xl font-black tracking-[-0.04em] text-white">{copy.hero.quickTitle}</h2>
                </div>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-cyan-200"><Target className="h-6 w-6" /></span>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {qualificationCards.map((item, index) => (
                  <Link
                    key={item.key}
                    href="#contact-form"
                    className="dtsc-premium-reveal group relative overflow-hidden rounded-2xl border border-white/10 bg-[#071427]/55 p-4 sm:last:col-span-2 transition hover:-translate-y-1 hover:border-white/25 hover:bg-[#071427]/75"
                    style={{ animationDelay: `${index * 65}ms` }}
                  >
                    <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.accent}`} />
                    <item.icon className="h-5 w-5 text-cyan-200" />
                    <p className="mt-3 text-sm font-black text-white">{item.service}</p>
                    <ArrowRight className="absolute bottom-4 right-4 h-4 w-4 text-slate-500 transition group-hover:translate-x-1 group-hover:text-white" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="dtsc-public-band-light border-b border-dtsc-border">
        <div className="mx-auto w-full max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,.75fr)_minmax(0,1.25fr)] lg:items-end">
            <div>
              <p className="dtsc-label text-dtsc-blue">{copy.priority.label}</p>
              <h2 className="dtsc-h2 mt-3 text-dtsc-ink">{copy.priority.title}</h2>
            </div>
            <p className="max-w-3xl text-base leading-8 text-dtsc-muted">
              {copy.priority.text}
            </p>
          </div>

          <div className={cn(cards.className, "mt-10 gap-y-4")} style={cards.style}>
            {qualificationCards.map((item, index) => (
              <Link
                key={item.key}
                href="#contact-form"
                className="dtsc-card-hover dtsc-premium-reveal group relative overflow-hidden rounded-[1.5rem] border border-dtsc-border bg-dtsc-surface p-6 shadow-[var(--dtsc-shadow-md)]"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className={`absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r ${item.accent}`} />
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.iconClass}`}>
                  <item.icon className="h-6 w-6" />
                </span>
                <h3 className="mt-5 text-xl font-black tracking-[-0.03em] text-dtsc-ink">{item.title}</h3>
                <p className="mt-3 text-sm leading-6 text-dtsc-muted">{item.text}</p>
                <p className="mt-5 text-xs font-black uppercase tracking-[0.14em] text-dtsc-blue">{item.service}</p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-black text-dtsc-blue">
                  {copy.priority.card}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="dtsc-public-band-cyan border-b border-dtsc-border">
        <div className="mx-auto grid w-full max-w-[92rem] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,.72fr)_minmax(0,1.28fr)] lg:px-8 lg:py-20">
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.method.label}</p>
            <h2 className="dtsc-h2 mt-3 text-dtsc-ink">{copy.method.title}</h2>
            <p className="mt-5 max-w-xl leading-8 text-dtsc-muted">
              {copy.method.text}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {copy.method.steps.map((step, index) => (
              <article key={step.title} className="dtsc-card-hover rounded-[1.35rem] border border-dtsc-border bg-dtsc-surface p-5 shadow-[var(--dtsc-shadow-md)]">
                <div className="flex items-center justify-between gap-4">
                  <span className="dtsc-animated-gradient flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black text-[#001736]">{String(index + 1).padStart(2, "0")}</span>
                  <span className="h-px flex-1 bg-gradient-to-r from-cyan-400 via-violet-400 to-transparent" />
                </div>
                <h3 className="mt-5 text-lg font-black tracking-[-0.025em] text-dtsc-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-dtsc-muted">{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="contact-form" className="dtsc-public-band-light pt-16 lg:pt-20">
        <div className="mx-auto mb-9 max-w-4xl px-4 text-center sm:px-6">
          <p className="dtsc-label text-dtsc-blue">{copy.form.label}</p>
          <h2 className="dtsc-h2 mt-3 text-dtsc-ink">{copy.form.title}</h2>
          <p className="mx-auto mt-4 max-w-2xl leading-7 text-dtsc-muted">
            {copy.form.text}
          </p>
        </div>
        <ContactNewsletterSection contactEmail={identity.email} subject={subjectOf(query, locale)} locale={locale} />
      </section>

      <section className="dtsc-public-band-soft border-t border-dtsc-border">
        <div className="mx-auto grid w-full max-w-[92rem] gap-9 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,.72fr)_minmax(0,1.28fr)] lg:px-8 lg:py-20">
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.faq.label}</p>
            <h2 className="dtsc-h2 mt-3 text-dtsc-ink">{copy.faq.title}</h2>
            <p className="mt-4 max-w-xl leading-7 text-dtsc-muted">
              {copy.faq.text}
            </p>
          </div>
          <Accordion>
            {copy.faq.items.map((item, index) => (
              <AccordionItem key={item.question} title={item.question} defaultOpen={index === 0}>
                {item.answer}
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <PublicFooter call={false} />
    </main>
  );
}

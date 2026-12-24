import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BarChart3,
  BookOpenText,
  Bot,
  Code2,
  BrainCircuit,
  ClipboardCheck,
  Database,
  Download,
  FileText,
  GraduationCap,
  Layers3,
  Megaphone,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ContactNewsletterSection } from "@/components/public/contact-newsletter-section";
import { LazyPublicAgent } from "@/components/public/lazy-public-agent";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PublicPWAInstallCard } from "@/components/pwa/public-pwa-install-card";
import { getAppBaseUrl, getDashboardUrl } from "@/lib/domains";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { publicDocumentationHomeCopy } from "@/lib/public-documentation-home-i18n";
import { publicHomeCopy } from "@/lib/public-i18n/home";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { PublicLink } from "@/components/public/public-link";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/", { fr: publicHomeCopy.fr.metadata, en: publicHomeCopy.en.metadata });

// Wording lives in lib/public-i18n/home.ts; anchors are the section ids of lib/public-site.ts.
const services = [
  { key: "data", icon: Database, href: "/bi-kpi" },
  { key: "ai", icon: BrainCircuit, href: "/ia-entreprise" },
  { key: "digital", icon: Layers3, href: "/solutions" },
  { key: "audit", icon: ClipboardCheck, href: "/services#audit-optimisation" },
  { key: "training", icon: GraduationCap, href: "/ressources" },
  { key: "marketing", icon: Network, href: "/services#marketing-digital" },
  { key: "printing", icon: FileText, href: "/services#imprimerie-numerique" },
] as const;

const proofBorders = ["border-cyan-400", "border-blue-500", "border-emerald-500"];

export default async function HomePage() {
  const [lang, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  const copy = publicHomeCopy[lang];
  const levers = services.map((service) => ({ ...service, ...copy.services.items[service.key] }));
  const docCopy = publicDocumentationHomeCopy[lang];
  const dashboardUrl = getDashboardUrl();
  const installUrl = `${getAppBaseUrl()}/install`;

  return (
    <main lang={lang} className="min-h-screen overflow-x-clip bg-dtsc-page text-dtsc-ink">
      <PublicHeader />

      <section className="relative border-b border-dtsc-border bg-dtsc-surface">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-24 top-16 h-80 w-80 rounded-full border border-cyan-300/35" />
          <div className="absolute right-20 top-32 h-px w-[38rem] rotate-[-18deg] bg-cyan-300/30" />
          <div className="absolute bottom-[-13rem] left-[42%] h-96 w-96 rounded-full border border-blue-200/35" />
        </div>

        <div className="relative mx-auto grid max-w-[92rem] items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:py-28">
          <div>
            <p className="dtsc-label inline-flex items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-300/10 px-3 py-2 text-dtsc-blue">
              <Sparkles className="h-4 w-4" /> {copy.hero.badge}
            </p>
            <h1 className="dtsc-display mt-7 max-w-5xl text-dtsc-ink">{copy.hero.title}</h1>
            <p className="dtsc-body-lg mt-7 max-w-2xl text-dtsc-muted">
              {copy.hero.lead}
            </p>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-dtsc-blue">
              {copy.hero.platform}
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <PublicLink locale={lang} href="/contact" className="inline-flex items-center gap-2 rounded-xl bg-dtsc-action px-5 py-3 font-semibold text-dtsc-action-text shadow-[var(--dtsc-shadow-md)] transition hover:bg-dtsc-action-hover">
                {copy.hero.consultation} <ArrowRight className="h-4 w-4" />
              </PublicLink>
              <PublicLink locale={lang} href="/services" className="inline-flex items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-5 py-3 font-semibold text-dtsc-blue transition hover:bg-dtsc-soft">
                {copy.hero.expertise}
              </PublicLink>
              <PublicLink locale={lang} href="/documentation" className="inline-flex items-center gap-2 px-2 py-3 font-semibold text-dtsc-muted hover:text-dtsc-blue"><BookOpenText className="h-4 w-4" aria-hidden="true" />{docCopy.hero}</PublicLink>
              <Link href={dashboardUrl} className="inline-flex items-center gap-2 px-2 py-3 font-semibold text-dtsc-muted hover:text-dtsc-blue">
                {copy.hero.openPlatform}
              </Link>
              <Link href={installUrl} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-50 px-4 py-2 font-semibold text-[#003366] transition hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-dtsc-focus dark:bg-cyan-300 dark:text-[#001736] dark:hover:bg-cyan-200">
                <Download className="h-4 w-4" aria-hidden="true" />
                {copy.hero.install}
              </Link>
            </div>

            <div className="mt-10 grid max-w-2xl gap-3 sm:grid-cols-3">
              {copy.hero.proofs.map((proof, index) => (
                <div key={proof.title} className={`border-l-2 ${proofBorders[index]} pl-4`}><p className="text-sm font-semibold text-dtsc-ink">{proof.title}</p><p className="mt-1 text-xs leading-5 text-dtsc-muted">{proof.text}</p></div>
              ))}
            </div>
          </div>

          <aside className="min-w-0 border-l border-dtsc-border pl-6 sm:pl-10 lg:pl-12">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-dtsc-blue">{copy.hero.asideLabel}</p>
            <h2 className="mt-3 text-2xl font-semibold leading-snug tracking-tight text-dtsc-ink sm:text-3xl">
              {copy.hero.asideTitle}
            </h2>
            <div className="mt-7 divide-y divide-dtsc-border border-t border-dtsc-border">
              {levers.slice(0, 3).map((lever) => {
                const Icon = lever.icon;
                return (
                  <PublicLink locale={lang} href={lever.href} key={lever.key} className="group flex min-w-0 items-start gap-4 py-5">
                    <Icon className="mt-1 h-5 w-5 shrink-0 text-dtsc-blue" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <strong className="block text-base font-semibold group-hover:text-dtsc-blue">{lever.title}</strong>
                      <span className="mt-1 block text-sm leading-6 text-dtsc-muted">{lever.text}</span>
                    </span>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-dtsc-blue transition group-hover:translate-x-1" aria-hidden="true" />
                  </PublicLink>
                );
              })}
            </div>
            <PublicLink locale={lang} href="/solutions" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-dtsc-blue underline underline-offset-4">
              {copy.hero.asideLink} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PublicLink>
          </aside>
        </div>
      </section>

      <PublicPWAInstallCard locale={lang} />

      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[0.72fr_1.28fr]">
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.problems.label}</p>
            <h2 className="dtsc-h2 mt-4">{copy.problems.title}</h2>
            <p className="mt-5 leading-7 text-dtsc-muted">{copy.problems.text}</p>
          </div>
          <div className="divide-y divide-dtsc-border border-y border-dtsc-border">
            {copy.problems.items.map(({ title, text }) => (
              <div key={title} className="grid gap-2 py-5 sm:grid-cols-[1fr_1fr]">
                <h3 className="font-semibold text-dtsc-ink">{title}</h3>
                <p className="text-sm leading-6 text-dtsc-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-dtsc-border bg-dtsc-surface">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-3xl">
            <p className="dtsc-label text-dtsc-blue">{copy.services.label}</p>
            <h2 className="dtsc-h2 mt-4">{copy.services.title}</h2>
            <p className="mt-5 leading-7 text-dtsc-muted">{copy.services.text}</p>
          </div>

          <div className="mt-10 grid min-w-0 gap-x-10 md:grid-cols-2 xl:grid-cols-3">
            {levers.map((lever) => {
              const Icon = lever.icon;
              return (
                <PublicLink locale={lang} key={lever.key} href={lever.href} className="group block min-w-0 border-t border-dtsc-border py-6 transition-colors">
                  <Icon className="h-6 w-6 text-dtsc-blue" aria-hidden="true" />
                  <h3 className="mt-4 text-xl font-semibold tracking-tight text-dtsc-ink group-hover:text-dtsc-blue">{lever.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-dtsc-muted">{lever.text}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-dtsc-blue">
                    {copy.services.explore} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </PublicLink>
              );
            })}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.industries.label}</p>
            <h2 className="dtsc-h2 mt-4">{copy.industries.title}</h2>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {copy.industries.items.map((sector) => (
                <PublicLink locale={lang} key={sector} href="/secteurs" className="flex min-w-0 items-center gap-3 border-b border-dtsc-border py-4 font-medium text-dtsc-ink transition-colors hover:text-dtsc-blue">
                  <ShieldCheck className="h-5 w-5 text-dtsc-blue" />{sector}
                </PublicLink>
              ))}
            </div>
          </div>
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.method.label}</p>
            <div className="mt-4 divide-y divide-dtsc-border border-y border-dtsc-border">
              {copy.method.items.map((item, index) => (
                <div key={item.title} className="grid gap-3 py-5 sm:grid-cols-[3rem_1fr]">
                  <span className="text-sm font-bold text-dtsc-blue">{String(index + 1).padStart(2, "0")}</span>
                  <div><h3 className="text-lg font-semibold text-dtsc-ink">{item.title}</h3><p className="mt-2 text-sm leading-6 text-dtsc-muted">{item.text}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden border-y border-white/10 bg-[#001736] text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_20%,rgba(34,211,238,.23),transparent_31%),radial-gradient(circle_at_88%_12%,rgba(139,92,246,.25),transparent_32%),radial-gradient(circle_at_72%_95%,rgba(236,72,153,.15),transparent_28%)]" />
        <div className="relative mx-auto grid max-w-[92rem] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-end lg:px-8 lg:py-20">
          <div>
            <p className="dtsc-label text-cyan-300">{copy.platform.label}</p>
            <h2 className="dtsc-h2 mt-4 max-w-4xl text-white">{copy.platform.title}</h2>
            <p className="mt-5 max-w-3xl leading-7 text-slate-200">
              {copy.platform.text}
            </p>
          </div>
          <Link href={dashboardUrl} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-[#001736] shadow-[0_18px_50px_rgba(0,0,0,.22)] transition hover:-translate-y-0.5">
            {copy.platform.link} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="dtsc-label text-dtsc-blue">{copy.resources.label}</p>
            <h2 className="dtsc-h2 mt-4">{copy.resources.title}</h2>
            <p className="mt-5 leading-7 text-dtsc-muted">{copy.resources.text}</p>
            <PublicLink locale={lang} href="/ressources" className="mt-7 inline-flex items-center gap-2 font-semibold text-dtsc-blue">{copy.resources.link} <ArrowRight className="h-4 w-4" /></PublicLink>
          </div>
          <div className="grid min-w-0 gap-6 sm:grid-cols-3">
            <PublicLink locale={lang} href="/bi-kpi" className="group block border-t border-dtsc-border pt-5">
              <BarChart3 className="h-6 w-6 text-dtsc-blue" aria-hidden="true" />
              <h3 className="mt-3 font-semibold group-hover:text-dtsc-blue">{copy.resources.data.title}</h3>
              <p className="mt-2 text-sm leading-6 text-dtsc-muted">{copy.resources.data.text}</p>
            </PublicLink>
            <PublicLink locale={lang} href="/ia-entreprise" className="group block border-t border-dtsc-border pt-5">
              <Bot className="h-6 w-6 text-dtsc-blue" aria-hidden="true" />
              <h3 className="mt-3 font-semibold group-hover:text-dtsc-blue">{copy.resources.ai.title}</h3>
              <p className="mt-2 text-sm leading-6 text-dtsc-muted">{copy.resources.ai.text}</p>
            </PublicLink>
            <PublicLink locale={lang} href="/ressources" className="group block border-t border-dtsc-border pt-5">
              <Megaphone className="h-6 w-6 text-dtsc-blue" aria-hidden="true" />
              <h3 className="mt-3 font-semibold group-hover:text-dtsc-blue">{copy.resources.growth.title}</h3>
              <p className="mt-2 text-sm leading-6 text-dtsc-muted">{copy.resources.growth.text}</p>
            </PublicLink>
          </div>
        </div>
        <div className="mt-10 grid min-w-0 gap-6 rounded-2xl border border-dtsc-border bg-dtsc-surface p-5 shadow-sm sm:p-7 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-dtsc-blue"><BookOpenText className="h-4 w-4" aria-hidden="true" />{docCopy.eyebrow}</p>
            <h3 className="mt-3 text-xl font-semibold tracking-tight text-dtsc-ink sm:text-2xl">{docCopy.title}</h3>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-dtsc-muted">{docCopy.description}</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-3 lg:max-w-sm">
            <PublicLink locale={lang} href="/documentation?audience=users" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-dtsc-action px-4 py-3 text-sm font-semibold text-dtsc-action-text hover:bg-dtsc-action-hover"><BookOpenText className="h-4 w-4" aria-hidden="true" />{docCopy.userGuides}<ArrowRight className="h-4 w-4" aria-hidden="true" /></PublicLink>
            <PublicLink locale={lang} href="/documentation?audience=developers" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border px-4 py-3 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft"><Code2 className="h-4 w-4" aria-hidden="true" />{docCopy.developers}</PublicLink>
          </div>
        </div>
      </section>

      <section className="border-t border-dtsc-border bg-dtsc-surface">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-3xl"><p className="dtsc-label text-dtsc-blue">{copy.action.label}</p><h2 className="dtsc-h2 mt-4">{copy.action.title}</h2></div>
          <ContactNewsletterSection contactEmail={identity.email} locale={lang} />
        </div>
      </section>

      <PublicFooter />
      <LazyPublicAgent locale={lang} />
    </main>
  );
}

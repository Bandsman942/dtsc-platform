import type { Metadata } from "next";
import { publicColumn, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { ContactForm, type Situation } from "@/components/public/site/contact-form";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { identityLocation, identityPromise, identityWhatsappHref } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { contactCopy } from "@/lib/public-i18n/contact";
import { platformCopy } from "@/lib/public-i18n/platform";
import { sectorsCopy } from "@/lib/public-i18n/sectors";
import { servicesCopy } from "@/lib/public-i18n/services";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { serviceIds, serviceSlugs } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/contact", { fr: contactCopy.fr.metadata, en: contactCopy.en.metadata });

type Query = { service?: string | string[]; sector?: string | string[] };

/** The sentences to choose from. A service, an industry or DTSC Platform arrives with its own already chosen; anything else is ignored. */
function situationsFor({ service, sector }: Query, locale: PublicLocale): { situations: Situation[]; initial: string } {
  const { form } = contactCopy[locale];
  const industry = sectorsCopy[locale].items.find(({ id }) => id === sector);
  const arrival: Situation[] = industry
    ? [{ id: "sector", quote: form.sector.replace("{0}", industry.name), subject: sectorsCopy[locale].subject.replace("{0}", industry.name) }]
    : service === "dtsc-platform" ? [{ id: "platform", quote: form.platform, subject: platformCopy[locale].subject }] : [];
  return {
    situations: [...arrival, ...servicesCopy[locale].items.map(({ id, quote, name }) => ({ id, quote, subject: name })), { id: "unsure", quote: form.unsure, subject: form.unsureSubject }],
    initial: arrival[0]?.id ?? serviceIds.find((id) => serviceSlugs[id] === service) ?? "unsure",
  };
}

export default async function ContactPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [locale, identity, query] = await Promise.all([getPublicLocale(), getDtscIdentity(), searchParams]);
  const copy = contactCopy[locale];
  const { questions } = await getSiteContent(locale);
  const { situations, initial } = situationsFor(query, locale);
  const [hours, reply] = [identityPromise(identity, "hours", locale), identityPromise(identity, "reply", locale)];
  const details = [
    { label: copy.details.whatsapp, value: identity.whatsapp, href: identityWhatsappHref(identity) },
    { label: copy.details.phone, value: identity.phone, href: `tel:${identity.phone?.replace(/ /g, "")}` },
    { label: copy.details.email, value: identity.email, href: `mailto:${identity.email}` },
    { label: copy.details.address, value: [identity.address, identityLocation(identity, locale)].filter(Boolean).join(", ") },
    { label: copy.details.hours, value: hours?.text, lang: hours?.lang },
  ];
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <div className="dtsc-cloth">
          <div className={cn(publicColumn, "pb-14 pt-10 sm:pb-20 sm:pt-14 lg:pb-24 lg:pt-16")}>
            <h1 className="dtsc-page-title max-w-[15em] text-balance">{copy.title}</h1>
            <p className="mb-9 mt-5 max-w-[38rem] text-xl leading-8 text-dtsc-cloth-muted lg:mb-12">{copy.lead}</p>
            <ContactForm situations={situations} initial={initial} email={identity.email} whatsapp={identity.whatsapp} reply={reply} locale={locale}>
              <dl className="border-t border-dtsc-gold pt-4">
                {details.filter(({ value }) => value).map(({ label, value, href, lang }) => (
                  <div key={label} className="py-1.5">
                    <dt className="text-base font-semibold text-dtsc-gold-action">{label}</dt>
                    <dd lang={lang} className="break-words">{href ? <a href={href} className="inline-flex min-h-11 items-center underline decoration-dtsc-gold underline-offset-4 hover:text-dtsc-gold-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus">{value}</a> : <span className="block py-2">{value}</span>}</dd>
                  </div>
                ))}
              </dl>
            </ContactForm>
          </div>
        </div>
        <PublicSection ground="paper" titleId="contact-next">
          <h2 id="contact-next" className="dtsc-h2">{copy.next.title}</h2>
          <ol className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-3">
            {copy.next.steps.map((step, index) => (
              <li key={step.title}>
                <span aria-hidden="true" className="dtsc-hand block text-4xl leading-[3.75rem]">{index + 1}</span>
                <h3 className="mt-2 text-2xl font-semibold leading-8">{step.title}</h3>
                <p className="mt-1.5 max-w-[24rem] text-dtsc-muted">{step.text}</p>
                {index === 0 && reply ? <p lang={reply.lang} className="mt-1.5 font-semibold">{contactCopy[reply.lang ?? locale].next.delay.replace("{0}", () => reply.text)}</p> : null}
              </li>
            ))}
          </ol>
        </PublicSection>
        <PublicQuestions title={copy.questions.title} items={[...copy.questions.items.map(({ question, answer }) => ({ id: question, question, answer: [answer] })), ...questions.contact]} />
      </div>
      <PublicFooter call={false} />
    </main>
  );
}

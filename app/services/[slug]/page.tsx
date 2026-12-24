import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { ServiceFacts } from "@/components/public/site/service-facts";
import { ServiceSample } from "@/components/public/site/service-sample";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { servicesCopy } from "@/lib/public-i18n/services";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { serviceIds, servicePath, serviceSlugs } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

const findService = async ({ params }: Props) => {
  const { slug } = await params;
  return serviceIds.find((id) => serviceSlugs[id] === slug) ?? notFound();
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const id = await findService(props);
  const wording = (locale: "fr" | "en") => {
    const { name, description } = servicesCopy[locale].items.find((service) => service.id === id)!;
    return { title: name, description };
  };
  return publicPageMetadata(servicePath(id), { fr: wording("fr"), en: wording("en") });
}

export default async function ServicePage(props: Props) {
  const [id, locale] = await Promise.all([findService(props), getPublicLocale()]);
  const { items, page: copy } = servicesCopy[locale];
  const { services } = await getSiteContent(locale);
  const position = items.findIndex((item) => item.id === id);
  const service = items[position];
  const next = items[(position + 1) % items.length];
  const facts = services[id];
  const questions = [...service.questions, ...copy.common].map(({ question, answer }, index) => ({ id: `${id}-${index}`, question, answer: [answer] }));
  const chip = "inline-flex min-h-11 items-center rounded-label border px-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader
          title={service.name} lead={service.answer} quote={service.quote}
          before={
            <nav aria-label={copy.choose} className="mb-8 lg:mb-12">
              <PublicLink locale={locale} href="/services" className={cn(publicAction.clothLink, "lg:hidden")}>{copy.all}</PublicLink>
              <ul className="hidden flex-wrap gap-2 lg:flex">
                {items.map((item) => (
                  <li key={item.id}>
                    <PublicLink locale={locale} href={servicePath(item.id)} aria-current={item.id === id ? "page" : undefined} className={cn(chip, item.id === id ? "border-dtsc-gold-action text-dtsc-gold-action" : "border-dtsc-cloth-rule text-white hover:border-white")}>{item.name}</PublicLink>
                  </li>
                ))}
              </ul>
            </nav>
          }
        >
          <PublicLink locale={locale} href={`/contact?service=${serviceSlugs[id]}#contact`} className={publicAction.gold}>{copy.propose}</PublicLink>
        </PublicPageHeader>

        <PublicSection ground="mist" titleId="service-changes">
          <h2 id="service-changes" className="dtsc-h2 max-w-[18em]">{copy.changes.title}</h2>
          <table className="mt-8 w-full border-collapse border-t-2 border-dtsc-bordeaux bg-dtsc-surface text-left lg:mt-10">
            <thead className="max-sm:sr-only">
              <tr className="border-b border-dtsc-ledger text-base text-dtsc-muted">
                <th scope="col" className="w-1/2 px-5 py-3.5 font-semibold sm:px-8">{copy.changes.before}</th>
                <th scope="col" className="border-l-2 border-dtsc-bordeaux px-5 py-3.5 font-semibold sm:px-8">{copy.changes.after}</th>
              </tr>
            </thead>
            <tbody>
              {service.changes.map(({ before, after }) => (
                <tr key={before} className="border-b border-dtsc-ledger last:border-b-0 max-sm:grid max-sm:gap-1 max-sm:px-5 max-sm:py-5">
                  <td className="dtsc-hand text-base leading-8 sm:px-8 sm:py-5 sm:text-lg sm:leading-9">{before}</td>
                  <td className="text-xl font-medium leading-8 sm:border-l-2 sm:border-dtsc-bordeaux sm:px-8 sm:py-5">{after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PublicSection>

        <PublicSection ground="paper" titleId="service-receive" className="grid items-start gap-x-20 gap-y-12 lg:grid-cols-[1fr_1.25fr]">
          <div>
            <h2 id="service-receive" className="dtsc-h2">{copy.receive}</h2>
            <ul className="mt-6 border-b border-dtsc-ink">
              {service.receive.map((line) => <li key={line} className="border-t border-dtsc-ink py-4 text-xl leading-7">{line}</li>)}
            </ul>
          </div>
          <div className="min-w-0">
            <ServiceSample sample={service.sample} example={copy.example} />
            <h3 className="dtsc-h3 mt-10">{copy.tasks}</h3>
            <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
              {service.tasks.map((task) => <li key={task} className="border-b border-dtsc-ledger py-3">{task}</li>)}
            </ul>
          </div>
        </PublicSection>

        {facts ? <ServiceFacts id={id} facts={facts} copy={copy.facts} /> : null}
        <PublicQuestions title={copy.questions} items={questions} />

        <nav aria-label={copy.next} className="border-t border-dtsc-border bg-dtsc-surface">
          <PublicLink locale={locale} href={servicePath(next.id)} className="group mx-auto flex w-full max-w-[92rem] flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-8 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-dtsc-focus sm:px-6 lg:px-8">
            <span className="text-base text-dtsc-muted">{copy.next}</span>
            <span className="text-2xl font-semibold tracking-tight group-hover:underline group-hover:decoration-dtsc-gold group-hover:underline-offset-4">{next.name}</span>
          </PublicLink>
        </nav>
      </div>
      <PublicFooter />
    </main>
  );
}

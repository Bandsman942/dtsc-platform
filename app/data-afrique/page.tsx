import type { Metadata } from "next";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, RuledList } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PagePhoto } from "@/components/public/site/page-photo";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { ReadingHeader } from "@/components/public/site/reading-header";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { dataAfricaCopy } from "@/lib/public-i18n/data-africa";
import { resourcesCopy } from "@/lib/public-i18n/resources";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { servicePath } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/data-afrique", { fr: dataAfricaCopy.fr.metadata, en: dataAfricaCopy.en.metadata });

const column = "mx-auto w-full max-w-[48rem] px-4 sm:px-6";

export default async function DataAfriquePage() {
  const locale = await getPublicLocale();
  const copy = dataAfricaCopy[locale];
  const { photos } = await getSiteContent(locale);
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-surface text-xl leading-8 text-dtsc-ink">
      <PublicHeader />
      <article className="pb-16 sm:pb-24">
        <ReadingHeader back={resourcesCopy[locale].article.back} title={copy.title} lead={copy.lead} locale={locale}><span>{copy.byline}</span></ReadingHeader>
        {photos.data ? <div className="mx-auto mt-10 w-full max-w-[82rem] px-4 sm:px-6"><PagePhoto photo={photos.data} sizes="(min-width: 1312px) 1264px, 100vw" className="aspect-[3/2] sm:aspect-[21/9]" /></div> : null}

        <ul className="mx-auto mt-12 grid w-full max-w-[60rem] gap-x-14 gap-y-9 px-4 sm:grid-cols-2 sm:px-6">
          {copy.figures.map((item) => (
            <li key={item.id} className="border-t-2 border-dtsc-bordeaux pt-5">
              <p className="text-6xl font-semibold leading-none tracking-tight sm:text-7xl">{item.figure}</p>
              <p className="mt-4 text-lg leading-7">{item.text}</p>
              <p className="mt-2 text-base text-dtsc-muted"><a href={`#source-${item.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-dtsc-ink focus-visible:outline-2 focus-visible:outline-dtsc-focus">{item.source}</a></p>
            </li>
          ))}
        </ul>

        <div className={column}>
          <h2 className="mt-14 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{copy.why.title}</h2>
          <div className="mt-4 space-y-4">{copy.why.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
          <figure className="my-12 border-y border-dtsc-bordeaux py-7">
            <blockquote className="dtsc-hand text-xl leading-10 sm:text-3xl sm:leading-[3.5rem]">{copy.quote}</blockquote>
            <figcaption className="mt-3 text-lg leading-7 text-dtsc-muted">{copy.quoteText}</figcaption>
          </figure>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{copy.see.title}</h2>
          <p className="mt-4">{copy.see.text}</p>
          <RuledList items={copy.see.items} className="mt-7" />
          <h2 className="mt-14 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{copy.start.title}</h2>
          <p className="mt-4">{copy.start.text}</p>
          <ol className="mt-6">
            {copy.start.steps.map((step, index) => (
              <li key={step.title} className="flex items-baseline gap-5 border-t border-dtsc-ledger py-5 sm:gap-7">
                <span aria-hidden="true" className="dtsc-hand w-8 shrink-0 text-2xl leading-9">{index + 1}</span>
                <div className="min-w-0"><h3 className="text-xl font-semibold leading-7">{step.title}</h3><p className="mt-1 text-lg leading-7 text-dtsc-muted">{step.text}</p></div>
              </li>
            ))}
          </ol>
          <p className="border-t border-dtsc-ledger pt-6">{copy.start.after}</p>
          <PublicLink locale={locale} href={servicePath("data")} className={cn(publicAction.navy, "mt-8 text-lg")}>{copy.service}</PublicLink>

          <h2 className="mt-16 text-xl font-semibold">{copy.sourcesTitle}</h2>
          <ul className="mt-3 border-b border-dtsc-ledger text-base leading-6">
            {copy.sources.map((source) => (
              <li key={source.id} id={`source-${source.id}`} className="scroll-mt-24 border-t border-dtsc-ledger">
                <a href={source.href} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center py-2.5 text-dtsc-blue underline underline-offset-4 hover:text-dtsc-ink focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                  <span className="min-w-0">{source.label} ({source.note})<span className="sr-only">, {copy.newTab}</span></span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </article>
      <PublicQuestions title={copy.questionsTitle} items={copy.questions.map(({ question, answer }) => ({ id: question, question, answer: [answer] }))} />
      <PublicFooter />
    </main>
  );
}

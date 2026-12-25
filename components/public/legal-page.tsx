import { ArrowUpRight, ChevronDown } from "lucide-react";
import { LegalTranslationNotice } from "@/components/public/public-language-notice";
import { PublicLink } from "@/components/public/public-link";
import { PublicPageHeader } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { ACCOUNT_LEGAL_DOCUMENT_VERSION } from "@/lib/account-consent";
import { identityLocation, identityWhatsappHref, withIdentity, type DtscIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { legalDocuments } from "@/lib/legal";
import { laws, type LawKey } from "@/lib/legal/references";
import type { LegalBlock, LegalPageKey, LegalReference, LegalSection } from "@/lib/legal/types";
import { legalFrameCopy } from "@/lib/public-i18n/legal-frame";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

const paths: Record<LegalPageKey, string> = { terms: "/conditions-utilisation", privacy: "/politique-confidentialite", cookies: "/politique-cookies" };
const focus = "rounded-label focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const column = "mx-auto w-full max-w-[92rem] px-4 sm:px-6 lg:px-8";

/** Terms, privacy and cookies: contents, numbered articles, legal references next to each one, identity of DTSC. */
export async function LegalPage({ page, locale }: { page: LegalPageKey; locale: PublicLocale }) {
  const identity = await getDtscIdentity();
  const document = withIdentity(legalDocuments[page][locale], identity);
  const copy = legalFrameCopy[locale];
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-CD", { dateStyle: "long", timeZone: "UTC" }).format(new Date(ACCOUNT_LEGAL_DOCUMENT_VERSION));
  const quoted = (Object.keys(laws) as LawKey[]).filter((law) => document.sections.some((section) => section.references.some((reference) => reference.law === law)));

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-dtsc-ink">
      <PublicHeader />
      <LegalTranslationNotice />

      <PublicPageHeader title={document.title} lead={document.intro} before={
        <nav aria-label={copy.pagesLabel} className="mb-8 lg:mb-12">
          <ul className="flex flex-wrap gap-2">
            {(Object.keys(paths) as LegalPageKey[]).map((key) => (
              <li key={key}>
                <PublicLink href={paths[key]} locale={locale} aria-current={key === page ? "page" : undefined}
                  className={cn("inline-flex min-h-11 items-center rounded-label border px-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus", key === page ? "border-dtsc-gold-action text-dtsc-gold-action" : "border-dtsc-cloth-rule text-white hover:border-white")}>
                  {copy.pages[key]}
                </PublicLink>
              </li>
            ))}
          </ul>
        </nav>
      }>
        <ul className="flex flex-wrap gap-x-7 gap-y-1 text-base text-dtsc-cloth-muted">
          {[copy.version.replace("{version}", ACCOUNT_LEGAL_DOCUMENT_VERSION), copy.effective.replace("{date}", date), copy.law].map((item) => <li key={item}>{item}</li>)}
        </ul>
      </PublicPageHeader>

      <section aria-labelledby="legal-essentials" className={cn(column, "pt-10 lg:pt-14")}>
        <h2 id="legal-essentials" className="dtsc-h3">{copy.essentials}</h2>
        <ul className="mt-5 grid gap-px overflow-hidden rounded-label border border-dtsc-border bg-dtsc-border sm:grid-cols-2 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none">
          {document.essentials.map((item) => (
            <li key={item.title} className="border-t-2 border-dtsc-bordeaux bg-dtsc-surface p-5">
              <p className="font-semibold">{item.title}</p>
              <p className="mt-1.5 text-sm leading-6 text-dtsc-muted">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className={cn(column, "grid gap-8 py-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14 lg:py-14")}>
        <aside>
          <details className="group rounded-label border border-dtsc-border bg-dtsc-surface lg:hidden">
            <summary className={cn("flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-semibold [&::-webkit-details-marker]:hidden", focus)}>
              {copy.contents}<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <Contents sections={document.sections} className="border-t border-dtsc-border p-2" />
          </details>
          <nav aria-labelledby="legal-contents" className="sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto lg:block">
            <p id="legal-contents" className="px-3 pb-2 text-sm font-semibold">{copy.contents}</p>
            <Contents sections={document.sections} />
          </nav>
        </aside>

        <div className="min-w-0 max-w-3xl">
          {document.sections.map((section, index) => (
            <article key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-24 border-b border-dtsc-border pb-10 pt-10 first:pt-0">
              <p className="text-sm text-dtsc-blue">{copy.article} {index + 1}</p>
              <h2 id={`${section.id}-title`} className="dtsc-h3 mt-1">{section.title}</h2>
              <p className="mt-3 text-lg leading-7 text-dtsc-ink">{section.summary}</p>
              <div className="mt-5 grid gap-5">{section.blocks.map((block, position) => <Block key={position} block={block} />)}</div>
              <References references={section.references} locale={locale} />
            </article>
          ))}

          <Identity identity={identity} locale={locale} />

          <section aria-labelledby="legal-sources" className="scroll-mt-24 pt-10">
            <h2 id="legal-sources" className="dtsc-h3">{copy.sources.title}</h2>
            <p className="mt-2 text-dtsc-muted">{copy.sources.text}</p>
            <ul className="mt-5 divide-y divide-dtsc-border border-y border-dtsc-border">
              {quoted.map((law) => (
                <li key={law} className="py-4">
                  <a href={laws[law].href} target="_blank" rel="noreferrer" className={cn("inline-flex min-h-11 items-center gap-2 font-semibold text-dtsc-blue underline underline-offset-4", focus)}>
                    <span>{laws[law][locale].name}</span><ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="sr-only"> ({copy.sources.newTab})</span>
                  </a>
                  <p className="mt-1 text-sm leading-6 text-dtsc-muted">{laws[law][locale].purpose}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}

function Contents({ sections, className }: { sections: LegalSection[]; className?: string }) {
  return (
    <ol className={className}>
      {sections.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className={cn("flex min-h-11 items-center gap-3 px-3 py-2 text-sm leading-5 text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink", focus)}>
            <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}</span>{section.title}
          </a>
        </li>
      ))}
    </ol>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (block.type === "text") return <p className="leading-7 text-dtsc-muted">{block.text}</p>;
  if (block.type === "list") {
    return <ul className="grid list-disc gap-2.5 pl-5 leading-7 text-dtsc-muted marker:text-dtsc-blue">{block.items.map((item) => <li key={item} className="pl-1">{item}</li>)}</ul>;
  }
  // On a phone each row becomes a card. The explicit roles keep it a table for screen readers.
  return (
    <table role="table" className="block w-full overflow-hidden rounded-label border border-dtsc-border bg-dtsc-surface text-left text-sm leading-6 md:table md:border-separate md:border-spacing-0">
      <caption className="sr-only">{block.caption}</caption>
      <thead role="rowgroup" className="sr-only md:not-sr-only md:table-header-group">
        <tr role="row">{block.head.map((label) => <th key={label} role="columnheader" scope="col" className="bg-dtsc-soft px-4 py-3 font-semibold">{label}</th>)}</tr>
      </thead>
      <tbody role="rowgroup" className="block divide-y divide-dtsc-border md:table-row-group">
        {block.rows.map((row) => (
          <tr key={row[0]} role="row" className="grid gap-2 p-4 md:table-row md:p-0">
            {row.map((cell, index) => (
              <td key={index} role={index === 0 ? "rowheader" : "cell"} className={cn("block break-words align-top md:table-cell md:border-t md:border-dtsc-border md:px-4 md:py-3", index === 0 ? "font-semibold" : "text-dtsc-muted")}>
                {index > 0 ? <span className="block text-xs font-semibold text-dtsc-ink md:hidden" aria-hidden="true">{block.head[index]}</span> : null}{cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function References({ references, locale }: { references: LegalReference[]; locale: PublicLocale }) {
  const copy = legalFrameCopy[locale];
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-dtsc-muted">{copy.basis}</span>
      {references.map(({ law, articles }) => (
        <a key={law} href={laws[law].href} target="_blank" rel="noreferrer" title={laws[law][locale].name} className={cn("inline-flex min-h-11 items-center gap-1.5 border border-dtsc-border bg-dtsc-surface px-3 py-1.5 text-dtsc-blue hover:bg-dtsc-soft", focus)}>
          <span>{laws[law][locale].short}{articles ? `, ${copy.articles} ${articles}` : ""}</span><ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="sr-only"> ({copy.sources.newTab})</span>
        </a>
      ))}
    </div>
  );
}

function Identity({ identity, locale }: { identity: DtscIdentity; locale: PublicLocale }) {
  const copy = withIdentity(legalFrameCopy[locale].identity, identity);
  const rows: Array<[string, string | null, string?]> = [
    [copy.name, `${identity.name} — ${identity.fullName}`],
    [copy.legalForm, identity.legalForm],
    [copy.address, [identity.address, identityLocation(identity, locale)].filter(Boolean).join(", ")],
    [copy.tradeRegister, identity.tradeRegister],
    [copy.nationalId, identity.nationalId],
    [copy.taxId, identity.taxId],
    [copy.shareCapital, identity.shareCapital],
    [copy.email, identity.email, `mailto:${identity.email}`],
    [copy.phone, identity.phone, `tel:${identity.phone?.replace(/ /g, "")}`],
    [identity.phone ? "WhatsApp" : copy.phoneAndWhatsapp, identity.whatsapp, identityWhatsappHref(identity)],
    [copy.website, identity.website],
  ];
  return (
    <section id="contact-legal" aria-labelledby="legal-identity" className="scroll-mt-24 border-b border-dtsc-border py-10">
      <h2 id="legal-identity" className="dtsc-h3">{copy.title}</h2>
      <p className="mt-2 text-dtsc-muted">{copy.text}</p>
      <dl className="mt-5 divide-y divide-dtsc-border rounded-label border border-dtsc-border bg-dtsc-surface px-4 text-sm sm:px-5">
        {rows.filter(([, value]) => value).map(([label, value, href]) => (
          <div key={label} className="grid gap-1 py-3 sm:grid-cols-[13rem_1fr] sm:items-center">
            <dt className="text-dtsc-muted">{label}</dt>
            <dd className="break-words font-semibold">{href ? <a href={href} className={cn("inline-flex min-h-11 items-center text-dtsc-blue underline underline-offset-4", focus)}>{value}</a> : value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

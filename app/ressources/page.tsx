import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { ArrowRight, ArrowLeft } from "lucide-react";
import { HorizontalRail } from "@/components/public/horizontal-rail";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { NewsletterForm } from "@/components/public/site/newsletter-form";
import { PagePhoto } from "@/components/public/site/page-photo";
import { prisma } from "@/lib/prisma";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { dataAfricaCopy } from "@/lib/public-i18n/data-africa";
import { publicationDate, resourcesCopy } from "@/lib/public-i18n/resources";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { publicHref } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/ressources", { fr: resourcesCopy.fr.metadata, en: resourcesCopy.en.metadata });
export const dynamic = "force-dynamic";

const PAGE_SIZE = 12;
const categories = [
  "ARTICLE", "GUIDE", "CAS_PRATIQUE", "DEMONSTRATION",
  "PROJET", "ANNONCE", "REFLEXION_BUSINESS_TECH", "RESSOURCE",
] as const;

type Filters = {
  q?: string | string[];
  category?: string | string[];
  page?: string | string[];
  order?: string | string[];
};
type Props = { searchParams?: Promise<Filters> };

function first(value: string | string[] | undefined) {
  return typeof value === "string" ? value : Array.isArray(value) ? value[0] || "" : "";
}

function resourceUrl(filters: { q?: string; category?: string; order?: string; page?: number }, locale: PublicLocale) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.order === "oldest") params.set("order", "oldest");
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return publicHref("/ressources" + (query ? "?" + query : ""), locale);
}

export default async function RessourcesPage({ searchParams }: Props) {
  const [queryParams, locale] = await Promise.all([searchParams || Promise.resolve({} as Filters), getPublicLocale()]);
  const copy = resourcesCopy[locale];
  const q = first(queryParams.q).trim().slice(0, 80);
  const rawCategory = first(queryParams.category);
  const category = categories.find((code) => code === rawCategory) || "";
  const order = first(queryParams.order) === "oldest" ? "oldest" : "recent";
  const requestedPage = Math.min(10000, Math.max(1, Number.parseInt(first(queryParams.page), 10) || 1));

  const baseWhere: Prisma.PublicPublicationWhereInput = { published: true };
  const filteredWhere: Prisma.PublicPublicationWhereInput = {
    ...baseWhere,
    ...(category ? { category } : {}),
    ...(q ? { OR: [
      { title: { contains: q, mode: "insensitive" } },
      { excerpt: { contains: q, mode: "insensitive" } },
      { category: { contains: q, mode: "insensitive" } },
      { slug: { contains: q, mode: "insensitive" } },
    ] } : {}),
  };
  const recentOrder: Prisma.PublicPublicationOrderByWithRelationInput[] = [
    { publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" },
  ];
  const listOrder: Prisma.PublicPublicationOrderByWithRelationInput[] = order === "oldest"
    ? [{ publishedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }]
    : recentOrder;

  const [total, categoryTotals, { photos }] = await Promise.all([
    prisma.publicPublication.count({ where: filteredWhere }),
    prisma.publicPublication.groupBy({ by: ["category"], where: baseWhere, _count: { _all: true } }),
    getSiteContent(locale),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const publications = await prisma.publicPublication.findMany({
    where: filteredWhere, orderBy: listOrder, skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true, slug: true, title: true, excerpt: true, category: true,
      publishedAt: true, createdAt: true, locale: true,
    },
  });

  const totals = new Map(categoryTotals.map((row) => [row.category, row._count._all]));
  const totalPublished = categoryTotals.reduce((sum, row) => sum + row._count._all, 0);
  // An empty category is a dead end. The one in the address stays: the visitor must be able to leave it.
  const filled = categories.filter((code) => totals.get(code) || code === category);
  const baseFilters = { q, category, order };
  const report = dataAfricaCopy[locale];
  const chip = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-label border px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
  const chipState = (active: boolean) => cn(chip, active ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-muted bg-dtsc-surface text-dtsc-ink hover:bg-dtsc-soft");
  const sort = (active: boolean) => cn("inline-flex min-h-11 items-center underline-offset-4", active ? "font-semibold text-dtsc-ink underline" : "text-dtsc-muted hover:text-dtsc-ink hover:underline");

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} />

        <PublicSection ground="soft" titleId="resources-report">
          <PublicLink locale={locale} href="/data-afrique" className="group grid items-center gap-x-16 gap-y-9 focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-dtsc-focus lg:grid-cols-[1.2fr_1fr]">
            {photos.data ? <PagePhoto photo={photos.data} sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[16/10]" /> : (
              <div className="border-t-2 border-dtsc-bordeaux bg-dtsc-surface order-last p-7 sm:p-11">
                <p className="text-7xl font-semibold leading-none tracking-tight sm:text-8xl">{report.figures[0].figure}</p>
                <p className="mt-5 max-w-[28rem] text-xl leading-8">{report.figures[0].text}</p>
                <p className="mt-3 text-base text-dtsc-muted">{report.figures[0].source}</p>
              </div>
            )}
            <div>
              <p className="font-semibold text-dtsc-gold-text">{copy.report.label}</p>
              <h2 id="resources-report" className="dtsc-h2 mt-2">{report.title}</h2>
              <p className="mt-5 max-w-[34rem] text-xl leading-8 text-dtsc-muted">{report.lead}</p>
              <p className="mt-5 font-semibold text-dtsc-blue underline underline-offset-4 group-hover:text-dtsc-ink">{copy.report.read}</p>
            </div>
          </PublicLink>
        </PublicSection>

        <PublicSection ground="paper" id="catalogue" titleId="resources-list">
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-12 gap-y-6">
            <h2 id="resources-list" className="dtsc-h2">{copy.catalog}</h2>
            {totalPublished ? (
              <form action={publicHref("/ressources", locale)} method="get" role="search" className="flex w-full min-w-0 max-w-[30rem] items-end gap-2.5">
                {category ? <input type="hidden" name="category" value={category} /> : null}
                {order === "oldest" ? <input type="hidden" name="order" value="oldest" /> : null}
                <label className="min-w-0 flex-1 font-semibold">{copy.searchLabel}
                  <input name="q" type="search" maxLength={80} defaultValue={q} className="mt-1.5 block h-12 w-full min-w-0 rounded-label border border-dtsc-muted bg-dtsc-surface px-3 font-normal text-dtsc-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus" />
                </label>
                <button type="submit" className={cn(publicAction.navy, "shrink-0 px-4 sm:px-6")}>{copy.search}</button>
              </form>
            ) : null}
          </div>

          {totalPublished ? <>
            <HorizontalRail label={copy.filterByCategory}>
              <Link scroll={false} href={resourceUrl({ q, order }, locale)} aria-current={!category ? "page" : undefined} className={chipState(!category)}>{copy.all} <span>{totalPublished}</span></Link>
              {filled.map((code) => (
                <Link key={code} scroll={false} href={resourceUrl({ q, category: code === category ? "" : code, order }, locale)} aria-current={category === code ? "page" : undefined} className={chipState(category === code)}>
                  {copy.categories[code]} <span>{totals.get(code) || 0}</span>
                </Link>
              ))}
            </HorizontalRail>
            <div className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-x-6 text-base">
              <p className="text-dtsc-muted" role="status">{total} {total <= 1 ? copy.result : copy.results}</p>
              <div className="flex flex-wrap items-center gap-x-4" role="group" aria-label={copy.sortLabel}>
                <span className="text-dtsc-muted">{copy.sortLabel}</span>
                <Link scroll={false} href={resourceUrl({ q, category }, locale)} aria-current={order === "recent" ? "page" : undefined} className={sort(order === "recent")}>{copy.newest}</Link>
                <Link scroll={false} href={resourceUrl({ q, category, order: "oldest" }, locale)} aria-current={order === "oldest" ? "page" : undefined} className={sort(order === "oldest")}>{copy.oldest}</Link>
              </div>
            </div>
          </> : null}

          {publications.length ? (
            <ul className="mt-3 border-t-2 border-dtsc-bordeaux">
              {publications.map((publication) => {
                const lang = publication.locale === locale ? undefined : publication.locale;
                return (
                  <li key={publication.id} className="border-b border-dtsc-ledger">
                    <Link href={publicHref("/ressources/" + publication.slug, locale)} className="group grid min-w-0 gap-x-10 gap-y-1.5 py-6 focus-visible:outline-2 focus-visible:outline-dtsc-focus lg:grid-cols-[10rem_minmax(0,1fr)_auto] lg:items-baseline">
                      <span className="font-semibold text-dtsc-gold-text">{copy.categories[publication.category as keyof typeof copy.categories] || publication.category}</span>
                      <span className="min-w-0">
                        <strong lang={lang} className="block break-words text-2xl font-semibold leading-8 tracking-tight group-hover:underline group-hover:underline-offset-4">{publication.title}</strong>
                        <span lang={lang} className="mt-1.5 block max-w-[46rem] break-words text-dtsc-muted">{publication.excerpt}</span>
                      </span>
                      <span className="text-base text-dtsc-muted">{publicationDate(publication.publishedAt || publication.createdAt, locale)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : totalPublished ? (
            <div className="mt-3 border-t-2 border-dtsc-bordeaux py-9">
              <h3 className="text-2xl font-semibold">{copy.emptyTitle}</h3>
              <p className="mt-2 text-dtsc-muted">{copy.emptyDescription}</p>
              <PublicLink locale={locale} href="/ressources#catalogue" className={cn(publicAction.link, "mt-3")}>{copy.reset}</PublicLink>
            </div>
          ) : <p className="mt-6 max-w-[34rem] text-xl leading-8 text-dtsc-muted">{copy.soon}</p>}

          {totalPages > 1 ? (
            <nav aria-label={copy.pagination} className="mt-6 flex flex-wrap items-center justify-between gap-4">
              {page > 1 ? <Link href={resourceUrl({ ...baseFilters, page: page - 1 }, locale) + "#catalogue"} rel="prev" className={publicAction.link}><ArrowLeft className="h-4 w-4" aria-hidden="true" />{copy.previous}</Link> : <span />}
              <span className="text-dtsc-muted">{copy.page} {page} / {totalPages}</span>
              {page < totalPages ? <Link href={resourceUrl({ ...baseFilters, page: page + 1 }, locale) + "#catalogue"} rel="next" className={publicAction.link}>{copy.next}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link> : <span />}
            </nav>
          ) : null}
        </PublicSection>

        <PublicSection ground="mist" id="newsletter" titleId="resources-newsletter" className="grid gap-x-20 gap-y-9 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <h2 id="resources-newsletter" className="dtsc-h2 max-w-[12em]">{copy.newsletter.title}</h2>
            <p className="mt-4 max-w-[30rem] text-dtsc-muted">{copy.newsletter.text}</p>
          </div>
          <NewsletterForm locale={locale} />
        </PublicSection>

        <PublicSection ground="cloth" titleId="resources-guides" className="flex flex-wrap items-center justify-between gap-x-14 gap-y-7 !py-12 sm:!py-16">
          <div className="min-w-0 max-w-[44rem]">
            <h2 id="resources-guides" className="dtsc-h2">{copy.documentation.title}</h2>
            <p className="mt-3 text-xl leading-8 text-dtsc-cloth-muted">{copy.documentation.text}</p>
          </div>
          <PublicLink locale={locale} href="/documentation" className={publicAction.gold}>{copy.documentation.link}</PublicLink>
        </PublicSection>
      </div>
      <PublicFooter />
    </main>
  );
}

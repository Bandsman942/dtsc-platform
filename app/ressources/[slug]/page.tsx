import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicationCommentDeepLink } from "@/components/public/publication-comment-deep-link";
import { PublicationEngagement } from "@/components/public/publication-engagement";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PublicArticleContent } from "@/components/public/public-article-content";
import { PublicSection } from "@/components/public/public-section";
import { ReadingHeader } from "@/components/public/site/reading-header";
import { ShareActionButton } from "@/components/ui/share-action-button";
import { getCurrentUser } from "@/lib/auth";
import { getPublicBaseUrl, getSignInUrl } from "@/lib/domains";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getAppSettings } from "@/lib/settings";
import { prisma } from "@/lib/prisma";
import { publicationDate, resourcesCopy } from "@/lib/public-i18n/resources";
import { getPublicLocale } from "@/lib/public-locale";
import { publicHref } from "@/lib/public-urls";
import { hasHtmlMarkup, sanitizeRichHtml } from "@/lib/rich-content";

function withArticleHeadingAnchors(html: string) {
  const sections: Array<{ id: string; title: string; level: number }> = [];
  const enriched = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/gi, (_markup, rawLevel: string, inside: string) => {
    const id = "dtsc-reading-" + (sections.length + 1);
    const title = inside.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    sections.push({ id, title, level: Number(rawLevel) });
    return "<h" + rawLevel + ' id="' + id + '">' + inside + "</h" + rawLevel + ">";
  });
  return { enriched, sections };
}

function estimateReadingMinutes(content: string) {
  const words = content.replace(/<[^>]*>/g, " ").trim().split(/\s+/u).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

type Params = { params: Promise<{ slug: string }>; searchParams?: Promise<{ commentId?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getPublicLocale()]);
  const publication = await prisma.publicPublication.findFirst({
    where: { slug, published: true },
    select: { title: true, excerpt: true, content: true, seoJson: true, createdAt: true, updatedAt: true, publishedAt: true, author: { select: { name: true, publicProfileConsent: true } } },
  });

  if (!publication) return { title: resourcesCopy[locale].article.notFound };
  const storedSeo = publication.seoJson;
  const seo = storedSeo && typeof storedSeo === "object" && !Array.isArray(storedSeo) ? storedSeo as Record<string, unknown> : {};
  const seoTitle = typeof seo.title === "string" && seo.title.trim() ? seo.title : publication.title;
  const seoDescription = typeof seo.description === "string" && seo.description.trim() ? seo.description : publication.excerpt;
  const sanitizedImageMatch = hasHtmlMarkup(publication.content)
    ? sanitizeRichHtml(publication.content).match(/<img\s[^>]*src="([^"]+)"/i)
    : null;
  const coverSource = sanitizedImageMatch?.[1]?.replace(/&amp;/g, "&") || "/dtsc-logo.png";
  const coverUrl = new URL(coverSource, getPublicBaseUrl() || "https://dtsc-platform.com").toString();

  return {
    title: seoTitle,
    description: seoDescription,
    alternates: { canonical: `/ressources/${slug}` },
    openGraph: {
      type: "article",
      url: new URL(`/ressources/${slug}`, getPublicBaseUrl() || "https://dtsc-platform.com").toString(),
      title: seoTitle,
      description: seoDescription,
      images: [{ url: coverUrl, alt: publication.title }],
      publishedTime: (publication.publishedAt || publication.createdAt).toISOString(),
      modifiedTime: publication.updatedAt.toISOString(),
      ...(publication.author?.publicProfileConsent ? { authors: [publication.author.name] } : {}),
    },
    twitter: { card: "summary_large_image", title: seoTitle, description: seoDescription, images: [coverUrl] },
  };
}

export default async function PublicationPage({ params, searchParams }: Params) {
  const { slug } = await params;
  const { commentId } = searchParams ? await searchParams : {};
  const [locale, publication, currentUser, settings] = await Promise.all([
    getPublicLocale(),
    prisma.publicPublication.findFirst({
      where: { slug, published: true },
      include: {
        author: { select: { name: true, jobTitle: true, avatarUrl: true, publicProfileConsent: true } },
        comments: {
          orderBy: { createdAt: "asc" },
          include: { user: { select: { id: true, name: true, role: true, avatarUrl: true } } },
        },
        reactions: { select: { value: true, userId: true } },
      },
    }),
    getCurrentUser(),
    getAppSettings(),
  ]);

  if (!publication) notFound();
  const articleContent = hasHtmlMarkup(publication.content) ? sanitizeRichHtml(publication.content) : "";
  const { enriched: articleHtml, sections: articleSections } = withArticleHeadingAnchors(articleContent);
  const relatedPublications = await prisma.publicPublication.findMany({
    where: { published: true, category: publication.category, id: { not: publication.id } },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 3,
    select: { id: true, slug: true, title: true, excerpt: true, locale: true },
  });
  const readingMinutes = estimateReadingMinutes(publication.content);
  const articleUrl = new URL(`/ressources/${publication.slug}`, getPublicBaseUrl() || "https://dtsc-platform.com").toString();
  const identity = await getDtscIdentity();
  const articleStructuredData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: publication.title,
    description: publication.excerpt,
    mainEntityOfPage: articleUrl,
    url: articleUrl,
    datePublished: (publication.publishedAt || publication.createdAt).toISOString(),
    dateModified: publication.updatedAt.toISOString(),
    publisher: { "@type": "Organization", name: identity.fullName },
    author: { "@type": publication.author?.publicProfileConsent ? "Person" : "Organization", name: publication.author?.publicProfileConsent ? publication.author.name : identity.fullName },
    inLanguage: publication.locale || "fr",
  };

  const copy = resourcesCopy[locale];
  // The site speaks the language of the address, the article keeps its own.
  const lang = publication.locale === locale ? undefined : publication.locale;
  const signedBy = publication.author?.publicProfileConsent ? publication.author : null;
  const publishedOn = publicationDate(publication.publishedAt || publication.createdAt, locale);
  const category = copy.categories[publication.category as keyof typeof copy.categories] || publication.category;

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-surface text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(articleStructuredData).replace(/</g, "\\u003c") }} />
      <article className="pb-14 sm:pb-20">
        <ReadingHeader back={copy.article.back} kicker={category} title={publication.title} lead={publication.excerpt} lang={lang} locale={locale}>
          {signedBy?.avatarUrl ? <Image src={signedBy.avatarUrl} alt="" width={44} height={44} unoptimized className="size-11 rounded-label object-cover" /> : null}
          <span className="min-w-0 break-words">{copy.article.byline.replace("{0}", () => signedBy ? [signedBy.name, signedBy.jobTitle].filter(Boolean).join(", ") : identity.name).replace("{1}", publishedOn)}</span>
          <span>{copy.article.minutes.replace("{0}", String(readingMinutes))}</span>
          <ShareActionButton title={publication.title} text={publication.excerpt} url={publicHref(`/ressources/${publication.slug}`, locale)} label={copy.article.share} copiedLabel={copy.article.copied} className="min-h-11 !rounded-label border-dtsc-muted bg-dtsc-surface text-base text-dtsc-ink hover:bg-dtsc-soft sm:ml-auto" />
        </ReadingHeader>

        <div className="dtsc-article-reader mx-auto w-full max-w-[48rem] min-w-0 px-4 pt-10 sm:px-6 sm:pt-12">
          {articleSections.length > 1 ? (
            <nav aria-label={copy.article.tableLabel} className="mb-11 border-y border-dtsc-ledger py-5">
              <p className="font-semibold">{copy.article.table}</p>
              <ol lang={lang} className="mt-1 grid">
                {articleSections.map((section) => (
                  <li key={section.id} className={section.level === 3 ? "pl-5" : ""}>
                    <a href={"#" + section.id} className="inline-flex min-h-11 items-center text-dtsc-blue underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-dtsc-focus">{section.title}</a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          <div lang={lang}>
            {hasHtmlMarkup(publication.content) ? <PublicArticleContent html={articleHtml} /> : (
              <div className="dtsc-publication-content">
                {publication.content.split("\n").filter((paragraph) => paragraph.trim()).map((paragraph, index) => <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>)}
              </div>
            )}
          </div>
          <PublicationCommentDeepLink commentId={commentId} />
          <PublicationEngagement
            publicationId={publication.id}
            comments={JSON.parse(JSON.stringify(publication.comments))}
            reactions={publication.reactions}
            currentUser={currentUser ? { id: currentUser.id, role: currentUser.role, name: currentUser.name } : null}
            commentEditWindowMinutes={settings.commentEditWindowMinutes}
            signInHref={getSignInUrl(new URL(publicHref(`/ressources/${publication.slug}`, locale), articleUrl).toString())}
            locale={locale}
          />
        </div>
      </article>
      {relatedPublications.length ? (
        <PublicSection ground="mist" titleId="article-related">
          <div className="mx-auto max-w-[60rem]">
            <h2 id="article-related" className="dtsc-h2">{copy.article.related}</h2>
            <ul className="mt-7 border-t-2 border-dtsc-bordeaux">
              {relatedPublications.map((item) => (
                <li key={item.id} lang={item.locale === locale ? undefined : item.locale} className="border-b border-dtsc-muted">
                  <Link href={publicHref("/ressources/" + item.slug, locale)} className="group block min-w-0 py-5 focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                    <strong className="block break-words text-2xl font-semibold leading-8 tracking-tight group-hover:underline group-hover:underline-offset-4">{item.title}</strong>
                    <span className="mt-1.5 line-clamp-2 text-dtsc-muted">{item.excerpt}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </PublicSection>
      ) : null}
      <PublicFooter />
    </main>
  );
}

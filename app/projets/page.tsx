import type { Metadata } from "next";
import { PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { ProjectIdeas } from "@/components/public/site/project-ideas";
import { ProjectList } from "@/components/public/site/project-list";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { projectsCopy } from "@/lib/public-i18n/projects";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/projets", { fr: projectsCopy.fr.metadata, en: projectsCopy.en.metadata });

export default async function ProjetsPage() {
  const locale = await getPublicLocale();
  const copy = projectsCopy[locale];
  const { projects, ideas } = await getSiteContent(locale);
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} />
        {projects.client.length ? (
          <PublicSection ground="mist" titleId="projects-clients">
            <h2 id="projects-clients" className="dtsc-h2">{copy.clients}</h2>
            <ProjectList items={projects.client} copy={copy} locale={locale} />
          </PublicSection>
        ) : null}
        {projects.own.length ? (
          <PublicSection ground="soft" titleId="projects-own">
            <h2 id="projects-own" className="dtsc-h2">{copy.own}</h2>
            <ProjectList items={projects.own} copy={copy} locale={locale} />
          </PublicSection>
        ) : null}
        {ideas.length ? (
          <PublicSection ground="paper" titleId="projects-ideas">
            <h2 id="projects-ideas" className="dtsc-h2">{copy.ideas.title}</h2>
            <p className="mt-5 max-w-[38rem] text-xl leading-8 text-dtsc-muted">{copy.ideas.text}</p>
            <ProjectIdeas items={ideas} copy={copy.ideas} locale={locale} titleId="projects-ideas" />
          </PublicSection>
        ) : null}
      </div>
      <PublicFooter />
    </main>
  );
}

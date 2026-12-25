"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { previewFontStyles } from "@/components/admin/site-content/preview-fonts";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { LedgerCarousel } from "@/components/public/home/ledger-carousel";
import { publicColumn, PublicSection } from "@/components/public/public-section";
import { PagePhoto } from "@/components/public/site/page-photo";
import { ProjectIdeas } from "@/components/public/site/project-ideas";
import { ProjectList } from "@/components/public/site/project-list";
import { Team } from "@/components/public/site/team";
import { LogoStrip } from "@/components/public/site/logo-strip";
import { ServiceFacts } from "@/components/public/site/service-facts";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { Testimonials } from "@/components/public/site/testimonials";
import { Dialog } from "@/components/ui/dialog";
import { ViewSwitch } from "@/components/workspace/view-switch";
import { publicSiteContent, shownItems, siteSections, type SiteItems, type SiteSection } from "@/lib/public-content/site-content";
import { aboutCopy } from "@/lib/public-i18n/about";
import { publicHomeCopy } from "@/lib/public-i18n/home";
import { projectsCopy } from "@/lib/public-i18n/projects";
import { servicesCopy } from "@/lib/public-i18n/services";
import { siteSectionsCopy } from "@/lib/public-i18n/site-sections";
import type { PublicLocale } from "@/lib/public-locale";
import { photoPlaces } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

const SCREENS = { phone: { width: 390, height: 700 }, computer: { width: 1280, height: 800 } } as const;

/**
 * The real components of the site, drawn in a frame that has the width of the chosen screen: its breakpoints are those
 * a visitor gets. Nothing is saved and no address is opened.
 */
export function SitePreview({ section, items, onClose }: { section: SiteSection; items: SiteItems[SiteSection]; onClose: () => void }) {
  const { tr, locale: accountLocale } = useConsoleCopy();
  const [screen, setScreen] = useState<keyof typeof SCREENS>("phone");
  const [locale, setLocale] = useState<PublicLocale>(accountLocale);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState(0);
  const roomRef = useRef<HTMLDivElement>(null);
  const { width, height } = SCREENS[screen];
  const scale = room ? Math.min(1, room / width) : 1;

  useEffect(() => {
    if (!roomRef.current) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    observer.observe(roomRef.current);
    return () => observer.disconnect();
  }, []);

  function prepare(frame: HTMLIFrameElement) {
    const page = frame.contentDocument;
    if (!page) return;
    page.documentElement.className = document.documentElement.className;
    page.documentElement.style.colorScheme = document.documentElement.style.colorScheme;
    for (const sheet of document.head.querySelectorAll('link[rel="stylesheet"], style')) page.head.append(sheet.cloneNode(true));
    const fonts = page.createElement("style");
    fonts.textContent = previewFontStyles;
    page.head.append(fonts);
    setBody(page.body);
  }

  const content = publicSiteContent({ ...Object.fromEntries(siteSections.map((id) => [id, []])), [section]: items } as unknown as SiteItems, locale);
  const copy = siteSectionsCopy[locale];
  const projects = projectsCopy[locale];
  const shown = shownItems(content, section);

  return (
    <Dialog open title={tr("Aperçu")} onClose={onClose} className="max-w-6xl">
      <div className="flex flex-wrap gap-3">
        <ViewSwitch label={tr("Écran")} items={[{ label: tr("Téléphone"), active: screen === "phone", onSelect: () => setScreen("phone") }, { label: tr("Ordinateur"), active: screen === "computer", onSelect: () => setScreen("computer") }]} />
        <ViewSwitch label={tr("Langue du site")} items={[{ label: tr("Français"), active: locale === "fr", onSelect: () => setLocale("fr") }, { label: tr("Anglais"), active: locale === "en", onSelect: () => setLocale("en") }]} />
      </div>
      {shown ? null : <p role="status" className="mt-4 text-body text-dtsc-muted">{tr("Rien ne s’affichera sur le site : tous les éléments sont masqués ou hors dates.")}</p>}
      <div ref={roomRef} className={cn("mt-4 overflow-hidden", !shown && "hidden")}>
        <div className="mx-auto overflow-hidden rounded-control border border-dtsc-border" style={{ width: width * scale, height: height * scale }}>
          <iframe data-site-preview={screen} title={tr("Aperçu de la section")} srcDoc="<!doctype html><html><head></head><body></body></html>" onLoad={(event) => prepare(event.currentTarget)}
            style={{ width, height, maxWidth: "none", border: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
        </div>
      </div>
      {body ? createPortal(
        <div lang={locale} onClickCapture={(event) => { if ((event.target as Element).closest("a")) event.preventDefault(); }} className="dtsc-public-header min-h-screen bg-dtsc-page text-lg leading-7 text-dtsc-ink">
          {content.registers.length ? <div className="dtsc-cloth"><div className={cn(publicColumn, "pt-10")}><LedgerCarousel copy={{ ...publicHomeCopy[locale].ledger, pages: content.registers }} /></div></div> : null}
          <LogoStrip title={copy.clients} titleId="preview-clients" logos={content.clients} copy={copy} />
          <LogoStrip title={copy.partners} titleId="preview-partners" logos={content.partners} copy={copy} />
          <Testimonials items={content.testimonials} copy={copy} locale={locale} />
          <PublicQuestions title={copy.questions.home} items={content.questions.home} />
          <PublicQuestions title={copy.questions.platform} items={content.questions.platform} />
          <PublicQuestions title={copy.questions.pricing} items={content.questions.pricing} />
          {servicesCopy[locale].items.map(({ id, name }) => { const facts = content.services[id]; return facts ? <ServiceFacts key={id} id={id} facts={facts} copy={{ ...servicesCopy[locale].page.facts, title: name }} /> : null; })}
          {(["client", "own"] as const).map((origin) => content.projects[origin].length ? (
            <PublicSection key={origin} ground="mist" titleId={`preview-${origin}`}>
              <h2 id={`preview-${origin}`} className="dtsc-h2">{origin === "own" ? projects.own : projects.clients}</h2>
              <ProjectList items={content.projects[origin]} copy={projects} locale={locale} />
            </PublicSection>
          ) : null)}
          {content.ideas.length ? <PublicSection ground="paper" titleId="preview-ideas"><h2 id="preview-ideas" className="dtsc-h2">{projects.ideas.title}</h2><ProjectIdeas items={content.ideas} copy={projects.ideas} locale={locale} titleId="preview-ideas" /></PublicSection> : null}
          {content.team.length ? <PublicSection ground="mist" titleId="preview-team"><h2 id="preview-team" className="dtsc-h2">{aboutCopy[locale].team.title}</h2><Team members={content.team} copy={aboutCopy[locale].team} locale={locale} /></PublicSection> : null}
          {photoPlaces.map((place) => { const photo = content.photos[place]; return photo ? <div key={place} className={cn(publicColumn, "py-8")}><PagePhoto photo={photo} sizes="100vw" className={place === "about" ? "aspect-[4/3]" : "aspect-[16/9]"} /></div> : null; })}
        </div>, body) : null}
    </Dialog>
  );
}

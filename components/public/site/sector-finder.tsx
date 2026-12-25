"use client";

import { Fragment, useEffect, useState } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import { PagePhoto } from "@/components/public/site/page-photo";
import type { SiteContent } from "@/lib/public-content/site-content";
import type { sectorsCopy } from "@/lib/public-i18n/sectors";
import type { PublicLocale } from "@/lib/public-locale";
import { sectorIds, type SectorId } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

/** One industry open at a time: dividers over a sheet on a wide screen, an accordion on a phone. `/secteurs#sante` opens its own. */
export function SectorFinder({ copy, photos, locale }: { copy: (typeof sectorsCopy)["fr"]; photos: SiteContent["photos"]; locale: PublicLocale }) {
  const [active, setActive] = useState<SectorId>(copy.items[0].id);

  useEffect(() => {
    const follow = () => {
      const id = sectorIds.find((sector) => `#${sector}` === window.location.hash);
      if (id) setActive(id);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  function open(id: SectorId) {
    setActive(id);
    window.history.replaceState(window.history.state, "", `#${id}`);
    // On a phone, the sheet that closes above can push the chosen name out of the screen.
    window.requestAnimationFrame(() => {
      const button = document.getElementById(id);
      if (button && button.getBoundingClientRect().top < 72) button.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  return (
    <div role="group" aria-label={copy.choose} className="relative -mt-12 grid gap-1.5 lg:grid-cols-7 lg:gap-y-0">
      {copy.items.map((sector) => {
        const current = sector.id === active;
        const photo = photos[sector.id];
        return (
          <Fragment key={sector.id}>
            <button id={sector.id} type="button" aria-expanded={current} aria-controls={`sector-${sector.id}`} onClick={() => open(sector.id)}
              className={cn("flex min-h-14 scroll-mt-20 items-center justify-between gap-4 rounded-label px-5 py-2 text-left text-lg font-semibold leading-6 shadow-control transition-colors focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-dtsc-focus lg:row-start-1 lg:justify-center lg:self-end lg:rounded-b-none lg:px-3 lg:text-center lg:text-base lg:leading-5 lg:shadow-none", current ? "bg-dtsc-surface text-dtsc-ink max-lg:rounded-b-none lg:min-h-16" : "bg-dtsc-gold-action text-dtsc-on-accent hover:bg-dtsc-gold-action-hover")}>
              {sector.name}<span aria-hidden="true" className="text-3xl font-normal leading-6 lg:hidden">{current ? "−" : "+"}</span>
            </button>
            <section id={`sector-${sector.id}`} aria-labelledby={`${sector.id}-name`} hidden={!current} className="border-t-2 border-dtsc-bordeaux bg-dtsc-surface max-lg:-mt-1.5 max-lg:mb-2 lg:col-span-7 lg:row-start-2 lg:rounded-b-label lg:shadow-floating">
              <div className="grid lg:grid-cols-[1.35fr_1fr]">
                <div className="min-w-0 px-5 py-7 sm:px-8 lg:px-12 lg:py-12">
                  <p className="dtsc-hand text-lg leading-9 sm:text-xl sm:leading-10">{sector.quote}</p>
                  <h2 id={`${sector.id}-name`} className="dtsc-h2 mt-5">{sector.name}</h2>
                  <p className="mt-1.5 text-dtsc-muted">{sector.who}</p>
                  <p className="mt-5 max-w-[36rem] text-xl leading-8">{sector.answer}</p>
                  {photo ? <div className="mt-8"><PagePhoto photo={photo} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[16/9]" /></div> : null}
                </div>
                <div className="min-w-0 bg-dtsc-soft px-5 py-7 sm:px-8 lg:px-12 lg:py-12">
                  <h3 className="font-semibold text-dtsc-gold-text">{copy.first}</h3>
                  <p className="mt-1.5 text-2xl font-semibold leading-8">{sector.first}</p>
                  <h3 className="mt-7 font-semibold text-dtsc-gold-text">{copy.next}</h3>
                  <ul>{sector.next.map((item) => <li key={item} className="border-b border-dtsc-ledger py-3">{item}</li>)}</ul>
                  <PublicLink locale={locale} href={`/contact?sector=${sector.id}#contact`} className={cn(publicAction.navy, "mt-7")}>{copy.action}</PublicLink>
                </div>
              </div>
            </section>
          </Fragment>
        );
      })}
    </div>
  );
}

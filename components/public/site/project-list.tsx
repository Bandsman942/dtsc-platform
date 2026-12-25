"use client";

import Image from "next/image";
import { useState } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import type { ProjectView } from "@/lib/public-content/site-content";
import type { projectsCopy } from "@/lib/public-i18n/projects";
import { servicesCopy } from "@/lib/public-i18n/services";
import type { PublicLocale } from "@/lib/public-locale";
import { servicePath, type ServiceId } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

/** Projects opened at once. The others stay in the page, for search engines, until the visitor asks for them. */
const STEP = 6;

/** Work really delivered, as many as DTSC enters in the Console: problem, work, result. */
export function ProjectList({ items, copy, locale }: { items: ProjectView[]; copy: (typeof projectsCopy)["fr"]; locale: PublicLocale }) {
  const [service, setService] = useState<ServiceId | null>(null);
  const [limit, setLimit] = useState(STEP);
  const names = servicesCopy[locale].items;
  const present = names.filter(({ id }) => items.some((item) => item.service === id));
  const chosen = items.filter((item) => !service || item.service === service);
  const left = chosen.length - limit;
  const choose = (id: ServiceId | null) => { setService(id); setLimit(STEP); };
  const chip = "min-h-11 rounded-label border px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
  return (
    <>
      {items.length > STEP && present.length > 1 ? (
        <div role="group" aria-label={copy.filter} className="mt-7 flex flex-wrap gap-2">
          {[{ id: null, name: copy.all }, ...present].map(({ id, name }) => (
            <button key={id ?? "all"} type="button" aria-pressed={service === id} onClick={() => choose(id)} className={cn(chip, service === id ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-ink bg-dtsc-surface text-dtsc-ink hover:bg-dtsc-soft")}>{name}</button>
          ))}
        </div>
      ) : null}
      <ol className="mt-8 grid gap-6 lg:mt-10 lg:gap-8">
        {items.map((item) => {
          const position = chosen.indexOf(item);
          return <li key={item.id} hidden={position < 0 || position >= limit}><Project item={item} copy={copy} locale={locale} serviceName={names.find(({ id }) => id === item.service)?.name} /></li>;
        })}
      </ol>
      {left > 0 ? <button type="button" onClick={() => setLimit(limit + STEP)} className={cn(publicAction.navy, "mt-8")}>{copy.more.replace("{0}", String(left))}</button> : null}
    </>
  );
}

function Project({ item, copy, locale, serviceName }: { item: ProjectView; copy: (typeof projectsCopy)["fr"]; locale: PublicLocale; serviceName?: string }) {
  const parts: Array<[string, string[]]> = [[copy.problem, item.problem], [copy.work, item.work], [copy.result, item.result]];
  const external = item.link?.startsWith("https://");
  const see = <>{copy.see}<span className="sr-only">{` : ${item.title}`}</span></>;
  return (
    <article lang={item.lang} data-project className={cn("min-w-0 rounded-label border-t-2 border-dtsc-bordeaux bg-dtsc-surface shadow-control", item.picture && "grid items-start lg:grid-cols-[1.25fr_1fr]")}>
      {item.picture ? (
        <div className="relative aspect-[5/3] overflow-hidden bg-dtsc-soft lg:m-8 lg:mr-0 lg:rounded-label lg:border lg:border-dtsc-gold">
          <Image src={item.picture} alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" unoptimized className="object-cover object-top" />
        </div>
      ) : null}
      <div className="min-w-0 break-words px-5 py-7 sm:px-8 sm:py-8 lg:px-10">
        <h3 className="dtsc-h3">{item.title}</h3>
        {item.client ? <p className="mt-1 font-semibold">{item.client}</p> : null}
        {item.service && serviceName ? <PublicLink lang={locale} locale={locale} href={servicePath(item.service)} className="mt-1 inline-flex min-h-11 items-center text-base text-dtsc-blue underline underline-offset-4 hover:text-dtsc-ink">{serviceName}</PublicLink> : null}
        <dl className={cn("mt-4 grid gap-x-12 gap-y-5", !item.picture && "lg:grid-cols-3")}>
          {parts.filter(([, text]) => text.length).map(([label, text]) => (
            <div key={label} className="min-w-0">
              <dt lang={locale} className="font-semibold text-dtsc-gold-text">{label}</dt>
              <dd className="mt-1 space-y-2">{text.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</dd>
            </div>
          ))}
        </dl>
        {item.link ? external
          ? <a lang={locale} href={item.link} target="_blank" rel="noopener noreferrer" className={cn(publicAction.link, "mt-4")}>{see}</a>
          : <PublicLink lang={locale} locale={locale} href={item.link} className={cn(publicAction.link, "mt-4")}>{see}</PublicLink> : null}
      </div>
    </article>
  );
}

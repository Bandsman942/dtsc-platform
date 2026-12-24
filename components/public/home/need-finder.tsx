"use client";

import { useState } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import type { ClientNeed } from "@/lib/public-i18n/home";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

/** A client's sentence on one side, the DTSC service that answers it on the other. An accordion on a phone, two pages on a wide screen. */
export function NeedFinder({ items, receive, locale }: { items: ClientNeed[]; receive: string; locale: PublicLocale }) {
  const [active, setActive] = useState(items[0].id);
  return (
    <div className="relative lg:min-h-[41rem]">
      <ul className="grid gap-1.5 lg:min-h-[41rem] lg:w-[46%]">
        {items.map((item) => {
          const open = item.id === active;
          const panelId = `need-${item.id}`;
          return (
            <li key={item.id} className="flex min-w-0 flex-col">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setActive(item.id)}
                className={cn("dtsc-hand flex min-h-16 w-full flex-1 items-center rounded-label px-4 py-2 text-left text-base leading-8 transition-colors focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-dtsc-focus sm:px-7 sm:text-lg sm:leading-8 lg:rounded-r-none", open ? "bg-dtsc-surface" : "bg-dtsc-mist-strong hover:bg-dtsc-surface")}
              >
                {item.quote}
              </button>
              <div id={panelId} hidden={!open} className="bg-dtsc-surface px-4 pb-7 pt-2 sm:px-7 lg:absolute lg:inset-y-0 lg:left-[46%] lg:right-0 lg:overflow-y-auto lg:rounded-r-label lg:p-12 lg:shadow-floating xl:p-14">
                <div className="flex h-full flex-col items-start">
                  <h3 className="text-3xl font-semibold leading-tight tracking-tight text-dtsc-ink lg:text-5xl lg:leading-[1.06]">{item.name}</h3>
                  <p className="mt-3 max-w-[34rem] text-lg leading-7 text-dtsc-ink lg:mt-5 lg:text-xl lg:leading-8">{item.answer}</p>
                  <p className="mt-5 font-semibold text-dtsc-gold-text lg:mt-7">{receive}</p>
                  <ul className="mt-1 w-full">
                    {item.receive.map((line) => <li key={line} className="border-b border-dtsc-ledger py-3 leading-6">{line}</li>)}
                  </ul>
                  <PublicLink locale={locale} href={item.href} className={cn(publicAction.navy, "mt-7 lg:mt-auto")}>
                    {item.link}<span className="sr-only">{` : ${item.name}`}</span>
                  </PublicLink>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

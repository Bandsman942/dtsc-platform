import type { ReactNode } from "react";
import { PublicLink } from "@/components/public/public-link";
import { publicAction } from "@/components/public/public-section";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

/** The opening of a text to read: paper instead of cloth, a way back, a title and what the text answers. `lang` is the one of the text. */
export function ReadingHeader({ back, kicker, title, lead, lang, locale, children }: { back: string; kicker?: string; title: string; lead: string; lang?: string; locale: PublicLocale; children?: ReactNode }) {
  return (
    <header className="mx-auto w-full max-w-[60rem] px-4 pt-8 sm:px-6 sm:pt-12">
      <PublicLink locale={locale} href="/ressources" className={cn(publicAction.link, "text-base")}>{back}</PublicLink>
      {kicker ? <p className="mt-5 font-semibold text-dtsc-gold-text">{kicker}</p> : null}
      <h1 lang={lang} className={cn("dtsc-page-title text-balance break-words", kicker ? "mt-1.5" : "mt-5")}>{title}</h1>
      <p lang={lang} className="mt-6 max-w-[42rem] break-words text-xl leading-8 text-dtsc-muted sm:text-2xl sm:leading-9">{lead}</p>
      {children ? <div className="mt-7 flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 border-t border-dtsc-gold pt-4 text-base text-dtsc-muted">{children}</div> : null}
    </header>
  );
}

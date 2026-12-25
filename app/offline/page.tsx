import type { Metadata } from "next";
import { publicFontStyles } from "@/components/public/public-fonts";
import { publicAction, publicColumn } from "@/components/public/public-section";
import { LogoLabel } from "@/components/public/public-shell";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { publicSharedCopy } from "@/lib/public-i18n/shared";
import { getPreferredPublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = publicSharedCopy[await getPreferredPublicLocale()].offline.metadata;
  return { title, description, robots: { index: false, follow: false } };
}

/** Same content as public/offline.html, which the installed application shows without a connection. */
export default async function OfflinePage() {
  const [locale, identity] = await Promise.all([getPreferredPublicLocale(), getDtscIdentity()]);
  const copy = publicSharedCopy[locale].offline;
  const contact = "inline-flex min-h-11 items-center break-all underline decoration-dtsc-gold underline-offset-4 hover:text-dtsc-gold-action focus-visible:outline-2 focus-visible:outline-dtsc-focus";
  return (
    <main lang={locale} className="dtsc-cloth flex min-h-dvh items-center text-lg leading-7">
      <style dangerouslySetInnerHTML={{ __html: publicFontStyles }} />
      <div className={cn(publicColumn, "dtsc-public-header py-14")}>
        <span className="inline-block"><LogoLabel name={identity.name} priority /></span>
        <h1 className="dtsc-page-title mt-10 max-w-[12em]">{copy.title}</h1>
        <p className="mt-6 max-w-[38rem] text-xl leading-8 text-dtsc-cloth-muted">{copy.text}</p>
        {/* A full load: the page is back only when the network answers. */}
        <a href="" className={cn(publicAction.gold, "mt-8")}>{copy.retry}</a>
        <div className="mt-12 max-w-[38rem] border-t border-dtsc-gold pt-5">
          <p className="text-dtsc-cloth-muted">{copy.contact}</p>
          <p className="mt-1 flex flex-wrap gap-x-7">
            <a href={`tel:${identity.whatsapp.replace(/ /g, "")}`} className={contact}>{identity.whatsapp}</a>
            <a href={`mailto:${identity.email}`} className={contact}>{identity.email}</a>
          </p>
        </div>
      </div>
    </main>
  );
}

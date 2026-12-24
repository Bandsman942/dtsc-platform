import Image from "next/image";
import { publicColumn } from "@/components/public/public-section";
import type { TestimonialView } from "@/lib/public-content/site-content";
import type { siteSectionsCopy } from "@/lib/public-i18n/site-sections";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

/** What a client wrote, on ruled paper. One testimonial takes the whole page; two or three share it. */
export function Testimonials({ items, copy, locale }: { items: TestimonialView[]; copy: (typeof siteSectionsCopy)["fr"]; locale: PublicLocale }) {
  if (!items.length) return null;
  const single = items.length === 1;
  const [open, close] = locale === "en" ? ["“", "”"] : ["« ", " »"];
  return (
    <section aria-labelledby="site-testimonials" data-testimonials={items.length} className="bg-dtsc-surface">
      <div className="dtsc-ruled">
        <div className={cn(publicColumn, "py-16")}>
          <h2 id="site-testimonials" className="font-semibold text-dtsc-gold-text">{copy.testimonials}</h2>
          <div className={cn("grid gap-x-16 gap-y-16", items.length === 2 && "lg:grid-cols-2", items.length === 3 && "lg:grid-cols-3")}>
            {items.map((item) => {
              const [first, last] = item.lang ? ["« ", " »"] : [open, close];
              return (
                <figure key={item.id} lang={item.lang} className={cn("min-w-0", single && "flex max-w-[74rem] flex-wrap items-start gap-x-16")}>
                  {item.photo && single ? <Portrait src={item.photo} alt={`${copy.portrait} ${item.person}`} className="h-64 sm:h-80" sizes="256px" /> : null}
                  <div className={cn("min-w-0", single && "flex-[1_1_28rem]")}>
                    <blockquote className={cn("dtsc-hand text-pretty break-words", single ? "text-xl sm:text-2xl lg:text-3xl" : "text-xl")}>{first}{item.quote}{last}</blockquote>
                    <figcaption className="flex items-start gap-4 pt-1 leading-6">
                      {item.photo && !single ? <Portrait src={item.photo} alt={`${copy.portrait} ${item.person}`} className="h-24 [--dtsc-portrait-frame:4px]" sizes="80px" /> : null}
                      <span className="min-w-0 break-words"><strong className="block font-semibold">{item.person}</strong><span className="text-dtsc-muted">{item.role}, {item.company}</span></span>
                    </figcaption>
                  </div>
                </figure>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function Portrait({ src, alt, sizes, className }: { src: string; alt: string; sizes: string; className: string }) {
  return (
    <span className={cn("dtsc-portrait", className)}>
      <Image src={src} alt={alt} fill sizes={sizes} unoptimized className="object-cover" />
    </span>
  );
}

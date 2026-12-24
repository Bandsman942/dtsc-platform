import { PublicSection } from "@/components/public/public-section";
import type { ServiceFactsView } from "@/lib/public-content/site-content";
import type { servicesCopy } from "@/lib/public-i18n/services";
import { cn } from "@/lib/utils";

/** What DTSC entered in the Console for one service: usual time, starting price, a job really done. A missing fact leaves no trace. */
export function ServiceFacts({ id, facts, copy }: { id: string; facts: ServiceFactsView; copy: (typeof servicesCopy)["fr"]["page"]["facts"] }) {
  const short = [[copy.delay, facts.delay], [copy.price, facts.price]].filter((entry): entry is [string, string] => Boolean(entry[1]));
  return (
    <PublicSection ground="soft" titleId={`facts-${id}`}>
      <h2 id={`facts-${id}`} className="dtsc-h2">{copy.title}</h2>
      <div data-service-facts className={cn("mt-8 grid items-start gap-x-20 gap-y-10 lg:mt-10", short.length > 0 && facts.example.length > 0 && "lg:grid-cols-[1fr_1.5fr]")}>
        {short.length ? (
          <dl className="border-b border-dtsc-ink">
            {short.map(([label, value]) => (
              <div key={label} className="border-t border-dtsc-ink py-5">
                <dt className="font-semibold text-dtsc-gold-text">{label}</dt>
                <dd lang={facts.lang} className="mt-1 break-words text-2xl font-semibold leading-8">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {facts.example.length ? (
          <div className="border-t-2 border-dtsc-bordeaux bg-dtsc-surface px-5 py-6 sm:px-8 sm:py-8">
            <h3 className="font-semibold text-dtsc-gold-text">{copy.example}</h3>
            <div lang={facts.lang} className="mt-2 max-w-[42rem] space-y-3 break-words text-xl leading-8">{facts.example.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          </div>
        ) : null}
      </div>
    </PublicSection>
  );
}

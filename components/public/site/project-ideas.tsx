import { PublicLink } from "@/components/public/public-link";
import type { IdeaView } from "@/lib/public-content/site-content";
import type { projectsCopy } from "@/lib/public-i18n/projects";
import type { PublicLocale } from "@/lib/public-locale";
import { servicePath } from "@/lib/public-urls";

/** Projects a visitor can ask for. Each line leads to the service that carries it out. */
export function ProjectIdeas({ items, copy, locale, titleId }: { items: IdeaView[]; copy: (typeof projectsCopy)["fr"]["ideas"]; locale: PublicLocale; titleId: string }) {
  const [project, purpose, audience] = copy.columns;
  return (
    <table aria-labelledby={titleId} data-project-ideas className="mt-8 w-full border-collapse border-t-2 border-dtsc-bordeaux text-left lg:mt-10">
      <thead className="max-md:sr-only">
        <tr className="border-b border-dtsc-ledger text-base text-dtsc-muted">
          <th scope="col" className="w-[38%] py-3.5 pr-5 font-semibold">{project}</th>
          <th scope="col" className="px-5 py-3.5 font-semibold">{purpose}</th>
          <th scope="col" className="w-[26%] py-3.5 pl-5 font-semibold">{audience}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id} lang={item.lang} className="border-b border-dtsc-ledger align-baseline max-md:grid max-md:gap-y-1 max-md:py-4">
            <th scope="row" className="break-words text-xl font-semibold leading-7 md:py-4 md:pr-5">
              <PublicLink locale={locale} href={servicePath(item.service)} className="inline-block min-h-7 py-1 underline decoration-dtsc-gold decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus">{item.title}</PublicLink>
            </th>
            <td className="break-words md:px-5 md:py-4">{item.purpose}</td>
            <td className="break-words text-dtsc-muted max-md:text-base md:py-4 md:pl-5">{item.audience}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

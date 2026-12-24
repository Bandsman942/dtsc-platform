import type { ReactNode } from "react";
import { PublicSection } from "@/components/public/public-section";
import type { QuestionView } from "@/lib/public-content/site-content";

/** Questions of one page. Native disclosures: they open without JavaScript and the browser search finds their answers. */
export function PublicQuestions({ title, items, children }: { title: string; items: QuestionView[]; children?: ReactNode }) {
  if (!items.length) return null;
  return (
    <PublicSection ground="mist" id="questions" titleId="site-questions" className="grid gap-x-20 gap-y-9 lg:grid-cols-[1fr_1.5fr]">
      <div>
        <h2 id="site-questions" className="dtsc-h2 max-w-[10em]">{title}</h2>
        {children}
      </div>
      <div className="border-b border-dtsc-ink">
        {items.map((item) => (
          <details key={item.id} lang={item.lang} className="group border-t border-dtsc-ink">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 text-xl font-semibold leading-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 break-words">{item.question}</span>
              <span aria-hidden="true" className="shrink-0 text-3xl font-normal leading-7 transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none">+</span>
            </summary>
            <div className="max-w-[42rem] space-y-3 break-words pb-6 text-lg leading-7 text-dtsc-muted">
              {item.answer.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </div>
          </details>
        ))}
      </div>
    </PublicSection>
  );
}

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { DepartmentMetric } from "@/lib/console/console-department-summary";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { translateInternalAdminStatus, translateInternalAdminSystemCopy } from "@/lib/i18n";

type Group = { title?: string; description?: string; metrics: DepartmentMetric[] };
type Chart = { title: string; items: Array<{ label: string; value: number }> };

const CODED_CHARTS = new Set(["Dossiers juridiques par statut", "Risques juridiques par niveau", "Contrats par type", "Demandes juridiques par priorité"]);

/** Every figure of a line of work on one page. A figure that a list explains opens that list. */
export function DepartmentFigures({ locale, groups, charts = [], children }: { locale: "fr" | "en"; groups: Group[]; charts?: Chart[]; children?: ReactNode }) {
  const copy = (value: string) => translateInternalAdminSystemCopy(locale, value);
  return (
    <div data-department-summary className="min-w-0 space-y-8">
      {children}
      {groups.map((group, index) => (
        <section key={group.title ?? index} className="min-w-0">
          {group.title ? <h3 className="text-heading text-dtsc-ink">{copy(group.title)}</h3> : null}
          {group.description ? <p className="mt-1 max-w-3xl text-sm text-dtsc-muted">{copy(group.description)}</p> : null}
          <dl className="mt-3 grid min-w-0 border-t border-dtsc-border sm:grid-cols-2 sm:gap-x-8 xl:grid-cols-3">
            {group.metrics.map((metric) => (
              <div key={metric.label} className="flex min-w-0 items-start justify-between gap-4 border-b border-dtsc-border py-3">
                <dt className="min-w-0 text-sm text-dtsc-ink">
                  {metric.link
                    ? <Link href={getConsoleSectionHref(metric.link.section, metric.link.params)} className="-my-3 inline-flex min-h-11 items-center gap-1 font-medium text-dtsc-blue underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{copy(metric.label)}<ArrowUpRight className="size-4 shrink-0" aria-hidden="true" /></Link>
                    : <span className="font-medium">{copy(metric.label)}</span>}
                  <span className="mt-0.5 block text-dtsc-muted max-sm:hidden">{copy(metric.detail)}</span>
                </dt>
                <dd className="max-w-[55%] break-words text-right text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{metric.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {charts.some((chart) => chart.items.length) ? (
        <div className="grid min-w-0 gap-8 lg:grid-cols-2">
          {charts.filter((chart) => chart.items.length).map((chart) => {
            const highest = Math.max(1, ...chart.items.map((item) => item.value));
            return (
              <section key={chart.title} className="min-w-0">
                <h3 className="text-heading text-dtsc-ink">{copy(chart.title)}</h3>
                <dl className="mt-3 min-w-0 space-y-3">
                  {chart.items.slice(0, 8).map((item) => (
                    <div key={item.label} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-sm">
                      <dt className="min-w-0 break-words text-dtsc-ink">{CODED_CHARTS.has(chart.title) && item.label !== "Non renseigné" ? translateInternalAdminStatus(locale, item.label) : copy(item.label)}</dt>
                      <dd className="font-semibold tabular-nums text-dtsc-ink">{item.value}</dd>
                      <dd aria-hidden="true" className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-dtsc-soft"><div className="h-full rounded-full bg-dtsc-blue" style={{ width: `${(item.value / highest) * 100}%` }} /></dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** The dates of the summary, kept in the address. */
export function DepartmentPeriod({ t, from, until }: { t: (key: string) => string; from?: string; until?: string }) {
  return (
    <form action="/admin/ceo" className="grid min-w-0 grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
      <input type="hidden" name="focus" value="summary" />
      <FormField label={t("console.team.from")} className="min-w-0 sm:w-44"><Input type="date" name="ceoStart" defaultValue={from ?? ""} max={until} /></FormField>
      <FormField label={t("console.team.to")} className="min-w-0 sm:w-44"><Input type="date" name="ceoEnd" defaultValue={until ?? ""} min={from} /></FormField>
      <div className="col-span-2 flex gap-2">
        <Button type="submit" variant="outline">{t("console.team.apply")}</Button>
        {from || until ? <Button asChild variant="ghost"><Link href={getConsoleSectionHref("ceo", { focus: "summary" })} className="min-h-11">{t("console.team.clear")}</Link></Button> : null}
      </div>
    </form>
  );
}

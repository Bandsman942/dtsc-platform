import { consoleCopy } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";

export type VisitPoint = {
  date: string;
  label: string;
  count: number;
};

export function SiteVisitsChart({
  points,
  selectedPeriod,
  selectedDate,
  totalVisits,
  locale,
}: {
  points: VisitPoint[];
  selectedPeriod: number;
  selectedDate?: string;
  totalVisits?: number;
  locale: "fr" | "en";
}) {
  const tr = consoleCopy(locale);
  const maxCount = Math.max(1, ...points.map((point) => point.count));
  const total = totalVisits ?? points.reduce((sum, point) => sum + point.count, 0);
  const periodLabel = selectedDate ? tr("le {0}", [selectedDate]) : tr("sur {0} jours", [selectedPeriod]);

  return (
    <section className="min-w-0 space-y-3">
      <FilterRail label={tr("Période")}>
        {[7, 30, 90, 200].map((days) => <FilterChip key={days} href={`/admin/visits?period=${days}`} active={!selectedDate && days === selectedPeriod}>{tr("{0} jours", [days])}</FilterChip>)}
      </FilterRail>
      <p className="text-body font-semibold text-dtsc-ink">{total} {tr("visite(s)")} {periodLabel}</p>
      <div className="overflow-hidden rounded-group border border-dtsc-border bg-dtsc-surface p-4">
        <div role="group" tabIndex={0} aria-label={tr("Visites par jour")} className="h-56 w-full overflow-x-auto overflow-y-hidden rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <div className="flex h-full min-w-full items-end gap-2">
            {points.map((point) => (
              <div key={point.date} className="flex h-full min-w-10 flex-1 flex-col justify-end gap-2">
                <div className="text-center text-caption font-semibold text-dtsc-ink">{point.count}</div>
                <div className="flex h-36 items-end rounded-xl bg-dtsc-soft p-1">
                  <div
                    className="w-full rounded-lg bg-dtsc-accent"
                    style={{ height: `${point.count ? Math.max(3, Math.round((point.count / maxCount) * 132)) : 0}px` }}
                    title={tr("{0} visite(s) le {1}", [point.count, point.label])}
                  />
                </div>
                <div className="truncate text-center text-caption text-dtsc-muted">{point.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <form className="flex flex-wrap items-end gap-2" action="/admin/visits">
        <label className="grid gap-1 text-meta font-medium text-dtsc-ink">
          {tr("Date précise")}
          <Input name="date" type="date" defaultValue={selectedDate || ""} />
        </label>
        <Button type="submit" variant="outline">{tr("Filtrer")}</Button>
      </form>
    </section>
  );
}

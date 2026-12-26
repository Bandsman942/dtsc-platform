import { SiteVisitsChart } from "@/components/admin/site-visits-chart";
import { getVisits } from "@/lib/console/console-overview";
import type { ConsoleSectionContext } from "./context";
import { parsePeriod } from "./section-utils";

export default async function VisitsSection({ locale, params }: ConsoleSectionContext) {
  const period = parsePeriod(params.period, params.date);
  const visits = await getVisits(period);
  return <SiteVisitsChart locale={locale} points={visits.visitPoints} selectedPeriod={period.days} selectedDate={period.selectedDate} totalVisits={visits.visitTotal} />;
}

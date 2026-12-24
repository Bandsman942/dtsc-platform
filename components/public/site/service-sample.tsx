import { signalTones } from "@/components/public/public-section";
import type { PublicService } from "@/lib/public-i18n/services";
import { cn } from "@/lib/utils";

/** One page of what the client receives, always announced as an example. On a phone each line keeps its three values, one under the other. */
export function ServiceSample({ sample, example }: { sample: PublicService["sample"]; example: string }) {
  const [first, second, third] = sample.columns;
  return (
    <figure data-service-sample className="min-w-0 rounded-label border-t-2 border-dtsc-bordeaux bg-dtsc-surface shadow-floating">
      <figcaption className="px-5 pb-4 pt-6 sm:px-8">
        <span className="dtsc-hand block text-xl leading-9 sm:text-2xl">{sample.title}</span>
        <span className="mt-3 block text-sm leading-6 text-dtsc-muted">{example}</span>
      </figcaption>
      <table className="w-full border-collapse text-left">
        <thead className="max-sm:sr-only">
          <tr className="border-b border-dtsc-ledger text-sm text-dtsc-muted">
            <th scope="col" className="py-3 pl-8 pr-4 font-semibold">{first}</th>
            <th scope="col" className="px-4 py-3 font-semibold">{second}</th>
            <th scope="col" className="py-3 pl-4 pr-8 font-semibold">{third}</th>
          </tr>
        </thead>
        <tbody>
          {sample.rows.map(({ cells: [name, value, note], tone }) => (
            <tr key={name} className="border-b border-dtsc-ledger last:border-b-0 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:gap-x-4 max-sm:px-5 max-sm:py-3.5">
              <th scope="row" className="font-semibold leading-6 sm:py-4 sm:pl-8 sm:pr-4">{name}</th>
              <td className="leading-6 sm:px-4 sm:py-4">{value}</td>
              <td className="leading-6 max-sm:col-span-2 max-sm:pt-1.5 sm:py-3 sm:pl-4 sm:pr-8">
                <span className={cn(tone ? cn("inline-block rounded-label px-3 py-1 text-base font-semibold xl:whitespace-nowrap", signalTones[tone]) : "text-dtsc-muted")}>{note}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

import Link from "next/link";
import { Bell, Bot, MessageSquare, Ticket } from "lucide-react";
import { fillExperienceTemplate, getExperienceCopy } from "@/lib/experience-i18n";

type ProfileActivityItem = {
  id: string;
  type: "notification" | "conversation" | "ticket" | "group_message";
  title: string;
  detail: string;
  href?: string;
  createdAt: string;
};

const icons = {
  notification: Bell,
  conversation: Bot,
  ticket: Ticket,
  group_message: MessageSquare,
} as const;

export function ProfileActivityHistory({
  items,
  retentionDays,
  erased,
  locale = "fr",
  timezone = "UTC",
}: {
  items: ProfileActivityItem[];
  retentionDays: number;
  erased: boolean;
  locale?: string;
  timezone?: string;
}) {
  const en = locale === "en";
  const copy = getExperienceCopy(locale).notificationCenter;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4 text-sm leading-6 text-dtsc-muted">
        {fillExperienceTemplate(erased ? copy.retentionNote : copy.retentionHidden, { days: String(retentionDays) })} {en ? "Other items follow their own rules." : "Les autres éléments suivent leurs propres règles."}
      </div>
      <div className="divide-y divide-dtsc-border">
        {items.map((item) => {
          const Icon = icons[item.type];
          return (
            <article key={`${item.type}-${item.id}`} className="flex gap-3 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-dtsc-soft text-dtsc-blue">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                {item.href ? <Link href={item.href} className="block min-h-11 py-2 text-sm font-semibold text-dtsc-blue hover:underline focus-visible:ring-2 focus-visible:ring-dtsc-focus [overflow-wrap:anywhere]">{item.title}</Link> : <p className="text-sm font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{item.title}</p>}
                <p className="line-clamp-2 text-xs leading-5 text-dtsc-muted">{item.detail}</p>
                <p className="mt-1 text-[0.68rem] font-bold text-cyan-700 dark:text-cyan-300">{new Date(item.createdAt).toLocaleString(en ? "en" : "fr", { timeZone: timezone })}</p>
              </div>
            </article>
          );
        })}
        {!items.length && (
          <p className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 text-sm text-dtsc-muted">
            {en ? "No recent events." : "Aucun événement récent à afficher."}
          </p>
        )}
      </div>
    </div>
  );
}

export type { ProfileActivityItem };

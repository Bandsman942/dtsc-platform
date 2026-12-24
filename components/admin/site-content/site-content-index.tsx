import { StatusBadge } from "@/components/workspace/status-badge";
import { LinkRow } from "@/components/workspace/link-row";

/** The four editable sections, with what the site shows of each today. */
export function SiteContentIndex({ sections }: { sections: Array<{ id: string; href: string; title: string; meta: string; badge: string; shown: boolean }> }) {
  return (
    <div data-site-content-index className="dtsc-card min-w-0 divide-y divide-dtsc-border overflow-hidden">
      {sections.map(({ id, href, title, meta, badge, shown }) => (
        <LinkRow key={id} href={href} title={title} meta={meta} badges={<StatusBadge tone={shown ? "success" : "neutral"}>{badge}</StatusBadge>} />
      ))}
    </div>
  );
}

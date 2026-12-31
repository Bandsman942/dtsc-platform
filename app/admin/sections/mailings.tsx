import { BroadcastHistory } from "@/components/admin/mailings/broadcast-history";
import { MailingComposer } from "@/components/admin/mailings/mailing-composer";
import { NewsletterSubscribersManager } from "@/components/admin/mailings/newsletter-subscribers-manager";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { broadcastDispatchActive } from "@/lib/mail/broadcast-constants";
import { listRecentBroadcasts } from "@/lib/mail/broadcast-summary";
import { newsletterReaders } from "@/lib/mail/newsletter-guard";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";

const HISTORY = 10;

/** « Envois »: what DTSC writes to many people at once. The page is open to administrators only. */
export default async function MailingsSection({ section, user, t, view, canManage }: ConsoleSectionContext) {
  const label = (name: string) => t(`console.detailSections.${name}`);
  return (
    <div className="min-w-0 space-y-4">
      <ConsoleViews section={section} active={view} label={label("jumpNav")} items={[
        { id: "mailings-broadcast", label: label("mailingsBroadcast") },
        { id: "mailings-newsletter", label: label("mailingsNewsletter") },
        { id: "mailings-subscribers", label: label("mailingsSubscribers") },
      ]} />
      {view === "mailings-subscribers"
        ? <ConsoleSubsection id="mailings-subscribers" quiet title={label("mailingsSubscribers")}><NewsletterSubscribersManager canManage={canManage} /></ConsoleSubsection>
        : view === "mailings-newsletter"
          ? <ConsoleSubsection id="mailings-newsletter" quiet title={label("mailingsNewsletter")}><Writing kind="NEWSLETTER" userName={user.name} canManage={canManage} /></ConsoleSubsection>
          : <ConsoleSubsection id="mailings-broadcast" quiet title={label("mailingsBroadcast")}><Writing kind="BROADCAST" userName={user.name} canManage={canManage} /></ConsoleSubsection>}
    </div>
  );
}

async function Writing({ kind, userName, canManage }: { kind: "BROADCAST" | "NEWSLETTER"; userName: string; canManage: boolean }) {
  const [recipients, notified, broadcasts] = await Promise.all([
    kind === "NEWSLETTER" ? prisma.newsletterSubscriber.count({ where: newsletterReaders }) : prisma.user.count({ where: { status: "ACTIVE" } }),
    kind === "NEWSLETTER" ? 0 : prisma.user.count({ where: { status: "ACTIVE", notifyBroadcastEnabled: true } }),
    listRecentBroadcasts(HISTORY),
  ]);
  return (
    <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <MailingComposer kind={kind} recipients={recipients} notified={notified} userName={userName} canEdit={canManage} dispatchActive={broadcastDispatchActive()} />
      <BroadcastHistory broadcasts={broadcasts} canEdit={canManage} />
    </div>
  );
}

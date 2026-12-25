"use client";

import { CheckCheck } from "lucide-react";
import { useSiteMessageAction } from "@/components/admin/site-messages/use-site-message-action";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { ActionMenu } from "@/components/ui/action-menu";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";

/** Messages already answered by phone or email before this screen existed. `before`: what arrived since stays to handle. */
export function SiteMessagesGroupAction({ count, before, search }: { count: number; before: string; search?: string }) {
  const { tr } = useConsoleCopy();
  const { pending, run } = useSiteMessageAction();
  async function handleAll() {
    const { confirmed } = await confirmSensitiveAction({
      title: tr("Marquer {0} messages traités ?", [count]),
      description: search ? tr("Tous les messages à traiter trouvés par la recherche, sur toutes les pages. Chacun peut être remis à traiter depuis sa fiche.") : tr("Tous les messages à traiter, sur toutes les pages. Chacun peut être remis à traiter depuis sa fiche."),
      confirmLabel: tr("Marquer traités"), cancelLabel: tr("Annuler"), tone: "warning",
    });
    if (!confirmed) return;
    const answer = await run({ action: "HANDLE_ALL", before, search });
    if (answer === undefined) return;
    if (answer?.ok) toastSuccess(tr("{0} messages marqués traités.", [answer.count]));
    else toastError(answer ? tr("Le changement n’est pas enregistré. Réessayez.") : tr("Connexion interrompue. Réessayez."));
  }
  return <ActionMenu label={tr("Autres actions")} orientation="horizontal" className="shrink-0" disabled={pending} items={[{ key: "handle-all", label: tr("Marquer les {0} messages traités", [count]), icon: CheckCheck, onSelect: () => void handleAll() }]} />;
}

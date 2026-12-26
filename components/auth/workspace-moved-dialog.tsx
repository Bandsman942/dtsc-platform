"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { SessionWorkspace } from "@/lib/client/session-sync";
import { switchWorkspace, workspaceSwitchSettled } from "@/lib/client/workspace-switch";
import { getExperienceCopy } from "@/lib/experience-i18n";

/**
 * This tab shows one workspace while the session works in another (#1401): the person chooses before going on.
 * Going back keeps the page as it is, with what was being written.
 */
export function WorkspaceMovedDialog({ moved, shownWorkspaceId, onReturned }: {
  moved: { from: SessionWorkspace; to: SessionWorkspace } | null;
  /** Differs from `moved.from` when a refresh already brought the other workspace into this tab. */
  shownWorkspaceId: string | null;
  onReturned: (origin: SessionWorkspace) => void;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const en = locale === "en";
  const copy = getExperienceCopy(locale).mobile;
  const [pending, setPending] = useState<"stay" | "return" | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!moved) return null;
  const nameOf = (workspace: SessionWorkspace) => workspace.id ? workspace.name || (en ? "the other company" : "l’autre entreprise") : copy.personalWorkspace;
  const from = nameOf(moved.from);
  const to = nameOf(moved.to);

  async function goBack(origin: SessionWorkspace) {
    setPending("return");
    setError(null);
    const result = await switchWorkspace(origin.id);
    workspaceSwitchSettled();
    setPending(null);
    if (!result.ok) {
      setError(result.offline ? copy.workspaceConnectionFailed : result.message || copy.workspaceOpenFailed);
      return;
    }
    onReturned(origin);
    if (origin.id !== shownWorkspaceId) router.refresh();
  }

  return (
    <Dialog
      open
      dismissible={false}
      onClose={() => undefined}
      className="sm:max-w-lg"
      title={en ? "You changed workspace" : "Vous avez changé d’espace"}
      description={en ? `This tab still shows ${from}. You now work in ${to}.` : `Cet onglet montre encore ${from}. Vous travaillez maintenant dans ${to}.`}
      footer={
        <div data-workspace-moved className="flex w-full min-w-0 flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" disabled={pending !== null} className="h-auto min-h-11 min-w-0 whitespace-normal break-words" onClick={() => { setPending("stay"); window.location.reload(); }}>
            {pending === "stay" ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {en ? `Go on in ${to}` : `Continuer dans ${to}`}
          </Button>
          <Button type="button" variant="outline" disabled={pending !== null} className="h-auto min-h-11 min-w-0 whitespace-normal break-words" onClick={() => void goBack(moved.from)}>
            {pending === "return" ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {en ? `Go back to ${from}` : `Revenir à ${from}`}
          </Button>
        </div>
      }
    >
      <p className="text-body text-dtsc-ink">
        {en
          ? `Choose before you go on: what you save here would go to ${to}. “Go back to ${from}” keeps what you were writing.`
          : `Choisissez avant de continuer\u00a0: ce que vous enregistrez ici irait dans ${to}. «\u00a0Revenir à ${from}\u00a0» garde ce que vous écriviez.`}
      </p>
      {error ? <p role="alert" className="mt-3 text-body font-medium text-dtsc-danger">{error}</p> : null}
    </Dialog>
  );
}

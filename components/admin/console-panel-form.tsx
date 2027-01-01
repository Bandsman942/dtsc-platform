"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useSurfaceHistory } from "@/components/admin/use-surface-history";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { confirmSensitiveAction } from "@/lib/client-confirmation";

/** A short form of the Console in a side panel. It closes only once saved, and asks before losing what was typed. */
export function ConsolePanelForm({ title, submitLabel, onSubmit, onClose, children }: {
  title: string;
  submitLabel: string;
  /** True once saved. False keeps the form open, with what was typed. */
  onSubmit: (data: FormData) => Promise<boolean>;
  onClose: () => void;
  children: ReactNode;
}) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const running = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);

  // The browser's Back closes the form first, and asks before losing what was typed.
  const surface = useRef<HTMLElement | null>(null);
  useEffect(() => { surface.current = form.current?.closest<HTMLElement>('[role="dialog"]') ?? null; }, []);
  useSurfaceHistory(true, surface, () => { void close(); return dirty || pending ? "stay" : undefined; });

  async function close() {
    if (running.current) return;
    if (dirty) {
      const { confirmed } = await confirmSensitiveAction({ title: tr("Quitter le formulaire ?"), description: tr("Ce que vous avez saisi sera perdu."), confirmLabel: tr("Quitter sans enregistrer"), cancelLabel: tr("Continuer la saisie"), tone: "warning" });
      if (!confirmed) return;
    }
    onClose();
  }
  async function save() {
    if (running.current || !form.current?.reportValidity()) return;
    running.current = true;
    setPending(true);
    const saved = await onSubmit(new FormData(form.current)).catch(() => false);
    running.current = false;
    setPending(false);
    if (!saved) return;
    // The form gives its history entry back before the page reads its data again.
    const settled = new Promise<void>((resolve) => { window.addEventListener("popstate", () => resolve(), { once: true }); window.setTimeout(resolve, 400); });
    onClose();
    await settled;
    router.refresh();
  }

  return (
    <Dialog
      open title={title} presentation="panel" className="max-w-2xl" onClose={() => void close()}
      footer={<>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void close()}>{tr("Annuler")}</Button>
        <Button type="button" disabled={pending} onClick={() => void save()}><Save aria-hidden="true" />{pending ? tr("Enregistrement…") : submitLabel}</Button>
      </>}
    >
      <form ref={form} onSubmit={(event) => { event.preventDefault(); void save(); }} onChange={() => setDirty(true)} className="grid min-w-0 gap-5 p-4 sm:p-5">
        {children}
        {/* Enter in a field saves, as the button of the footer does. */}
        <button type="submit" className="sr-only min-h-11" tabIndex={-1} aria-hidden="true">{submitLabel}</button>
      </form>
    </Dialog>
  );
}

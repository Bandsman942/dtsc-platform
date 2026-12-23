"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { toastError, toastSuccess } from "@/lib/client-toast";

export function UserLimitsForm({
  userId,
  dailyMessageLimit,
  dailyTokenLimit,
  stacked = false,
}: {
  userId: string;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
  /** Full-width fields with visible labels, for the mobile detail. */
  stacked?: boolean;
}) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const response = await fetch(`/api/admin/users/${userId}/limits`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        toastError(body?.error || tr("Les limites n’ont pas été enregistrées."));
        return;
      }
      toastSuccess(tr("Limites enregistrées."));
      router.refresh();
    } catch {
      toastError(tr("Connexion indisponible. Les limites n’ont pas été enregistrées."));
    } finally {
      setSaving(false);
    }
  }

  const label = stacked ? "" : "sr-only";
  const input = "min-h-11 rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-dtsc-ink";
  return (
    <form onSubmit={submit} className={stacked ? "grid gap-3" : "flex min-w-[220px] items-center gap-2"}>
      <label className={stacked ? "grid gap-1 text-xs font-bold text-dtsc-muted" : ""}>
        <span className={label}>{tr("Messages par jour")}</span>
        <input name="dailyMessageLimit" type="number" inputMode="numeric" min={1} max={1000} required defaultValue={dailyMessageLimit} className={`${input} ${stacked ? "w-full text-base" : "w-16 text-xs"}`} />
      </label>
      <label className={stacked ? "grid gap-1 text-xs font-bold text-dtsc-muted" : ""}>
        <span className={label}>{tr("Tokens par jour")}</span>
        <input name="dailyTokenLimit" type="number" inputMode="numeric" min={1000} max={2_000_000} required defaultValue={dailyTokenLimit} className={`${input} ${stacked ? "w-full text-base" : "w-24 text-xs"}`} />
      </label>
      <button className="min-h-11 rounded-lg bg-dtsc-soft px-3 text-xs font-bold text-dtsc-blue disabled:opacity-60" disabled={saving}>
        {saving ? tr("Enregistrement…") : tr("Enregistrer")}
      </button>
    </form>
  );
}

"use client";

import { useState, useSyncExternalStore } from "react";
import { Building2 } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { cn } from "@/lib/utils";

type ContextOption = {
  id: string;
  label: string;
  role?: string | null;
};

type ContextSwitcherVariant = "default" | "menu";

function subscribeToHydration() {
  return () => undefined;
}

export function OrganizationContextSwitcher({
  currentOrganizationId,
  organizations,
  variant = "default",
}: {
  currentOrganizationId?: string | null;
  organizations: ContextOption[];
  variant?: ContextSwitcherVariant;
}) {
  const locale = useAppLocale();
  const copy = getExperienceCopy(locale).mobile;
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = currentOrganizationId || "";
  const menu = variant === "menu";

  async function changeContext(nextOrganizationId: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/account/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: nextOrganizationId || null }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        setError(body?.message || copy.workspaceOpenFailed);
        return;
      }

      // A hard reload rebuilds every Server Component from the newly signed
      // organization context while preserving the current URL.
      window.location.reload();
    } catch {
      setError(copy.workspaceConnectionFailed);
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className={menu ? "w-full min-w-0" : "w-56 min-w-0"}
      data-workspace-context-switcher={menu ? "menu" : "header"}
    >
      <label className={cn("flex w-full min-w-0 items-center gap-2 rounded-control border border-input bg-dtsc-surface px-3 focus-within:ring-2 focus-within:ring-dtsc-focus", menu ? "min-h-12" : "min-h-11")}>
        <Building2 className="h-4 w-4 shrink-0 text-dtsc-muted" aria-hidden="true" />
        <span className="sr-only">{copy.switchWorkspace}</span>
        <select
          value={value}
          disabled={!hydrated || pending}
          onChange={(event) => void changeContext(event.target.value)}
          className="min-w-0 flex-1 truncate bg-transparent text-body font-semibold text-dtsc-ink outline-none disabled:opacity-70"
          aria-label={copy.switchWorkspace}
          aria-describedby={error ? "organization-context-error" : undefined}
        >
          <option value="">{copy.personalWorkspace}</option>
          {organizations.map((organization) => (
            <option key={organization.id} value={organization.id}>
              {organization.label}
            </option>
          ))}
        </select>
      </label>
      {error ? <p id="organization-context-error" role="alert" className="mt-1 max-w-[24rem] break-words px-2 text-caption font-medium text-dtsc-danger">{error}</p> : null}
    </div>
  );
}

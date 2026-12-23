"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Star, ArrowUpRight } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { subscribeEnterpriseCrmUpdates } from "@/lib/enterprise/crm-sales/client-sync";

export function CompanySync({ ids }: { ids: string[] }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (!document.hidden && !document.querySelector('[role="dialog"]')) router.refresh(); };
    const off = ids.map(id => subscribeEnterpriseCrmUpdates(id, refresh));
    document.addEventListener("visibilitychange", refresh);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    window.addEventListener("pageshow", restored);
    return () => {
      off.forEach(unsubscribe => unsubscribe());
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restored);
    };
  }, [ids, router]);
  return null;
}

export function Favorite({ id, cookie, initial, name }: { id: string; cookie: string; initial: boolean; name: string }) {
  const en = useAppLocale() === "en";
  const router = useRouter();
  const [active, setActive] = useState(initial);
  useEffect(() => setActive(initial), [initial]);
  function toggle() {
    const stored = document.cookie.split("; ").find(part => part.startsWith(cookie + "="))?.slice(cookie.length + 1);
    const ids = new Set(stored?.split(".").filter(Boolean) ?? []);
    if (ids.has(id)) ids.delete(id); else ids.add(id);
    const value = [...ids].join(".");
    if (value.length > 3500 || ids.size > 100) return toastError(en ? "Remove a favorite first." : "Retirez d’abord un favori.");
    document.cookie = `${cookie}=${value}; Path=/company; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    if (!document.cookie.split("; ").includes(cookie + "=" + value)) return toastError(en ? "Check browser storage." : "Vérifiez le stockage du navigateur.");
    setActive(ids.has(id));
    toastSuccess(ids.has(id) ? (en ? "Saved on this device." : "Favori enregistré sur cet appareil.") : (en ? "Favorite removed." : "Favori retiré."));
    router.refresh();
  }
  return <button type="button" aria-label={`${en ? "Favorite" : "Favori"} · ${name}`} aria-pressed={active} onClick={toggle}
    className="inline-grid size-11 shrink-0 place-items-center rounded-full hover:bg-dtsc-soft focus-visible:ring-2 focus-visible:ring-dtsc-focus">
    <Star className={active ? "size-5 fill-amber-400 text-amber-700 dark:text-amber-300" : "size-5 text-dtsc-muted"} />
  </button>;
}

export function OpenSpace({ id, current }: { id: string; current: boolean }) {
  const en = useAppLocale() === "en";
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function enter() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (!current) {
        const response = await fetch("/api/account/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId: id }) });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          if (result.reasonCode === "MFA_REQUIRED") {
            toastError(en ? "Sign in with two-factor authentication." : "Reconnectez-vous avec la double authentification.");
            return;
          }
          throw Error();
        }
      }
      window.location.assign("/dashboard");
    } catch {
      toastError(en ? "Cannot open this workspace. Check access and connection." : "Ouverture impossible. Vérifiez votre accès et votre connexion.");
    } finally { lock.current = false; setBusy(false); }
  }
  return <button type="button" data-open-company disabled={busy} onClick={enter} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-dtsc-soft px-3 text-sm font-semibold text-dtsc-blue disabled:opacity-60">
    {busy ? (en ? "Opening…" : "Ouverture…") : (en ? "Open workspace" : "Ouvrir l’espace")} <ArrowUpRight className="size-4" />
  </button>;
}

"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { getSignInUrl } from "@/lib/domains";
import { translate } from "@/lib/i18n";
import { getCurrentPushSubscription } from "@/lib/push/client";
import { broadcastBrowserSessionLogout } from "@/lib/session-client";

/** The only sign-out of the connected shell. With a class name, a labelled row for a menu. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const label = translate(useAppLocale(), "common.signOut");

  async function signOut() {
    const subscription = await getCurrentPushSubscription().catch(() => null);
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "manual", pushEndpoint: subscription?.endpoint || "" }),
    });
    if (response.ok && subscription) {
      await subscription.unsubscribe().catch(() => false);
    }
    broadcastBrowserSessionLogout();
    const body = (await response.json().catch(() => null)) as { redirectTo?: string } | null;
    const target = body?.redirectTo || getSignInUrl();
    if (/^https?:\/\//i.test(target)) {
      window.location.href = target;
      return;
    }
    router.push(target);
    router.refresh();
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size={className ? "default" : "icon"}
      onClick={signOut}
      className={className || "text-dtsc-muted"}
      aria-label={label}
      title={label}
    >
      <LogOut className={className ? "size-5" : "size-4"} aria-hidden="true" />
      {className ? label : null}
    </Button>
  );
}

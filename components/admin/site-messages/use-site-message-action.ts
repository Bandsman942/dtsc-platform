"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { z } from "zod";
import type { contactMessageActionSchema } from "@/lib/contact-messages/contact-message";

/** Sends one change, then reads the page again. The answer is null when the network is down. */
export function useSiteMessageAction() {
  const router = useRouter();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  async function run(input: z.input<typeof contactMessageActionSchema>) {
    if (running.current) return undefined;
    running.current = true;
    setPending(true);
    const response = await fetch("/api/admin/newsletter-subscribers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }).catch(() => null);
    const body = await response?.json().catch(() => null) as { ok?: boolean; count?: number } | null;
    running.current = false;
    setPending(false);
    if (response?.ok || response?.status === 409) router.refresh();
    return response ? { status: response.status, ok: Boolean(response.ok && body?.ok), count: body?.count ?? 0 } : null;
  }
  return { pending, run };
}

"use client";

import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { PromotionalBannerCard } from "@/components/promotions/promotional-banner-card";
import type { PromotionalBannerForClient, PromotionalBannerSurface } from "@/lib/promotional-banner-shared";

function surfaceFromPath(pathname: string | null): PromotionalBannerSurface | null {
  if (!pathname) return null;
  if (pathname === "/chat" || pathname.startsWith("/chat/")) return "CHATBOT";
  if (pathname === "/collaborators" || pathname.startsWith("/collaborators/")) return "COLLABORATORS";
  if (pathname === "/announcements" || pathname.startsWith("/announcements/")) return "ANNOUNCEMENTS";
  if (pathname === "/enterprise-modules/AI_ASSISTANT" || pathname.startsWith("/enterprise-modules/AI_ASSISTANT/")) return "ENTERPRISE_AI";
  return null;
}

export function PromotionalBannerHost({ banners }: { banners: PromotionalBannerForClient[] }) {
  const pathname = usePathname();
  const english = useAppLocale() === "en";
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const surface = surfaceFromPath(pathname);
  const banner = useMemo(() => {
    if (!surface) return null;
    return banners.find((item) => item.surfaces.includes(surface) && !dismissedIds.has(item.id)) || null;
  }, [banners, dismissedIds, surface]);

  if (!banner) return null;
  const currentBanner = banner;

  async function dismissBanner() {
    const bannerId = currentBanner.id;
    setDismissedIds((current) => new Set([...current, bannerId]));
    await fetch(`/api/promotional-banners/${encodeURIComponent(bannerId)}/dismiss`, { method: "POST" }).catch(() => null);
  }

  return (
    <div className="pointer-events-none fixed left-1/2 top-[5.25rem] z-[70] w-[min(92vw,28rem)] -translate-x-1/2 lg:top-20">
      <div className="pointer-events-auto">
        <PromotionalBannerCard title={currentBanner.title} description={currentBanner.description} linkLabel={currentBanner.ctaLabel} linkUrl={currentBanner.ctaUrl} closeLabel={english ? "Close the message" : "Fermer le message"} onClose={() => void dismissBanner()} />
      </div>
    </div>
  );
}

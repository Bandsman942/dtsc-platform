"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { recordRefreshDiagnostic } from "@/lib/client/refresh-diagnostics";
import { navigateToSessionExpired } from "@/lib/client/session-expired-navigation";
import { reconcileCurrentDevicePush } from "@/lib/push/client";
import { NOTIFICATION_INVALIDATION_KEY } from "@/lib/client/notification-invalidation";

const RESUME_MIN_INTERVAL_MS = 15_000;
const PUSH_MIN_INTERVAL_MS = 1_000;

export function AppResumeSync({ pushEnabled, initialUnreadCount }: { pushEnabled: boolean; initialUnreadCount: number }) {
  const router = useRouter();
  const lastSyncRef = useRef(0);
  const syncPromiseRef = useRef<Promise<void> | null>(null);
  const unreadCountRef = useRef(initialUnreadCount);
  const expiredRef = useRef(false);
  const dirtyRef = useRef(0);
  const acknowledgedRef = useRef(0);

  useEffect(() => {
    unreadCountRef.current = initialUnreadCount;
  }, [initialUnreadCount]);

  const sync = useCallback(async (source: "resume" | "push" | "mutation") => {
    if (document.visibilityState !== "visible" || expiredRef.current) return;
    const now = Date.now();
    if (syncPromiseRef.current) return syncPromiseRef.current;
    if (now - lastSyncRef.current < (source !== "resume" || dirtyRef.current !== acknowledgedRef.current ? PUSH_MIN_INTERVAL_MS : RESUME_MIN_INTERVAL_MS)) return;

    lastSyncRef.current = now;
    const generation = dirtyRef.current;
    const task = (async () => {
      try {
        if(source!=="mutation")await reconcileCurrentDevicePush(pushEnabled).catch(() => undefined);
        const response = await fetch("/api/notifications/unread-count", { cache: "no-store" });
        if (response.status === 401) {
          expiredRef.current = true;
          navigateToSessionExpired(router, "resume-session-expired");
          return;
        }
        if (!response.ok) return;

        const body = await response.json() as { unreadCount?: number };
        if (typeof body.unreadCount !== "number" || !Number.isFinite(body.unreadCount) || body.unreadCount < 0) return;
        const unreadCount = Math.trunc(body.unreadCount);
        const badgeNavigator = navigator as Navigator & {
          setAppBadge?: (contents?: number) => Promise<void>;
          clearAppBadge?: () => Promise<void>;
        };
        if (unreadCount > 0 && badgeNavigator.setAppBadge) {
          await badgeNavigator.setAppBadge(unreadCount).catch(() => undefined);
        } else if (unreadCount === 0 && badgeNavigator.clearAppBadge) {
          await badgeNavigator.clearAppBadge().catch(() => undefined);
        }
        // Revalidate server-rendered navigation badges only when their data
        // changed. Focus/pageshow/online alone must never refresh the Console.
        let needsRefresh = false;
        if (unreadCount !== unreadCountRef.current) {
          unreadCountRef.current = unreadCount;
          recordRefreshDiagnostic("resume-unread-count-changed");
          needsRefresh = true;
        } else if(generation !== acknowledgedRef.current && window.location.pathname==="/notifications") {
          recordRefreshDiagnostic("notification-inbox-invalidated");
          needsRefresh = true;
        }
        // A signal received during this request remains pending for the next
        // visibility/resume event; it cannot be erased by an older response.
        acknowledgedRef.current = generation;
        if(needsRefresh)router.refresh();
      } catch {
        // Resume synchronization is best-effort; the current rendered state stays usable offline/degraded.
      } finally {
        syncPromiseRef.current = null;
      }
    })();
    syncPromiseRef.current = task;
    return task;
  }, [pushEnabled, router]);

  useEffect(() => {
    // Schedule only in response to an actual invalidation. A signal arriving
    // during a request or throttle window must get one trailing revalidation.
    // No recurring timer, and no automatic retries after failed requests.
    let pendingTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const scheduleInvalidation = () => {
      if(disposed || pendingTimer!==undefined || expiredRef.current || document.visibilityState!=="visible")return;
      const delay=Math.max(0,PUSH_MIN_INTERVAL_MS-(Date.now()-lastSyncRef.current))+20;
      pendingTimer=setTimeout(async()=>{
        pendingTimer=undefined;
        if(disposed||expiredRef.current||document.visibilityState!=="visible")return;
        const existing=syncPromiseRef.current;
        if(existing) {
          await existing;
          if(!disposed&&dirtyRef.current!==acknowledgedRef.current)scheduleInvalidation();
          return;
        }
        if(dirtyRef.current!==acknowledgedRef.current)await sync("mutation");
      },delay);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync("resume");
    };
    const onFocus = () => void sync("resume");
    const onPageShow = () => void sync("resume");
    const onOnline = () => void sync("resume");
    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "DTSC_PUSH_RECEIVED") {dirtyRef.current+=1;void sync("push");scheduleInvalidation();}
    };
    const onStorage = (event: StorageEvent) => {
      if(event.key===NOTIFICATION_INVALIDATION_KEY&&event.newValue){dirtyRef.current+=1;scheduleInvalidation();}
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);

    return () => {
      disposed=true;
      if(pendingTimer!==undefined)clearTimeout(pendingTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
    };
  }, [sync]);

  return null;
}

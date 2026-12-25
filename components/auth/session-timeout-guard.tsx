"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Clock3, ShieldAlert } from "lucide-react";
import { WorkspaceMovedDialog } from "@/components/auth/workspace-moved-dialog";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  SESSION_DEFAULT_IDLE_TIMEOUT_MINUTES,
  SESSION_HEARTBEAT_THROTTLE_MS,
  SESSION_WARNING_MIN_SECONDS,
} from "@/lib/session-config";
import { navigateToSessionExpired } from "@/lib/client/session-expired-navigation";
import { isCurrentSessionRejected } from "@/lib/client/session-status-check";
import {
  publishSessionMessage,
  SESSION_CHANNEL_NAME,
  SESSION_STORAGE_EVENT_KEY,
  type SessionSyncMessage,
  type SessionWorkspace,
} from "@/lib/client/session-sync";
import { isSwitchingWorkspace, workspaceSwitchSettled } from "@/lib/client/workspace-switch";

const LAST_ACTIVITY_KEY = "dtsc-session-last-activity";
const ACTIVITY_BROADCAST_THROTTLE_MS = 5_000;
const RESUME_HEARTBEAT_MIN_INTERVAL_MS = 3_000;

type SessionHeartbeatResponse = {
  ok: true;
  expiresAt: string;
  idleTimeoutMinutes: number;
  absoluteExpiresAt: string | null;
  warningSeconds: number;
  workspace?: SessionWorkspace;
};

function formatCountdown(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function readStoredActivity() {
  try {
    const stored = Number(window.localStorage.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(stored) && stored > 0 ? stored : Date.now();
  } catch {
    return Date.now();
  }
}

export function SessionTimeoutGuard({ workspace }: { workspace: SessionWorkspace }) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useAppLocale();
  const en = locale === "en";
  const workspaceId = workspace.id;
  const workspaceName = workspace.name;
  const shownWorkspaceRef = useRef<SessionWorkspace>(workspace);
  const shownPathRef = useRef(pathname);
  const [moved, setMoved] = useState<{ from: SessionWorkspace; to: SessionWorkspace } | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(SESSION_WARNING_MIN_SECONDS);
  const [showWarning, setShowWarning] = useState(false);
  const lastActivityRef = useRef(Date.now());
  const lastActivityBroadcastRef = useRef(0);
  const lastHeartbeatRef = useRef(0);
  const lastResumeHeartbeatRef = useRef(0);
  const expiresAtRef = useRef(0);
  const absoluteExpiresAtRef = useRef<number | null>(null);
  const idleTimeoutMinutesRef = useRef<number>(SESSION_DEFAULT_IDLE_TIMEOUT_MINUTES);
  const warningSecondsRef = useRef(SESSION_WARNING_MIN_SECONDS);
  const expiredRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const heartbeatPromiseRef = useRef<Promise<boolean> | null>(null);

  const publish = useCallback((message: SessionSyncMessage) => publishSessionMessage(message, channelRef.current), []);

  // #1401: this tab shows `workspace`, but the session now works in another one. What it saves would go there.
  const noticeWorkspace = useCallback((current: SessionWorkspace) => {
    if (isSwitchingWorkspace()) return;
    const from = shownWorkspaceRef.current;
    setMoved((known) => {
      const origin = known?.from ?? from;
      return origin.id === current.id ? null : { from: origin, to: current };
    });
  }, []);

  // A refresh can bring the other workspace under a form still open: same page, same need to choose.
  useEffect(() => {
    const before = shownWorkspaceRef.current;
    const samePage = shownPathRef.current === pathname;
    shownWorkspaceRef.current = { id: workspaceId, name: workspaceName };
    shownPathRef.current = pathname;
    if (before.id === workspaceId || !samePage || isSwitchingWorkspace()) return;
    setMoved((known) => known ?? { from: before, to: { id: workspaceId, name: workspaceName } });
  }, [pathname, workspaceId, workspaceName]);

  const redirectExpired = useCallback(() => {
    if (expiredRef.current) return;
    expiredRef.current = true;
    setShowWarning(false);
    publish({ type: "logout", at: Date.now() });
    navigateToSessionExpired(router, "heartbeat-session-expired");
  }, [publish, router]);

  const applySession = useCallback((body: SessionHeartbeatResponse, broadcast = true) => {
    if (expiredRef.current) return;
    const expiresAt = new Date(body.expiresAt).getTime();
    const absoluteExpiresAt = body.absoluteExpiresAt ? new Date(body.absoluteExpiresAt).getTime() : null;
    if (!Number.isFinite(expiresAt)) return;

    expiresAtRef.current = expiresAt;
    absoluteExpiresAtRef.current = absoluteExpiresAt && Number.isFinite(absoluteExpiresAt) ? absoluteExpiresAt : null;
    idleTimeoutMinutesRef.current = body.idleTimeoutMinutes;
    warningSecondsRef.current = body.warningSeconds;
    expiredRef.current = false;

    if (broadcast) {
      publish({
        type: "session",
        expiresAt,
        absoluteExpiresAt: absoluteExpiresAtRef.current,
        idleTimeoutMinutes: body.idleTimeoutMinutes,
        warningSeconds: body.warningSeconds,
      });
    }
  }, [publish]);

  const heartbeat = useCallback(async (force = false) => {
    if (expiredRef.current) return false;
    const now = Date.now();
    if (!force && now - lastHeartbeatRef.current < SESSION_HEARTBEAT_THROTTLE_MS) {
      return true;
    }
    if (heartbeatPromiseRef.current) {
      return heartbeatPromiseRef.current;
    }

    lastHeartbeatRef.current = now;
    const request = (async () => {
      try {
        const response = await fetch("/api/auth/heartbeat", { method: "POST", cache: "no-store" });
        if (response.status === 401) {
          redirectExpired();
          return false;
        }
        if (!response.ok) {
          return false;
        }
        const body = await response.json() as SessionHeartbeatResponse;
        applySession(body);
        if (body.workspace) noticeWorkspace(body.workspace);
        return true;
      } catch {
        return false;
      } finally {
        heartbeatPromiseRef.current = null;
      }
    })();
    heartbeatPromiseRef.current = request;
    return request;
  }, [applySession, noticeWorkspace, redirectExpired]);

  const registerActivity = useCallback(() => {
    if (expiredRef.current) return;
    const now = Date.now();
    lastActivityRef.current = now;

    if (now - lastActivityBroadcastRef.current >= ACTIVITY_BROADCAST_THROTTLE_MS) {
      lastActivityBroadcastRef.current = now;
      try {
        window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // Activity remains valid in-memory if storage is unavailable.
      }
      publish({ type: "activity", at: now });
    }

    setShowWarning(false);
    void heartbeat(false);
  }, [heartbeat, publish]);

  const keepConnected = useCallback(async () => {
    const ok = await heartbeat(true);
    if (ok) {
      registerActivity();
    }
  }, [heartbeat, registerActivity]);

  useEffect(() => {
    let disposed = false;
    let peerLogoutValidation: Promise<void> | null = null;
    lastActivityRef.current = readStoredActivity();

    if ("BroadcastChannel" in window) {
      channelRef.current = new BroadcastChannel(SESSION_CHANNEL_NAME);
    }

    const validatePeerLogout = () => {
      if (expiredRef.current || peerLogoutValidation) return;
      // The existing cookie may have changed since the other tab emitted its
      // logout, so recheck the *current* server session before navigating.
      peerLogoutValidation = (async () => {
        if (!await isCurrentSessionRejected() || disposed || expiredRef.current) return;
        expiredRef.current = true;
        setShowWarning(false);
        navigateToSessionExpired(router, "session-sync-logout");
      })().finally(() => { peerLogoutValidation = null; });
    };

    const handleSyncMessage = (message: SessionSyncMessage) => {
      if (!message || typeof message !== "object") return;
      if (message.type === "activity") {
        lastActivityRef.current = Math.max(lastActivityRef.current, message.at);
        setShowWarning(false);
        return;
      }
      if (message.type === "session") {
        if (expiredRef.current) return;
        expiresAtRef.current = Math.max(expiresAtRef.current, message.expiresAt);
        absoluteExpiresAtRef.current = message.absoluteExpiresAt;
        idleTimeoutMinutesRef.current = message.idleTimeoutMinutes;
        warningSecondsRef.current = message.warningSeconds;
        lastHeartbeatRef.current = Date.now();
        expiredRef.current = false;
        return;
      }
      if (message.type === "workspace") {
        noticeWorkspace(message.workspace);
        return;
      }
      if (message.type === "logout") {
        validatePeerLogout();
      }
    };

    const channel = channelRef.current;
    const onChannelMessage = (event: MessageEvent<SessionSyncMessage>) => handleSyncMessage(event.data);
    channel?.addEventListener("message", onChannelMessage);

    const onStorage = (event: StorageEvent) => {
      if (event.key === LAST_ACTIVITY_KEY && event.newValue) {
        const at = Number(event.newValue);
        if (Number.isFinite(at)) lastActivityRef.current = Math.max(lastActivityRef.current, at);
        return;
      }
      if (event.key !== SESSION_STORAGE_EVENT_KEY || !event.newValue) return;
      try {
        handleSyncMessage(JSON.parse(event.newValue) as SessionSyncMessage);
      } catch {
        // Ignore malformed local synchronization messages.
      }
    };
    window.addEventListener("storage", onStorage);

    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((eventName) => window.addEventListener(eventName, registerActivity, { passive: true }));

    const verifyOnResume = () => {
      if (document.visibilityState !== "visible" || expiredRef.current) return;
      const now = Date.now();
      if (now - lastResumeHeartbeatRef.current < RESUME_HEARTBEAT_MIN_INTERVAL_MS) return;
      lastResumeHeartbeatRef.current = now;
      lastActivityRef.current = Math.max(lastActivityRef.current, readStoredActivity());
      void heartbeat(true);
    };
    const onFocus = () => verifyOnResume();
    const onPageShow = (event: PageTransitionEvent) => {
      // A page restored by "Back" keeps its memory: the switch it asked for is over.
      if (event.persisted) workspaceSwitchSettled();
      verifyOnResume();
    };
    document.addEventListener("visibilitychange", verifyOnResume);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);

    void heartbeat(true);

    const countdownInterval = window.setInterval(() => {
      if (!expiresAtRef.current || expiredRef.current) return;
      const now = Date.now();
      const remainingMs = expiresAtRef.current - now;
      const nextRemainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
      setRemainingSeconds(nextRemainingSeconds);

      if (remainingMs <= 0) {
        // Timers can be stale after sleep. The server is the source of truth before expiring the shared SSO session.
        void heartbeat(true);
        return;
      }

      setShowWarning(remainingMs <= warningSecondsRef.current * 1000);
    }, 1000);

    return () => {
      disposed = true;
      window.clearInterval(countdownInterval);
      events.forEach((eventName) => window.removeEventListener(eventName, registerActivity));
      document.removeEventListener("visibilitychange", verifyOnResume);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("storage", onStorage);
      channel?.removeEventListener("message", onChannelMessage);
      channel?.close();
      channelRef.current = null;
    };
  }, [heartbeat, noticeWorkspace, registerActivity, router]);

  return (
    <>
    <WorkspaceMovedDialog
      moved={moved}
      shownWorkspaceId={workspaceId}
      onReturned={(origin) => {
        // The refresh that follows brings `origin` back: it is the choice made here, not another move.
        shownWorkspaceRef.current = origin;
        setMoved(null);
      }}
    />
    <Dialog
      open={showWarning && !moved}
      title={en ? "Session about to expire" : "Session bientôt expirée"}
      description={en
        ? "You have been inactive for a while. The server checks your session before signing you out."
        : "Votre période d'inactivité arrive à son terme. Le serveur vérifiera votre session avant toute déconnexion."}
      onClose={() => setShowWarning(false)}
      footer={
        <Button type="button" onClick={() => void keepConnected()}>
          {en ? "Stay signed in" : "Rester connecté"}
        </Button>
      }
    >
      <div className="rounded-control border border-dtsc-border bg-dtsc-page p-4">
        <div className="flex items-center gap-3">
          <ShieldAlert className="h-6 w-6 shrink-0 text-dtsc-warning" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-body font-medium text-dtsc-ink">{en ? "Your session expires in" : "Votre session expire dans"}</p>
            <p className="mt-1 flex items-center gap-2 text-title tabular-nums text-dtsc-ink">
              <Clock3 className="h-5 w-5 text-dtsc-muted" aria-hidden="true" />
              {formatCountdown(remainingSeconds)}
            </p>
          </div>
        </div>
        <p className="mt-3 text-body text-dtsc-muted">
          {en
            ? "“Stay signed in” asks the server for a real renewal. A session never goes beyond its maximum length."
            : "« Rester connecté » demande un renouvellement réel au serveur. Une session ne peut jamais dépasser sa durée absolue de sécurité."}
        </p>
      </div>
    </Dialog>
    </>
  );
}

"use client";

import type { ReactNode } from "react";
import { AiAgentRunDock } from "@/components/chat/ai-agent-run-dock";
import { EnterpriseAiToolConfirmationBridge } from "@/components/chat/enterprise-ai-tool-confirmation-bridge";
import { useImmersiveConversationViewport } from "@/components/chat/use-immersive-conversation-viewport";
import { cn } from "@/lib/utils";

type AssistantWorkspaceVariant = "chatbot" | "enterprise";

export function AssistantImmersiveWorkspaceShell({
  children,
  variant,
  className,
}: {
  children: ReactNode;
  variant: AssistantWorkspaceVariant;
  className?: string;
}) {
  // The assistant controls must stay clear of the visible mobile navigation.
  useImmersiveConversationViewport(true);

  return (
    <div
      data-collaboration-immersive-root
      data-assistant-immersive-root
      data-assistant-immersive-variant={variant}
      className={cn(
        "h-full min-h-0 min-w-0 max-w-full overflow-hidden lg:h-full",
        className
      )}
    >
      <style>{`
        [data-assistant-immersive-root]:not([data-assistant-immersive-variant="enterprise"]) > :last-child,
        [data-assistant-immersive-root] > [data-enterprise-ai-shell] {
          height: 100% !important;
          min-height: 0 !important;
          max-height: 100% !important;
        }

        [data-assistant-immersive-root][data-assistant-immersive-variant="enterprise"] > [data-enterprise-ai-shell] {
          display: flex !important;
          min-width: 0;
          flex-direction: column;
          overflow: hidden !important;
        }

        @media (max-width: 1023px) {
          /* The full-height workspace owns the system safe area when the global
             top bar is hidden. The composer already owns the bottom safe area. */
          html[data-private-mobile-nav="hidden"] [data-assistant-immersive-root][data-assistant-immersive-variant="chatbot"],
          html[data-dtsc-mobile-input="active"] [data-assistant-immersive-root][data-assistant-immersive-variant="chatbot"] {
            padding-top: env(safe-area-inset-top, 0px);
          }

          [data-assistant-immersive-root]:not([data-assistant-immersive-variant="enterprise"]) > :last-child,
          [data-assistant-immersive-root] > [data-enterprise-ai-shell] {
            width: 100% !important;
          }
        }
      `}</style>
      {children}
      {variant === "enterprise" ? <EnterpriseAiToolConfirmationBridge /> : null}
      {variant === "enterprise" ? <AiAgentRunDock variant={variant} /> : null}
    </div>
  );
}

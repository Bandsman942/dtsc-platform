import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusBadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const toneClasses: Record<StatusBadgeTone, string> = {
  neutral: "border-dtsc-border bg-dtsc-soft text-dtsc-muted",
  info: "border-dtsc-info/25 bg-dtsc-info-soft text-dtsc-info",
  success: "border-dtsc-success/25 bg-dtsc-success-soft text-dtsc-success",
  warning: "border-dtsc-warning/25 bg-dtsc-warning-soft text-dtsc-warning",
  danger: "border-dtsc-danger/25 bg-dtsc-danger-soft text-dtsc-danger",
};

export function StatusBadge({ children, tone = "neutral", className }: { children: ReactNode; tone?: StatusBadgeTone; className?: string }) {
  return (
    <span
      data-workspace-status-badge
      className={cn(
        "inline-flex max-w-full items-center rounded-full border px-2.5 py-1 text-[0.66rem] font-black uppercase tracking-[0.04em] leading-none sm:text-[0.7rem]",
        toneClasses[tone],
        className,
      )}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}

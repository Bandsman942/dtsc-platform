import { identityCopyright } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";

export async function DtscFooter({ compact = false, locale = "fr" }: { compact?: boolean; locale?: string | null }) {
  const identity = await getDtscIdentity();
  return (
    <footer className={compact ? "text-center text-xs text-dtsc-muted" : "border-t border-dtsc-border px-4 py-6 text-center text-xs text-dtsc-muted"}>
      {identityCopyright(identity, locale === "en" ? "en" : "fr")}
    </footer>
  );
}

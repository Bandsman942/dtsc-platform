import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { translateEnterpriseFinance } from "@/lib/i18n";

/** A screen that tells the whole company, opened by someone who keeps to their shops: why, and who can change it. */
export function FinanceGlobalAccessNotice({ locale, title }: { locale: "fr" | "en"; title: string }) {
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} />
    <EmptyState title={translateEnterpriseFinance(locale, "financeAccessNeededTitle")} description={translateEnterpriseFinance(locale, "financeAccessNeededHelp")} />
  </ModuleWorkspace>;
}

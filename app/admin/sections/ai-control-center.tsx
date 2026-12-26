import { ConsoleAiAlertPanel } from "@/components/admin/console-ai-alert-panel";
import { ConsoleAiConfigurationPanel } from "@/components/admin/console-ai-configuration-panel";
import { ConsoleAiKnowledgeSecurityPanel } from "@/components/admin/console-ai-knowledge-security-panel";
import { ConsoleAiMcpPanel } from "@/components/admin/console-ai-mcp-panel";
import { ConsoleAiOverview } from "@/components/admin/console-ai-overview";
import { ConsoleAiPolicyManager } from "@/components/admin/console-ai-policy-manager";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { getConsoleAiAlertSnapshot } from "@/lib/ai/governance-alerts";
import { getConsoleAiDataset } from "@/lib/console/console-ai";
import { getConsoleAiConfiguration } from "@/lib/console/console-ai-configuration";
import { getConsoleAiKnowledgeSecurity } from "@/lib/console/console-ai-knowledge-security";
import { getConsoleMcpGovernance } from "@/lib/console/console-ai-mcp";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import type { ConsoleSectionContext } from "./context";
import { parsePeriod } from "./section-utils";

/** Guarded by CONSOLE_AI_READ. Every service returns global, aggregated operational metadata, read only for the open view. */
export default async function AiSection({ section, locale, t, params, view, canManage, can }: ConsoleSectionContext) {
  const period = parsePeriod(params.period, params.date);
  const range = { from: period.start, to: new Date(period.end.getTime() + 1) };
  return (
    <div className="min-w-0 space-y-4">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={[
        { id: "ai-usage", label: t("console.detailSections.aiUsage") },
        { id: "ai-models", label: t("console.detailSections.aiModels") },
        { id: "ai-connectors", label: t("console.detailSections.aiConnectors") },
        { id: "ai-safety", label: t("console.detailSections.aiSafety") },
      ]} />
      {view === "ai-usage" && <ConsoleSubsection id="ai-usage" quiet title={t("console.detailSections.aiUsage")}><ConsoleAiOverview data={await getConsoleAiDataset(range)} locale={locale} days={period.days} /></ConsoleSubsection>}
      {view === "ai-models" && <ConsoleSubsection id="ai-models" quiet title={t("console.detailSections.aiModels")}><AiModels locale={locale} canManage={canManage} /></ConsoleSubsection>}
      {view === "ai-connectors" && <ConsoleSubsection id="ai-connectors" quiet title={t("console.detailSections.aiConnectors")}><ConsoleAiMcpPanel initial={await getConsoleMcpGovernance()} locale={locale} canManage={await can(CONSOLE_CAPABILITIES.MCP_MANAGE)} /></ConsoleSubsection>}
      {view === "ai-safety" && <ConsoleSubsection id="ai-safety" quiet title={t("console.detailSections.aiSafety")}>
        <div className="min-w-0 space-y-4">
          <ConsoleAiKnowledgeSecurityPanel data={await getConsoleAiKnowledgeSecurity(range)} locale={locale} />
          <ConsoleAiAlertPanel initial={await getConsoleAiAlertSnapshot(range)} locale={locale} canManage={canManage} />
        </div>
      </ConsoleSubsection>}
    </div>
  );
}

async function AiModels({ locale, canManage }: Pick<ConsoleSectionContext, "locale" | "canManage">) {
  const configuration = await getConsoleAiConfiguration(locale);
  return (
    <div className="space-y-4">
      <ConsoleAiConfigurationPanel data={configuration} locale={locale} />
      <ConsoleAiPolicyManager
        initialPolicy={configuration.policy}
        providerCodes={configuration.providers.map((provider) => provider.code)}
        modelCodes={configuration.models.map((model) => model.code)}
        publicModelCodes={configuration.models.filter((model) => (model.providerCode === "OPENAI" || model.providerCode === "OPENROUTER") && model.credentialConfigured && model.status === "ACTIVE" && (!model.minimumPlan || model.minimumPlan === "STARTER")).map((model) => model.code)}
        canManage={canManage}
        locale={locale}
      />
    </div>
  );
}

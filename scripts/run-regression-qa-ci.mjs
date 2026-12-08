import { spawnSync } from "node:child_process";
import fs from "node:fs";
import process from "node:process";

const packageJson = JSON.parse(fs.readFileSync("package.json", "utf8"));
const regression = packageJson?.scripts?.["qa:regression"];
if (!regression || typeof regression !== "string") {
  console.error("::error title=Regression QA::package.json ne contient pas le script qa:regression.");
  process.exit(1);
}

const commands = regression.split(/\s+&&\s+/).map((item) => item.trim()).filter(Boolean);
commands.unshift("node scripts/qa-assistant-decision-simulation-1246.mjs");
commands.unshift("node scripts/qa-assistant-retail-scope-1246.mjs");
commands.unshift("node scripts/qa-collaboration-edit-images-1245.mjs");
commands.unshift("node --experimental-strip-types scripts/qa-assistant-research-1245.mjs");
commands.unshift("node --experimental-strip-types scripts/qa-assistant-memory-1245.mjs");
commands.unshift("node --experimental-strip-types scripts/qa-assistant-artifact-1245.mjs");
commands.unshift("node --experimental-strip-types scripts/qa-assistant-text-stream-1244.mjs");
commands.unshift("node --experimental-strip-types scripts/qa-assistant-rich-response-1244.mjs");
commands.unshift("node scripts/qa-hotfix-20261116-retail-finance-design2.mjs");
commands.unshift("node scripts/qa-workflow-813-recovery.mjs");
commands.unshift("node scripts/qa-reporting-2-634.mjs");
commands.unshift("node scripts/qa-workflow-814-contracts.mjs");
commands.unshift("node scripts/qa-workflow-815-security.mjs");
commands.unshift("node scripts/qa-workflow-818-visual-roundtrip.mjs");
commands.unshift("node scripts/qa-workflow-839-data.mjs");
commands.unshift("node scripts/qa-workflow-837-occurrences.mjs");
commands.unshift("node scripts/qa-workflow-818-concurrency.mjs");
commands.unshift("node scripts/qa-workflow-817-observability.mjs");
commands.unshift("node scripts/qa-workflow-816-publish-manual.mjs");
commands.unshift("node scripts/qa-hotfix-547-responses-reasoning-continuation.mjs");
commands.unshift("node scripts/qa-hotfix-545-agent-post-tool-resilience.mjs");
commands.unshift("node scripts/qa-hotfix-543-enterprise-ai-erp-tool-gateway.mjs");
commands.unshift("node scripts/qa-531-telco-guided-configuration.mjs");
commands.unshift("node scripts/qa-529-retail-guided-review.mjs");
commands.unshift("node scripts/qa-527-mobile-money-multi-cash-form.mjs");
commands.unshift("node scripts/qa-525-accounting-continuity-business.mjs");
commands.unshift("node scripts/qa-523-mobile-money-fx-history-accounting-diagnostics.mjs");
commands.unshift("node scripts/qa-520-retail-mutation-outcome-contract.mjs");
commands.unshift("node scripts/qa-518-mobile-money-provider-provisioning.mjs");
commands.unshift("node scripts/qa-erp-approval-assignment-509.mjs");
commands.unshift("node scripts/qa-hotfix-498-console-user-creation.mjs");
commands.unshift("node scripts/qa-hotfix-473-enterprise-admin-invitation.mjs");
commands.unshift("node scripts/qa-470-shop-history-telco-posting.mjs");
commands.unshift("node scripts/qa-scale1b-load-contract.mjs");
commands.unshift("node scripts/qa-scale0d-console-dashboard.mjs");
commands.unshift("node scripts/qa-scale1-database-safety.mjs");
commands.unshift("node scripts/qa-scale0c-throughput-observability.mjs");
commands.unshift("node scripts/qa-scale0b-production-observability.mjs");
commands.unshift("node scripts/qa-retail-operator-i18n-367.mjs");
commands.unshift("node scripts/qa-retail-core-i18n-366.mjs");
commands.unshift("node scripts/qa-ai-module-deeplinks-337.mjs");
commands.unshift("node scripts/qa-professional-people-i18n-332.mjs");
commands.unshift("node scripts/qa-professional-operations-i18n-331.mjs");
commands.unshift("node scripts/qa-professional-commercial-i18n-330.mjs");
commands.unshift("node scripts/qa-enterprise-finance-advanced-i18n-325.mjs");
commands.unshift("node scripts/qa-enterprise-finance-operational-i18n-324.mjs");
commands.unshift("node scripts/qa-enterprise-finance-overview-i18n-322.mjs");
commands.unshift("node scripts/qa-professional-reports-317.mjs");
commands.unshift("node scripts/qa-hotfix-303-crud-shop-onboarding.mjs");
commands.unshift("node scripts/qa-307-mobile-money-multicurrency.mjs");
commands.unshift("node scripts/qa-310-telco-multicurrency.mjs");
commands.unshift("node scripts/qa-305-async-confirmation-convergence.mjs");
commands.unshift("node scripts/qa-finance-production-completion-296.mjs");
commands.unshift("node scripts/qa-collaborators-mobile-composer-295.mjs");
commands.unshift("node scripts/qa-enterprise-documents-procurement-reports-i18n-315.mjs");
commands.unshift("node scripts/qa-enterprise-core-coordination-i18n-313.mjs");
commands.unshift("node scripts/qa-enterprise-core-i18n-292.mjs");
commands.unshift("node scripts/qa-calendar-internal-i18n-276.mjs");
commands.unshift("node scripts/qa-calendar-work-schedule-i18n-275.mjs");
commands.unshift("node scripts/qa-shared-work-i18n-convergence.mjs");
commands.unshift("node scripts/qa-github-actions-upload-runtime.mjs");
commands.unshift("node scripts/qa-app-shell-performance-presence.mjs");
commands.unshift("node scripts/qa-scale2a-redis-presence.mjs");
commands.unshift("node scripts/qa-scale2b-call-event-inbox.mjs");
commands.unshift("node scripts/qa-scale2c-redis-observability.mjs");
commands.unshift("node scripts/qa-scale3a-distributed-rate-limit.mjs");
commands.unshift("node scripts/qa-scale3b-rate-limit-policy-telemetry.mjs");
commands.unshift("node scripts/qa-scale3c-resilience-evidence.mjs");
commands.unshift("node scripts/qa-health-clinical-i18n-439.mjs");
commands.unshift("node scripts/qa-scale4a-workflow-worker.mjs");
commands.unshift("node scripts/qa-health-clinical-catalog-443.mjs");
commands.unshift("node scripts/qa-scale4b-projection-worker.mjs");
commands.unshift("node scripts/qa-hotfix-global-outbox-contract.mjs");
commands.unshift("node scripts/qa-scale4c-web-push-worker.mjs");
commands.unshift("node scripts/qa-scale4d-admin-broadcast-email.mjs");
commands.unshift("node scripts/qa-scale4e-knowledge-index-worker.mjs");
commands.unshift("node scripts/qa-hotfix-455-mobile-detail-experience.mjs");
commands.unshift("node scripts/qa-ci-auth-rate-limit-provisioning.mjs");
const escapeAnnotation = (value) => String(value).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

function diagnostic(output, status) {
  const lines = String(output || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const failures = lines.filter((line) => /^(FAIL|✗|Error:|AssertionError|Fichier introuvable:)/i.test(line));
  const hints = lines.filter((line) => /^(- |\s{2,})/.test(line) || /contrat absent|interdit|attendu|missing|absent|échoué/i.test(line));
  const selected = [...failures, ...hints].filter((line, index, all) => all.indexOf(line) === index).slice(0, 12);
  if (selected.length) return selected.join(" | ");
  return lines.slice(-12).join(" | ") || `exit code ${status ?? "unknown"}`;
}

for (const [index, command] of commands.entries()) {
  console.log(`\n[regression ${index + 1}/${commands.length}] ${command}`);
  const result = spawnSync(command, { cwd: process.cwd(), env: process.env, shell: true, encoding: "utf8", stdio: ["inherit", "pipe", "pipe"] });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    const output = `${result.stderr || ""}\n${result.stdout || ""}`.trim();
    console.error(`::error title=Regression QA ${index + 1}/${commands.length}::${escapeAnnotation(`${command} — ${diagnostic(output, result.status)}`)}`);
    process.exit(result.status || 1);
  }
}

console.log(`\nRegression QA réussie: ${commands.length} commandes.`);

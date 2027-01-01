import fs from "node:fs";
import path from "node:path";
import { runStandardAiAgentAudit } from "./lib/standard-ai-agent-audit.mjs";

runStandardAiAgentAudit("budgets");

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const policy = read("lib/ai/agent/policy.ts");
const plans = read("lib/billing/plans.ts");
const globalAgentRoute = read("app/api/chat/agent/route.ts");
const enterpriseAgentRoute = read("app/api/enterprise/ai/agent/route.ts");

const fail = (message) => {
  console.error(`Agent plan budget QA failed: ${message}`);
  process.exitCode = 1;
};

function planBlock(code) {
  const match = policy.match(new RegExp(`${code}: \\{([\\s\\S]*?)\\n  \\},`));
  if (!match) {
    fail(`missing ${code} budget block`);
    return "";
  }
  return match[1];
}

function readNumber(block, key) {
  const match = block.match(new RegExp(`${key}:\\s*([0-9_]+(?:\\.[0-9]+)?)`));
  if (!match) {
    fail(`missing ${key}`);
    return 0;
  }
  return Number(match[1].replaceAll("_", ""));
}

const starter = planBlock("STARTER");
const business = planBlock("BUSINESS");
const enterprise = planBlock("ENTERPRISE");
const keys = ["maxSteps", "maxToolCalls", "maxTokens", "maxEstimatedCost", "maxDurationMs"];

for (const key of keys) {
  const starterValue = readNumber(starter, key);
  const businessValue = readNumber(business, key);
  const enterpriseValue = readNumber(enterprise, key);
  if (!(starterValue < businessValue && businessValue < enterpriseValue)) {
    fail(`${key} must scale strictly STARTER < BUSINESS < ENTERPRISE`);
  }
}

if (readNumber(enterprise, "maxToolCalls") < 15) fail("ENTERPRISE must allow at least 15 tool calls for cross-module analysis");
if (readNumber(enterprise, "maxToolCalls") !== 40) fail("ENTERPRISE maxToolCalls must be 40 (#554, raised by #1541)");
if (readNumber(enterprise, "maxSteps") !== 40) fail("ENTERPRISE maxSteps must be 40 (#554, raised by #1541)");
if (readNumber(enterprise, "maxTokens") !== 200_000) fail("ENTERPRISE maxTokens must be 200000 (#554, raised by #1541)");
if (readNumber(enterprise, "maxDurationMs") !== 280_000) fail("ENTERPRISE maxDurationMs must be 280000 (#554, raised by #1541)");
if (readNumber(enterprise, "maxEstimatedCost") !== 10) fail("ENTERPRISE maxEstimatedCost must be 10 (#1541)");
if (readNumber(business, "maxSteps") !== 20 || readNumber(business, "maxTokens") !== 96_000 || readNumber(business, "maxDurationMs") !== 170_000) fail("BUSINESS ceilings must be 20 steps, 96000 tokens and 170 s (#1541)");
if (readNumber(starter, "maxSteps") !== 4 || readNumber(starter, "maxTokens") !== 8_000 || readNumber(starter, "maxDurationMs") !== 25_000) fail("STARTER ceilings stay unchanged (#1541)");

for (const alias of ["premium", "enterprise", "entreprise"]) {
  if (!plans.includes(`${alias}: "ENTERPRISE"`)) fail(`${alias} must resolve to ENTERPRISE`);
}

if (!policy.includes("Math.min")) fail("client-requested budgets must remain server-clamped");
if (!policy.includes('mode === "READ" || mode === "PREPARE"')) fail("sensitive domains must remain READ/PREPARE only");

const copilotAgentRoute = read("app/api/collaborators/ai/agent/route.ts");
const resumeAgentRoute = read("app/api/ai/agent/runs/[id]/resume/route.ts");
const answerAgentRoute = read("app/api/ai/agent/runs/[id]/answer/route.ts");
for (const [name, source] of [["global", globalAgentRoute], ["enterprise", enterpriseAgentRoute], ["copilot", copilotAgentRoute], ["resume", resumeAgentRoute], ["answer", answerAgentRoute]]) {
  // 300 s is the default and the highest duration every Vercel plan allows (#1541).
  if (Number(source.match(/export const maxDuration = (\d+);/)?.[1] || 0) > 300) fail(`${name} Agent route duration must stay at 300 s or less`);
  const routeDuration = Number(source.match(/export const maxDuration = (\d+);/)?.[1] || 0) * 1_000;
  if (routeDuration <= readNumber(enterprise, "maxDurationMs")) {
    fail(`${name} Agent route duration must stay above the ENTERPRISE active budget`);
  }
}

if (!process.exitCode) console.log("Agent plan budget QA passed");

import { expect, test } from "./support/test.mjs";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID;
const timeToken = process.env.MCP_PUBLIC_TIME_TOKEN;

function assertIsolated() {
  const url = new URL(base);
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (!["localhost", "127.0.0.1"].includes(url.hostname) ||
      !["localhost", "127.0.0.1"].includes(db.hostname) ||
      db.pathname !== "/dtsc_browser_acceptance" ||
      organizationId !== "e2e-erp-professional-org" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") ||
      !process.env.E2E_USER_EMAIL?.endsWith("@example.test")) {
    throw new Error("QA1243 requires the canonical isolated browser database");
  }
}
async function login(context, email, password, org) {
  const r = await context.request.post(base + "/api/auth/sign-in", {
    data: {email, password, organizationId: org || "", next:"/dashboard"},
    headers: {origin:base,referer:base+"/auth/sign-in"},
  });
  const payload = await r.json().catch(() => ({}));
  expect(r.ok(),`Synthetic sign-in HTTP ${r.status()}: ${payload.error || "unknown"}`).toBeTruthy();
  expect(payload.ok).toBe(true);
  expect(payload.mfaRequired || payload.mfaEnrollmentRequired || false).toBe(false);
}

test("QA1243 actual Time MCP protocol, authentication, current instant and conversion", async ({request}) => {
  assertIsolated();
  expect(timeToken).toBe("qa1243-local-time-only-not-a-production-credential");
  let sequence=0;
  async function call(method, params, token) {
    const id=++sequence;
    const response=await request.post(base+"/api/internal/mcp/time", {
      headers: {
        ...(token ? {authorization:"Bearer "+token} : {}),
        "content-type":"application/json",accept:"application/json, text/event-stream",
        "MCP-Protocol-Version":"2026-07-28","Mcp-Method":method,
        ...(params.name?{"Mcp-Name":params.name}:{}),
      },
      data:{jsonrpc:"2.0",id,method,params:{...params,_meta:{
        "io.modelcontextprotocol/protocolVersion":"2026-07-28",
        "io.modelcontextprotocol/clientInfo":{name:"dtsc-qa1243",version:"1.0.0"},
        "io.modelcontextprotocol/clientCapabilities":{},
      }}},
    });
    if(!response.ok())return {status:response.status(),result:null};
    const body=await response.text();
    const envelopes=response.headers()["content-type"]?.includes("text/event-stream")
      ? body.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>JSON.parse(line.slice(5)))
      : [JSON.parse(body)];
    const message=envelopes.find(item=>item.id===id);
    expect(message?.error).toBeUndefined();
    expect(message?.result).toBeDefined();
    return {status:response.status(),result:message.result};
  }
  expect((await call("tools/list",{},undefined)).status).toBe(401);
  expect((await call("tools/list",{},"invalid-qa-token")).status).toBe(401);
  const discovery=await call("tools/list",{},timeToken);
  expect(discovery.status).toBe(200);
  expect(discovery.result.tools.map(t=>t.name)).toEqual(expect.arrayContaining(["get_current_time","convert_time"]));
  const started=Date.now();
  const current=await call("tools/call",{name:"get_current_time",arguments:{timezone:"Africa/Kinshasa"}},timeToken);
  expect(current.result.isError).not.toBe(true);
  const time=JSON.parse(current.result.content.find(c=>c.type==="text").text);
  expect(time.timezone).toBe("Africa/Kinshasa");
  expect(Date.parse(time.utc_datetime)).toBeGreaterThanOrEqual(started-2000);
  expect(Date.parse(time.utc_datetime)).toBeLessThanOrEqual(Date.now()+2000);
  const conversion=await call("tools/call",{name:"convert_time",arguments:{source_timezone:"Africa/Kinshasa",target_timezone:"Europe/Paris",time:"12:00",date:"2026-07-01"}},timeToken);
  expect(conversion.result.isError).not.toBe(true);
  expect(JSON.parse(conversion.result.content.find(c=>c.type==="text").text).target_datetime).toBe("2026-07-01T13:00:00");
  console.log("QA1243 TIME_LOCAL_PROTOCOL PASS; no claim of production certification");
});

test("QA1243 actual enterprise risk preflight, PostgreSQL receipts, currency separation and tenant denial", async ({browser}) => {
  test.setTimeout(150_000);
  assertIsolated();
  const db=new PrismaClient();
  const context=await browser.newContext();
  const outsider=await browser.newContext();
  const suffix=randomUUID().slice(0,8);
  const chartCode="QA1243-"+suffix;
  let chart, module, accounts=[];
  try {
    const owner=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    // Canonical seed already provisions the owner, plan, Treasury and Procurement.
    // Enable the assistant in this isolated fixture only.
    const original=await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId,moduleCode:"AI_ASSISTANT"}}});
    if(!original) module=await db.enterpriseModule.create({data:{organizationId,moduleCode:"AI_ASSISTANT",labelFr:"Assistant QA",labelEn:"QA assistant",moduleCategory:"INTELLIGENCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
    else expect(original.isEnabled).toBe(true);
    chart=await db.enterpriseChartOfAccounts.create({data:{organizationId,code:chartCode,nameFr:"QA assistant",nameEn:"QA assistant",createdByUserId:owner.id}});
    for(const [currency,amount] of [["CDF",124300],["USD",1243]]) {
      const ledger=await db.enterpriseLedgerAccount.create({data:{organizationId,chartId:chart.id,code:chartCode+"-"+currency,nameFr:"QA "+currency,nameEn:"QA "+currency,accountType:"ASSET",currencyCode:currency}});
      const account=await db.enterpriseFinancialAccount.create({data:{organizationId,ledgerAccountId:ledger.id,code:chartCode+"-"+currency,name:"QA "+currency,accountType:"CASH",currencyCode:currency,openingBalance:amount,operationalBalance:amount,reconciledBalance:amount}});
      accounts.push(account);
    }
    await login(context,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,organizationId);
    await login(outsider,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD);
    async function turn(useTools) {
      const response=await context.request.post(base+"/api/enterprise/ai/agent",{
        headers:{origin:base,referer:base+"/dashboard"},
        data:{organizationId,content:"Identifie les principaux risques opérationnels de cette entreprise.",useKnowledge:false,useTools},
      });
      expect(response.ok(),"Agent must start the canonical run").toBeTruthy();
      const id=response.headers()["x-ai-agent-run-id"];
      expect(id).toBeTruthy();
      const answer=await response.text();
      const run=await context.request.get(base+"/api/ai/agent/runs/"+id);
      expect(run.ok()).toBeTruthy();
      return {id,answer,...await run.json()};
    }
    const run=await turn(true);
    const steps=await db.aiAgentStep.findMany({where:{runId:run.id,kind:"TOOL"},orderBy:{createdAt:"asc"}});
    const planned=steps.filter(s=>s.metadataJson?.origin==="SERVER_RISK_PLAN");
    expect(planned.length).toBe(2);
    expect(planned.map(s=>s.status)).toEqual(["SUCCESS","SUCCESS"]);
    expect(planned.map(s=>s.toolCode)).toContain("FINANCE_TREASURY_READ");
    const receipts=await db.aiToolExecution.findMany({where:{organizationId,userId:owner.id,turnId:{startsWith:run.id+":risk:"}}});
    expect(receipts.length).toBe(2);
    expect(receipts.every(r=>r.status==="SUCCESS"&&r.toolMode==="READ")).toBe(true);
    const treasury=receipts.find(r=>r.toolCode==="FINANCE_TREASURY_READ");
    expect(treasury.resultJson.status).toBe("AVAILABLE");
    // The CI has no configured model: coverage must still be rendered from
    // the actual audited reads and persisted in exactly the streamed answer.
    const en=owner.locale==="en";
    const heading=en?"Sources for this diagnosis (DTSC coverage)":"Sources de ce diagnostic (bilan DTSC)";
    const treasuryLine=en?"Treasury : Data available":"Trésorerie : Données disponibles";
    expect(run.answer).toContain(heading);
    expect(run.answer).toContain(treasuryLine);
    const record=await db.aiAgentRun.findUniqueOrThrow({where:{id:run.id}});
    expect(record.enterpriseConversationId).toBeTruthy();
    const saved=await db.enterpriseAiMessage.findFirst({where:{organizationId,conversationId:record.enterpriseConversationId,role:"assistant"},orderBy:{createdAt:"desc"}});
    expect(saved?.content).toBe(run.answer);
    expect(run.answer.slice(run.answer.lastIndexOf(heading))).not.toContain("FINANCE_TREASURY_READ");

    for(const account of accounts){
      const row=treasury.resultJson.data.accounts.items.find(i=>i.code===account.code);
      expect(row?.currencyCode).toBe(account.currencyCode);
      expect(Number(row?.operationalBalance)).toBe(Number(account.operationalBalance));
    }
    expect([403,404]).toContain((await outsider.request.get(base+"/api/ai/agent/runs/"+run.id)).status());
    const denied=await outsider.request.post(base+"/api/enterprise/ai/agent",{headers:{origin:base,referer:base+"/dashboard"},data:{organizationId,content:"Identifie les risques opérationnels de cette entreprise.",useKnowledge:false,useTools:true}});
    expect(denied.status()).toBe(403);
    const disabled=await turn(false);
    expect(disabled.toolCallCount).toBe(0);
    expect(disabled.answer).toContain(heading);
    expect(disabled.answer).toContain(en?"No business source was available for this diagnosis":"Aucune source métier disponible pour ce diagnostic");
    expect(disabled.answer).not.toContain(treasuryLine);
    expect(await db.aiToolExecution.count({where:{turnId:{startsWith:disabled.id+":"}}})).toBe(0);
    for(const account of accounts){
      const after=await db.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:account.id}});
      expect(after.operationalBalance.toString()).toBe(account.operationalBalance.toString());
      expect(after.revision).toBe(account.revision);
    }
    // A provider is intentionally not configured in the isolated CI.
    // This certifies real native reads and RBAC, NOT model synthesis or live Brave.
    console.log("QA1243 ERP_NATIVE_READ PASS; final model synthesis requires separate live provider evidence");
  } finally {
    await context.close();
    await outsider.close();
    if(chart){
      await db.enterpriseFinancialAccount.deleteMany({where:{organizationId,id:{in:accounts.map(a=>a.id)}}});
      await db.enterpriseLedgerAccount.deleteMany({where:{organizationId,chartId:chart.id}});
      await db.enterpriseChartOfAccounts.delete({where:{id:chart.id}});
    }
    if(module) await db.enterpriseModule.delete({where:{id:module.id}});
    await db.$disconnect();
  }
});

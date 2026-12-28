import { expect, test } from "./support/test.mjs";
import {PrismaClient} from "@prisma/client";
const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
test("QA1252 authenticated draft first-write fingerprint and specialist eligibility",async({browser})=>{
 const dbUrl=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
 if(!["localhost","127.0.0.1"].includes(dbUrl.hostname)||dbUrl.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Isolated synthetic acceptance required");
 test.setTimeout(90000);
 const db=new PrismaClient(),owner=await browser.newContext(),outsider=await browser.newContext();
 let conversation,message,qaSite,qaCashChart,qaCashLedger,qaCashAccount,qaCashSession,priorCashModule,priorBudgetModule;
 const priorReportModules=new Map();
 const headers={origin:base,referer:base+"/dashboard"};
 try{
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"AI_ASSISTANT"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"AI_ASSISTANT",labelFr:"Assistant QA",labelEn:"QA assistant",moduleCategory:"INTELLIGENCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  for(const [ctx,email,password,organizationId] of [[owner,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,org],[outsider,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD,""]]){
   if(!email?.endsWith("@example.test"))throw Error("Synthetic test user required");
   const login=await ctx.request.post(base+"/api/auth/sign-in",{headers,data:{email,password,organizationId,next:"/dashboard"}});
   expect(login.ok(),`Synthetic sign-in HTTP ${login.status()}`).toBeTruthy();expect((await login.json()).ok).toBe(true);
  }
  const profileResponse=await owner.request.get(base+"/api/ai/agent/context");
  expect(profileResponse.ok()).toBeTruthy();
  const profileContext=await profileResponse.json();
  expect(profileContext.organizationId).toBe(org);
  expect(profileContext.profiles.some(p=>p.code==="FINANCE"&&p.toolCount>0)).toBe(true);
  const outsideProfile=await outsider.request.get(base+"/api/ai/agent/context");
  expect((await outsideProfile.json()).profiles).toEqual([]);
  const financeProfile=profileContext.profiles.find(p=>p.code==="FINANCE");
  expect(financeProfile.tools.length).toBe(financeProfile.toolCount);
  expect(financeProfile.tools.every(tool=>tool.requiredModules.length>0)).toBe(true);
  expect(financeProfile.tools.every(tool=>typeof tool.labelKey==="string"&&tool.labelKey.length>0&&typeof tool.descriptionKey==="string"&&tool.descriptionKey.length>0)).toBe(true);
  expect(financeProfile.excludedCount).toBeGreaterThanOrEqual(0);
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"FINANCE_RECEIVABLES"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"FINANCE_RECEIVABLES",labelFr:"Créances QA",labelEn:"Receivables QA",moduleCategory:"FINANCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  const radarUrl=base+"/api/enterprise/ai/settings?feature=radar";
  const radarStatus=await owner.request.get(radarUrl+"&"+new URLSearchParams({organizationId:org}));
  expect(radarStatus.ok()).toBeTruthy();
  const initialRadar=await radarStatus.json();
  expect(initialRadar.canManageSettings).toBe(true);
  const radarPayload={organizationId:org,analysis:{rule:"OVERDUE_RECEIVABLES",limit:1}};
  try{
    expect((await owner.request.patch(radarUrl,{headers,data:{organizationId:org,enabled:false}})).ok()).toBeTruthy();
    expect((await owner.request.post(radarUrl,{headers,data:radarPayload})).status()).toBe(403);
    expect((await outsider.request.patch(radarUrl,{headers,data:{organizationId:org,enabled:true}})).status()).toBe(403);
    expect((await owner.request.patch(radarUrl,{headers,data:{organizationId:org,enabled:true}})).ok()).toBeTruthy();
    const liveRadar=await owner.request.post(radarUrl,{headers,data:radarPayload});
    expect(liveRadar.status(),await liveRadar.text()).toBe(200);const result=await liveRadar.json();
    expect(result.rule).toBe("OVERDUE_RECEIVABLES");expect(result.businessRecordsChanged).toBe(false);expect(result.items.length).toBeLessThanOrEqual(1);
    expect((await outsider.request.post(radarUrl,{headers,data:radarPayload})).status()).toBe(403);
  }finally{
    expect((await owner.request.patch(radarUrl,{headers,data:{organizationId:org,enabled:initialRadar.enabled}})).ok()).toBeTruthy();
  }

  const created=await owner.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:"QA1252 safety"}});
  expect(created.status()).toBe(201);conversation=(await created.json()).conversation;
  message=await db.enterpriseAiMessage.create({data:{conversationId:conversation.id,organizationId:org,role:"assistant",content:"Original"}});
  const researchUrl=base+"/api/chat/v2?operation=research-private";
  const researchPlan={scope:"enterprise",messageId:message.id,privateOnly:true,steps:[{toolCode:"FINANCE_PAYMENTS_READ",filters:{periodDays:7}}]};
  expect((await owner.request.post(researchUrl,{headers,data:{...researchPlan,persist:true}})).status()).toBe(400);
  expect([403,404]).toContain((await outsider.request.post(researchUrl,{headers,data:researchPlan})).status());
  const key={scope:"enterprise",messageId:message.id};
  const query=new URLSearchParams(key);
  const artifactUrl=base+"/api/chat/v2?operation=artifact&"+query;
  const draftUrl=base+"/api/chat/v2?operation=artifact-draft&"+query;
  const snapshot=await (await owner.request.get(artifactUrl)).json();
  expect(snapshot.latestRevision).toBe(0);expect(snapshot.baseFingerprint).toMatch(/^[a-f0-9]{64}$/);
  const data={...key,baseRevision:0,baseFingerprint:snapshot.baseFingerprint,expectedDraftRevision:0,title:"QA draft",content:"Draft content"};
  await db.enterpriseAiMessage.update({where:{id:message.id},data:{content:"Changed source"}});
  expect((await owner.request.post(draftUrl,{headers,data})).status()).toBe(409);
  const current=await (await owner.request.get(artifactUrl)).json();
  expect(current.baseFingerprint).not.toBe(snapshot.baseFingerprint);
  const concurrent=await Promise.all([1,2].map(i=>owner.request.post(draftUrl,{headers,data:{...data,baseFingerprint:current.baseFingerprint,content:"Draft "+i}})));
  expect(concurrent.map(r=>r.status()).sort()).toEqual([200,409]);
  expect((await (await owner.request.get(artifactUrl)).json()).latestRevision).toBe(0);
  expect([403,404]).toContain((await outsider.request.get(draftUrl)).status());
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"TASKS_OPERATIONS"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"TASKS_OPERATIONS",labelFr:"Tâches QA",labelEn:"QA tasks",moduleCategory:"OPERATIONS",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  const previewPayload={messageId:message.id,toolCode:"ERP_TASK_CREATE",arguments:{title:"QA task",description:"Synthetic QA",priority:"NORMAL"}};
  const actionUrl=base+"/api/chat/v2?operation=enterprise-action-preview";
  const validPreview=await owner.request.post(actionUrl,{headers,data:previewPayload});
  expect(validPreview.status()).toBe(200);
  const prepared=await validPreview.json();expect(prepared.executionAvailable).toBe(false);expect(prepared.preview.arguments).toEqual(previewPayload.arguments);
  await db.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:false}});
  expect((await owner.request.post(actionUrl,{headers,data:previewPayload})).status()).toBe(403);
  await db.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:true}});
  const approvalUrl=base+"/api/chat/v2?operation=enterprise-action-approval";
  const approvalTitle="QA1252 approved "+message.id;
  const action={...previewPayload,arguments:{...previewPayload.arguments,title:approvalTitle}};
  const submit=(command,confirmationId,extra={})=>owner.request.post(approvalUrl,{headers,data:{...action,command,...(confirmationId?{confirmationId}:{}),...extra}});
  const preparedApproval=await submit("prepare");
  expect(preparedApproval.status()).toBe(201);
  const pending=await preparedApproval.json();
  expect(pending.preview.arguments).toEqual(action.arguments);
  expect(await db.enterpriseTask.count({where:{organizationId:org,title:approvalTitle}})).toBe(0);
  expect((await outsider.request.post(approvalUrl,{headers,data:{...action,command:"execute",confirmationId:pending.confirmationId}})).status()).toBe(403);
  expect((await submit("execute",pending.confirmationId,{arguments:{...action.arguments,title:"Tampered"}})).status()).toBe(409);
  await db.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:false}});
  expect((await submit("execute",pending.confirmationId)).status()).toBe(403);
  await db.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:true}});
  expect((await submit("cancel",pending.confirmationId)).status()).toBe(200);
  expect((await submit("execute",pending.confirmationId)).status()).toBe(409);
  const expired=(await (await submit("prepare")).json()).confirmationId;
  await db.aiToolConfirmation.update({where:{id:expired},data:{expiresAt:new Date(Date.now()-1000)}});
  expect((await submit("execute",expired)).status()).toBe(409);
  const valid=(await (await submit("prepare")).json()).confirmationId;
  const concurrentApprovals=await Promise.all([submit("execute",valid),submit("execute",valid)]);
  expect(concurrentApprovals.some(r=>r.status()===200)).toBe(true);
  expect(concurrentApprovals.every(r=>[200,409].includes(r.status()))).toBe(true);
  const receipt=await (await submit("execute",valid)).json();
  expect(receipt.ok).toBe(true);expect(receipt.replayed).toBe(true);
  expect(await db.enterpriseTask.count({where:{organizationId:org,title:approvalTitle}})).toBe(1);
  expect(await db.aiToolExecution.count({where:{confirmationId:valid,status:"SUCCESS"}})).toBe(1);
  const consumed=await db.aiToolConfirmation.findUniqueOrThrow({where:{id:valid}});
  expect(consumed.status).toBe("CONSUMED");expect(consumed.argumentsJson).toBeNull();expect(consumed.confirmedAt).not.toBeNull();
  const recovered=await (await submit("prepare")).json();expect(recovered.auditId).toBe(receipt.auditId);expect(recovered.replayed).toBe(true);
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"INTERNAL_REQUESTS"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"INTERNAL_REQUESTS",labelFr:"Demandes QA",labelEn:"QA requests",moduleCategory:"OPERATIONS",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  const requestAction={messageId:message.id,toolCode:"ERP_INTERNAL_REQUEST_DRAFT_CREATE",arguments:{title:"QA1252 request "+message.id,description:"Synthetic QA request",priority:"NORMAL",requestType:"GENERAL"}};
  const requestPending=await owner.request.post(approvalUrl,{headers,data:{...requestAction,command:"prepare"}});
  expect(requestPending.status()).toBe(201);
  const requestReceipt=await owner.request.post(approvalUrl,{headers,data:{...requestAction,command:"execute",confirmationId:(await requestPending.json()).confirmationId}});
  expect(requestReceipt.status()).toBe(200);expect((await requestReceipt.json()).result.status).toBe("DRAFT");
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"MEETINGS"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"MEETINGS",labelFr:"Réunions QA",labelEn:"QA meetings",moduleCategory:"OPERATIONS",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  const meetingAction={messageId:message.id,toolCode:"ERP_MEETING_CREATE",arguments:{title:"QA1252 meeting "+message.id,description:"Synthetic QA physical meeting",startAt:"2027-01-05T09:00:00+01:00",endAt:"2027-01-05T10:00:00+01:00",physicalLocation:"QA room",newGroupName:"QA1252 group "+message.id}};
  expect((await owner.request.post(approvalUrl,{headers,data:{...meetingAction,command:"prepare",arguments:{...meetingAction.arguments,participants:["outsider"]}}})).status()).toBe(400);
  const meetingPending=await owner.request.post(approvalUrl,{headers,data:{...meetingAction,command:"prepare"}});
  expect(meetingPending.status(),await meetingPending.text()).toBe(201);
  expect(await db.enterpriseMeeting.count({where:{organizationId:org,title:meetingAction.arguments.title}})).toBe(0);
  const meetingId=(await meetingPending.json()).confirmationId;
  const meetingResult=await owner.request.post(approvalUrl,{headers,data:{...meetingAction,command:"execute",confirmationId:meetingId}});
  expect(meetingResult.status(),await meetingResult.text()).toBe(200);
  const createdMeeting=(await meetingResult.json()).result;
  expect(createdMeeting.status).toBe("SCHEDULED");
  const savedMeeting=await db.enterpriseMeeting.findUniqueOrThrow({where:{id:createdMeeting.entityId},include:{participants:true}});
  expect(savedMeeting.participants).toEqual([]);expect(savedMeeting.physicalLocation).toBe("QA room");expect(savedMeeting.collaborationGroupId).toBeTruthy();
  expect((await (await owner.request.post(approvalUrl,{headers,data:{...meetingAction,command:"execute",confirmationId:meetingId}})).json()).replayed).toBe(true);
  const ownerUser=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
  qaSite=await db.enterpriseSite.create({data:{organizationId:org,code:"QA1252-"+message.id,name:"QA1252 Site",siteType:"SHOP",createdByUserId:ownerUser.id}});
  const cashModuleKey={organizationId_moduleCode:{organizationId:org,moduleCode:"FINANCE_CASH"}};
  priorCashModule=await db.enterpriseModule.findUnique({where:cashModuleKey});
  await db.enterpriseModule.upsert({where:cashModuleKey,update:{isEnabled:true},create:{organizationId:org,moduleCode:"FINANCE_CASH",labelFr:"Caisse QA",labelEn:"QA cash",moduleCategory:"FINANCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  qaCashChart=await db.enterpriseChartOfAccounts.create({data:{organizationId:org,code:"QA1258-"+message.id,nameFr:"QA cash",nameEn:"QA cash",createdByUserId:ownerUser.id}});
  qaCashLedger=await db.enterpriseLedgerAccount.create({data:{organizationId:org,chartId:qaCashChart.id,code:"QA1258-"+message.id,nameFr:"QA cash",nameEn:"QA cash",accountType:"ASSET"}});
  qaCashAccount=await db.enterpriseFinancialAccount.create({data:{organizationId:org,ledgerAccountId:qaCashLedger.id,siteId:qaSite.id,code:"QA1258-"+message.id,name:"Private account",currencyCode:"CDF",accountType:"CASH",operationalBalance:"999.00"}});
  qaCashSession=await db.enterpriseCashSession.create({data:{organizationId:org,financialAccountId:qaCashAccount.id,siteId:qaSite.id,number:"QA1258-"+message.id,cashierUserId:ownerUser.id,openingAmount:0,status:"CLOSED",discrepancyAmount:"-0.000001"}});
  await db.enterpriseCashMovement.create({data:{organizationId:org,cashSessionId:qaCashSession.id,movementType:"PAYMENT",direction:"INBOUND",currencyCode:"CDF",amount:"12.345678",createdByUserId:ownerUser.id}});
  const cashPlan={scope:"enterprise",messageId:message.id,privateOnly:true,steps:[{toolCode:"FINANCE_CASH_READ",filters:{siteId:qaSite.id,periodDays:7}}]};
  const cashResponse=await owner.request.post(researchUrl,{headers,data:cashPlan});
  expect(cashResponse.status(),await cashResponse.text()).toBe(200);
  const cashReport=await cashResponse.json();expect(cashReport.status).toBe("completed");
  const cashData=cashReport.steps[0].evidence.data;
  expect(cashData.siteId).toBe(qaSite.id);expect(cashData.scope).toBe("AUTHORIZED_SITES");
  expect(cashData.sessionAnalytics.metrics).toEqual({total:1,open:0,pending:0});
  expect(cashData.sessionAnalytics.totals).toEqual(expect.arrayContaining([{currencyCode:"CDF",metric:"inbound",amount:"12.345678"},{currencyCode:"CDF",metric:"cashClosingShortage",amount:"0.000001"}]));
  expect(cashData).not.toHaveProperty("sessions");expect(cashData).not.toHaveProperty("accounts");expect(cashData).not.toHaveProperty("flow");
  expect((await owner.request.post(researchUrl,{headers,data:{...cashPlan,persist:true}})).status()).toBe(400);
  expect((await owner.request.post(researchUrl,{headers,data:{...cashPlan,steps:[{toolCode:"FINANCE_CASH_READ",filters:{siteId:"nonexistent-qa1258"}}]}})).status()).toBe(403);
  expect([403,404]).toContain((await outsider.request.post(researchUrl,{headers,data:cashPlan})).status());
  await db.enterpriseModule.update({where:cashModuleKey,data:{isEnabled:false}});
  expect((await owner.request.post(researchUrl,{headers,data:cashPlan})).status()).toBe(403);
  await db.enterpriseModule.update({where:cashModuleKey,data:{isEnabled:true}});
  const budgetModuleKey={organizationId_moduleCode:{organizationId:org,moduleCode:"FINANCE_BUDGETS"}};
  priorBudgetModule=await db.enterpriseModule.findUnique({where:budgetModuleKey});
  await db.enterpriseModule.upsert({where:budgetModuleKey,update:{isEnabled:true},create:{organizationId:org,moduleCode:"FINANCE_BUDGETS",labelFr:"Budgets QA",labelEn:"QA budgets",moduleCategory:"FINANCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  for(const moduleCode of ["REPORTS","SUPPLIERS_PURCHASES"]){const where={organizationId_moduleCode:{organizationId:org,moduleCode}};priorReportModules.set(moduleCode,await db.enterpriseModule.findUnique({where}));await db.enterpriseModule.upsert({where,update:{isEnabled:true},create:{organizationId:org,moduleCode,labelFr:moduleCode,labelEn:moduleCode,moduleCategory:"OPERATIONS",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});}
  const page=await owner.newPage();
  try{
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/enterprise-modules/AI_ASSISTANT?conversationId="+conversation.id);
    await page.locator("[data-assistant-artifact-open]").click();
    const research=page.locator("[data-private-erp-research]");
    await research.locator(":scope > summary").click();
    await research.getByRole("checkbox",{name:/Ventes POS|POS sales/}).check();
    const siteFilter=research.locator("[data-private-site-filter]");
    await expect(siteFilter).toBeVisible();
    await siteFilter.getByLabel(/Rechercher un site|Find a site/).fill(qaSite.code);
    await siteFilter.getByRole("button",{name:/Charger les sites|Load sites/}).click();
    await expect(siteFilter.locator("option").filter({hasText:qaSite.code})).toHaveCount(1);
    await siteFilter.locator("[data-private-site-select]").selectOption(qaSite.id);
    await expect(siteFilter.locator("[data-private-site-select]")).toHaveValue(qaSite.id);
    await research.getByRole("checkbox",{name:/Ventes POS|POS sales/}).uncheck();
    await research.getByRole("checkbox",{name:/Sessions de caisse|Cash sessions/}).check();
    await expect(siteFilter.locator("[data-private-site-select]")).toHaveValue(qaSite.id);
    await research.getByRole("button",{name:/Exécuter la recherche privée|Run private research/}).click();
    await expect(research.getByText("12.345678",{exact:true})).toBeVisible();
    await expect(research.getByText("0.000001",{exact:true})).toBeVisible();
    await research.locator(":scope > summary").click();
    const panel=page.locator("[data-enterprise-action-preview]");
    await panel.locator("summary").click();
    const uiTitle="QA1252 UI "+message.id;
    await panel.getByLabel(/Titre|Title/).fill(uiTitle);
    await panel.getByLabel(/Description/).fill("Synthetic browser action");
    await panel.getByRole("button",{name:/Vérifier et prévisualiser|Check and preview/}).click();
    await panel.getByRole("button",{name:/Préparer la validation|Prepare approval/}).click();
    expect(await db.enterpriseTask.count({where:{organizationId:org,title:uiTitle}})).toBe(0);
    const confirm=/^(Confirmer la création|Confirm creation)$/;
    const dialog=page.getByRole("dialog",{name:/Créer cet enregistrement ERP|Create this ERP record/});
    await panel.getByRole("button",{name:confirm}).click();
    await dialog.getByRole("button",{name:/^(Annuler|Cancel)$/}).click();
    expect(await db.enterpriseTask.count({where:{organizationId:org,title:uiTitle}})).toBe(0);
    await panel.getByRole("button",{name:confirm}).click();
    await dialog.getByRole("button",{name:confirm}).click();
    await expect(panel.locator("[data-action-receipt]")).toBeVisible();
    expect(await db.enterpriseTask.count({where:{organizationId:org,title:uiTitle}})).toBe(1);

    const budgetTitle="QA1258 budget "+message.id,prospectName="QA1258 prospect "+message.id;
    const chooseAction=panel.getByLabel(/Type d.action|Action type/);
    const verify=async()=>{await panel.getByRole("button",{name:/Vérifier et prévisualiser|Check and preview/}).click();await expect(panel.getByRole("heading",{name:/Aperçu exact|Exact action preview/})).toBeVisible();};
    const confirmUi=async()=>{await panel.getByRole("button",{name:/Préparer la validation|Prepare approval/}).click();await panel.getByRole("button",{name:confirm}).click();await expect(dialog).toContainText(/workflows configurés|configured workflows/);await dialog.getByRole("button",{name:confirm}).click();await expect(panel.locator("[data-action-receipt]")).toBeVisible();};
    await chooseAction.selectOption("ERP_CRM_PROSPECT_CREATE");
    await panel.getByLabel(/Nom légal|Legal name/).fill(prospectName);
    await panel.getByLabel(/Notes de prospection|Prospecting notes/).fill("QA prospect without contacts");
    await panel.getByLabel(/Type de tiers|Party type/).selectOption("ORGANIZATION");
    await verify();
    expect(await db.enterpriseLead.count({where:{organizationId:org,legalName:prospectName}})).toBe(0);
    await confirmUi();
    const prospect=await db.enterpriseLead.findFirstOrThrow({where:{organizationId:org,legalName:prospectName}});
    expect(prospect.status).toBe("NEW");expect(prospect.ownerUserId).toBe(ownerUser.id);
    const prospectParty=await db.enterpriseBusinessParty.findUniqueOrThrow({where:{id:prospect.businessPartyId},include:{roles:true}});
    expect(prospectParty.roles.map(r=>r.roleCode)).toEqual(["PROSPECT"]);
    await chooseAction.selectOption("ERP_BUDGET_DRAFT_CREATE");
    await panel.getByLabel(/Titre|Title/).fill(budgetTitle);
    await panel.getByLabel(/Description/).fill("QA draft without commitment");
    await panel.getByLabel(/Début de période|Period start/).fill("2026-12-01");
    await panel.getByLabel(/Fin de période|Period end/).fill("2026-12-31");
    await panel.getByLabel(/Libellé de la ligne|Budget line name/).fill("QA budget line");
    await panel.getByLabel(/Devise ISO|ISO currency/).fill("CDF");
    await panel.getByLabel(/Montant prévisionnel|Planned amount/).fill("123,45");
    await verify();
    expect(await db.enterpriseBudget.count({where:{organizationId:org,title:budgetTitle}})).toBe(0);
    await confirmUi();
    const newBudget=await db.enterpriseBudget.findFirstOrThrow({where:{organizationId:org,title:budgetTitle},include:{lines:true}});
    expect(newBudget.status).toBe("DRAFT");expect(newBudget.ownerUserId).toBe(ownerUser.id);expect(newBudget.lines).toHaveLength(1);
    expect(newBudget.lines[0].plannedAmount.toFixed(2)).toBe("123.45");
    expect(await db.enterpriseBudgetCommitment.count({where:{organizationId:org,budgetLineId:newBudget.lines[0].id}})).toBe(0);
    expect(await db.enterpriseDomainEvent.count({where:{organizationId:org,entityId:newBudget.id,eventType:"ENTERPRISE_BUDGET_CREATED"}})).toBe(1);
    console.log("QA1258 CRM and budget browser approval PASS: canonical party and NEW lead, DRAFT budget, exact amount, no commitment, one outbox");
    const reportTitle="QA1258 report "+message.id;
    await db.enterprisePurchase.create({data:{organizationId:org,reference:"QA1258-"+message.id,title:reportTitle,currency:"CDF",totalAmount:"23.45",subtotalAmount:"23.45",status:"DRAFT",requestedByUserId:ownerUser.id,createdByUserId:ownerUser.id,createdAt:new Date("2031-12-31T23:59:59.999Z")}});
    await chooseAction.selectOption("ERP_PROCUREMENT_REPORT_GENERATE");
    await panel.getByLabel(/Titre|Title/).fill(reportTitle);
    await panel.getByLabel(/Description/).fill("QA authorized ERP procurement summary");
    await panel.getByLabel(/Début de période|Period start/).fill("2031-12-31");
    await panel.getByLabel(/Fin de période|Period end/).fill("2031-12-31");
    await panel.getByLabel(/Devise ISO|ISO currency/).fill("CDF");
    await verify();
    expect(await db.enterpriseReport.count({where:{organizationId:org,title:reportTitle}})).toBe(0);
    await confirmUi();
    const newReport=await db.enterpriseReport.findFirstOrThrow({where:{organizationId:org,title:reportTitle}});
    expect(newReport.status).toBe("GENERATED");
    expect(newReport.generatedByUserId).toBe(ownerUser.id);
    expect(newReport.snapshotJson.data.byStatus).toEqual([{currency:"CDF",status:"DRAFT",amount:"23.45",count:1}]);
    expect(await db.enterpriseDomainEvent.count({where:{organizationId:org,entityId:newReport.id,eventType:"ENTERPRISE_REPORT_GENERATED"}})).toBe(1);
    console.log("QA1258 report browser approval PASS: canonical purchase data, single UTC day, one currency, not published, one outbox");

  }finally{await page.close();}
  await db.enterpriseAiConversation.update({where:{id:conversation.id},data:{intelligenceProfileCode:"FINANCE"}});
  const preview=await owner.request.post(base+"/api/chat/v2?operation=enterprise-action-preview",{headers,data:{messageId:message.id,toolCode:"ERP_TASK_CREATE",arguments:{title:"QA task",description:"Synthetic QA",priority:"NORMAL"}}});
  expect(preview.status()).toBe(403);
  expect((await submit("prepare")).status()).toBe(403);
  expect(await db.enterpriseTask.count({where:{organizationId:org,title:"QA task"}})).toBe(0);
 }finally{

  if(message){
    const prospects=await db.enterpriseLead.findMany({where:{organizationId:org,legalName:"QA1258 prospect "+message.id},select:{id:true,businessPartyId:true}});
    const parties=prospects.map(row=>row.businessPartyId).filter(Boolean);
    const budgets=await db.enterpriseBudget.findMany({where:{organizationId:org,title:"QA1258 budget "+message.id},select:{id:true}});
    const reports=await db.enterpriseReport.findMany({where:{organizationId:org,title:"QA1258 report "+message.id},select:{id:true}});
    const entityIds=[...prospects.map(row=>row.id),...parties,...budgets.map(row=>row.id),...reports.map(row=>row.id)];
    await db.enterpriseDomainEvent.deleteMany({where:{organizationId:org,entityId:{in:entityIds}}});
    await db.enterpriseOperationalEvent.deleteMany({where:{organizationId:org,entityId:{in:entityIds}}});
    await db.enterpriseReport.deleteMany({where:{organizationId:org,id:{in:reports.map(row=>row.id)}}});
    await db.enterprisePurchase.deleteMany({where:{organizationId:org,reference:"QA1258-"+message.id}});
    await db.enterpriseLead.deleteMany({where:{organizationId:org,id:{in:prospects.map(row=>row.id)}}});
    await db.enterpriseBusinessPartyRole.deleteMany({where:{organizationId:org,businessPartyId:{in:parties}}});
    await db.enterpriseBusinessParty.deleteMany({where:{organizationId:org,id:{in:parties}}});
    await db.enterpriseBudgetLine.deleteMany({where:{organizationId:org,budgetId:{in:budgets.map(row=>row.id)}}});
    await db.enterpriseBudget.deleteMany({where:{organizationId:org,id:{in:budgets.map(row=>row.id)}}});
  }
  for(const [moduleCode,prior] of priorReportModules){const where={organizationId_moduleCode:{organizationId:org,moduleCode}};if(prior)await db.enterpriseModule.update({where,data:{isEnabled:prior.isEnabled}});else await db.enterpriseModule.deleteMany({where:{organizationId:org,moduleCode}});}
  if(priorBudgetModule!==undefined){const where={organizationId_moduleCode:{organizationId:org,moduleCode:"FINANCE_BUDGETS"}};if(priorBudgetModule)await db.enterpriseModule.update({where,data:{isEnabled:priorBudgetModule.isEnabled}});else await db.enterpriseModule.deleteMany({where:{organizationId:org,moduleCode:"FINANCE_BUDGETS"}});}
  if(qaCashSession){await db.enterpriseCashMovement.deleteMany({where:{organizationId:org,cashSessionId:qaCashSession.id}});await db.enterpriseCashSession.deleteMany({where:{organizationId:org,id:qaCashSession.id}});}
  if(qaCashAccount)await db.enterpriseFinancialAccount.deleteMany({where:{organizationId:org,id:qaCashAccount.id}});
  if(qaCashLedger)await db.enterpriseLedgerAccount.deleteMany({where:{organizationId:org,id:qaCashLedger.id}});
  if(qaCashChart)await db.enterpriseChartOfAccounts.deleteMany({where:{organizationId:org,id:qaCashChart.id}});
  if(qaSite){const where={organizationId_moduleCode:{organizationId:org,moduleCode:"FINANCE_CASH"}};if(priorCashModule)await db.enterpriseModule.update({where,data:{isEnabled:priorCashModule.isEnabled}});else if(priorCashModule===null)await db.enterpriseModule.deleteMany({where:{organizationId:org,moduleCode:"FINANCE_CASH"}});}
  if(qaSite)await db.enterpriseSite.deleteMany({where:{id:qaSite.id,organizationId:org}});
  if(message){await db.enterpriseMeeting.deleteMany({where:{organizationId:org,title:"QA1252 meeting "+message.id}});await db.collaborationGroup.deleteMany({where:{organizationId:org,name:"QA1252 group "+message.id}});await db.enterpriseTask.deleteMany({where:{organizationId:org,title:{in:["QA1252 approved "+message.id,"QA1252 UI "+message.id]}}});await db.enterpriseRequest.deleteMany({where:{organizationId:org,title:"QA1252 request "+message.id}});await db.aiToolExecution.deleteMany({where:{organizationId:org,turnId:"artifact-action:"+message.id}});await db.aiToolConfirmation.deleteMany({where:{organizationId:org,turnId:"artifact-action:"+message.id}});await db.enterpriseAiMessage.deleteMany({where:{id:message.id}});}
  if(conversation)await db.enterpriseAiConversation.deleteMany({where:{id:conversation.id}});
  await owner.close();await outsider.close();await db.$disconnect();
 }
});


test("QA1258 authenticated four Retail readers with explicit shop filters",async({browser})=>{
 const dbUrl=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
 if(!["localhost","127.0.0.1"].includes(dbUrl.hostname)||dbUrl.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org"||!process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test"))throw Error("Isolated synthetic acceptance required");
 test.setTimeout(180000);
 const db=new PrismaClient(),owner=await browser.newContext(),operator=await browser.newContext();
 const headers={origin:base,referer:base+"/dashboard"};
 const prefix="QA1258-RETAIL-"+Date.now();
 const modules=["INVENTORY_LOGISTICS","RETAIL_POS","MOBILE_MONEY_AGENCY","TELCO_TOPUPS","RETAIL_DAILY_CLOSE","FINANCE_RECEIVABLES"];
 const previousModules=new Map(),sites=[],warehouses=[],accounts=[],ledgers=[],closes=[],invoiceIds=[];
 let receivableParty,recvPosition,recvAssignment;
 const recvActors=[];
 let previousSector,chart,conversation,message,operatorUser,operatorPosition,operatorConversation,operatorMessage,assignment;
 try{
  const organization=await db.organization.findUniqueOrThrow({where:{id:org},select:{sectorCode:true}});
  previousSector=organization.sectorCode;
  await db.organization.update({where:{id:org},data:{sectorCode:"COMMERCE_RETAIL"}});
  for(const moduleCode of modules){
   const where={organizationId_moduleCode:{organizationId:org,moduleCode}};
   previousModules.set(moduleCode,await db.enterpriseModule.findUnique({where}));
   await db.enterpriseModule.upsert({where,update:{isEnabled:true},create:{organizationId:org,moduleCode,labelFr:moduleCode,labelEn:moduleCode,moduleCategory:"OPERATIONS",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
  }
  const login=await owner.request.post(base+"/api/auth/sign-in",{headers,data:{email:process.env.E2E_ADMIN_EMAIL,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/dashboard"}});
  expect(login.ok(),"Synthetic Retail login HTTP "+login.status()).toBeTruthy();
  const created=await owner.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:prefix}});
  expect(created.status(),await created.text()).toBe(201);
  conversation=(await created.json()).conversation;
  message=await db.enterpriseAiMessage.create({data:{organizationId:org,conversationId:conversation.id,role:"assistant",content:"QA private Retail report"}});
  const actor=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
  chart=await db.enterpriseChartOfAccounts.create({data:{organizationId:org,code:prefix,nameFr:prefix,nameEn:prefix,createdByUserId:actor.id}});
  const fixture=[];
  for(const suffix of ["A","B"]){
   const code=prefix+"-"+suffix;
   const site=await db.enterpriseSite.create({data:{organizationId:org,code,name:code,siteType:"SHOP",createdByUserId:actor.id}});sites.push(site);
   const warehouse=await db.enterpriseWarehouse.create({data:{organizationId:org,siteId:site.id,code,name:code,createdByUserId:actor.id}});warehouses.push(warehouse);
   for(const currencyCode of ["CDF","USD"]){
    const accountCode=code+"-"+currencyCode;
    const ledger=await db.enterpriseLedgerAccount.create({data:{organizationId:org,chartId:chart.id,code:accountCode,nameFr:accountCode,nameEn:accountCode,accountType:"ASSET"}});ledgers.push(ledger);
    const account=await db.enterpriseFinancialAccount.create({data:{organizationId:org,ledgerAccountId:ledger.id,siteId:site.id,code:accountCode,name:accountCode,currencyCode,accountType:"CASH",operationalBalance:0}});accounts.push(account);
    fixture.push({suffix,site,warehouse,account,currencyCode});
   }
  }
  const at=new Date(Date.now()-3600000);
  for(const row of fixture){
   const amounts=row.suffix==="A"&&row.currencyCode==="CDF"?[["0.100001",true],["0.200002",true],["88",false]]:row.suffix==="A"?[["2.000003",true]]:[["99",true]];
   for(const [index,[amount,active]] of amounts.entries()){
    const number=prefix+"-"+row.suffix+"-"+row.currencyCode+"-"+index;
    const common={organizationId:org,number,currencyCode:row.currencyCode,idempotencyKey:number};
    const agent={...common,providerCode:"MPESA",occurredAt:at,agentUserId:actor.id,externalReference:"PRIVATE-REFERENCE-"+number};
    await db.enterpriseRetailSale.create({data:{...common,siteId:row.site.id,warehouseId:row.warehouse.id,subtotal:amount,grandTotal:amount,status:active?"COMPLETED":"REVERSED",soldAt:at,cashierUserId:actor.id}});
    await db.enterpriseMobileMoneyTransaction.create({data:{...agent,transactionType:"DEPOSIT",customerPhone:"QA-PRIVATE-PHONE",principalAmount:amount,customerFeeAmount:amount,providerCommissionAmount:amount,cashEffectAmount:amount,floatEffectAmount:"-"+amount,cashAccountId:row.account.id,floatAccountId:row.account.id,status:active?"CONFIRMED":"REVERSED"}});
    await db.enterpriseTelcoTopup.create({data:{...agent,destinationPhone:"QA-PRIVATE-PHONE",offerLabel:"QA-PRIVATE-OFFER",saleAmount:amount,operatorCost:0,marginAmount:amount,tenderFinancialAccountId:row.account.id,operatorFloatAccountId:row.account.id,status:active?"SUCCESS":"REVERSED"}});
    const close=await db.enterpriseRetailDailyClose.create({data:{organizationId:org,number,siteId:row.site.id,businessDate:at,submittedByUserId:actor.id,status:active?"APPROVED":"REJECTED",idempotencyKey:number}});closes.push(close);
    await db.enterpriseRetailDailyCloseLine.create({data:{organizationId:org,dailyCloseId:close.id,financialAccountId:row.account.id,accountType:"CASH",currencyCode:row.currencyCode,systemClosingBalance:amount,declaredBalance:0,differenceAmount:"-"+amount}});
   }
  }
  receivableParty=await db.enterpriseBusinessParty.create({data:{organizationId:org,partyType:"PERSON",legalName:"QA PRIVATE RECEIVABLE PARTY "+prefix,normalizedName:prefix.toLowerCase(),code:prefix+"-PARTY",createdByUserId:actor.id}});
  async function seedOpenReceivable(suffix,currencyCode,amount,location){
   const number=prefix+"-INVOICE-"+suffix;
   const invoice=await db.enterpriseSalesInvoice.create({data:{organizationId:org,number,businessPartyId:receivableParty.id,status:"ISSUED",invoiceDate:at,issuedAt:at,dueDate:at,currencyCode,subtotal:amount,grandTotal:amount,outstandingAmount:amount,createdByUserId:actor.id}});invoiceIds.push(invoice.id);
   await db.enterpriseReceivable.create({data:{organizationId:org,salesInvoiceId:invoice.id,businessPartyId:receivableParty.id,currencyCode,originalAmount:amount,outstandingAmount:amount,dueDate:at,status:"OPEN"}});
   if(location)await db.enterpriseRetailInvoiceCheckout.create({data:{organizationId:org,salesInvoiceId:invoice.id,siteId:location.siteId,warehouseId:location.id,idempotencyKey:number,requestFingerprint:number,preparedByUserId:actor.id}});
  }
  await seedOpenReceivable("A1","CDF","0.100001",warehouses[0]);await seedOpenReceivable("A2","CDF","0.200002",warehouses[0]);await seedOpenReceivable("A3","USD","2.000003",warehouses[0]);await seedOpenReceivable("B1","CDF","99",warehouses[1]);await seedOpenReceivable("UNASSIGNED","CDF","44",null);
  const recvRequest=(client,msg,siteId,persist=false)=>client.request.post(base+"/api/chat/v2?operation=research-private",{headers,data:{scope:"enterprise",messageId:msg.id,privateOnly:true,persist,steps:[{toolCode:"FINANCE_RECEIVABLES_READ",filters:{siteId}}]}});
  const recvData=async(client,msg,siteId)=>{const response=await recvRequest(client,msg,siteId);expect(response.status(),await response.text()).toBe(200);const report=await response.json();expect(report.status).toBe("completed");const step=report.steps[0];expect(step.auditId).toBeTruthy();expect(step.evidence.data.siteId).toBe(siteId);expect(step.evidence.data.scope).toBe("AUTHORIZED_CHECKOUT_SITES_ONLY");expect(step.evidence.data).not.toHaveProperty("items");expect(JSON.stringify(report)).not.toMatch(/QA PRIVATE RECEIVABLE PARTY|QA1258-RETAIL-.*-INVOICE-/);return step.evidence.data.totals.sort((a,b)=>a.currencyCode.localeCompare(b.currencyCode));};
  const expectedA=[{currencyCode:"CDF",_sum:{outstandingAmount:"0.300003"},_count:{_all:2}},{currencyCode:"USD",_sum:{outstandingAmount:"2.000003"},_count:{_all:1}}];
  const {pbkdf2Sync,randomBytes}=await import("node:crypto");
  const recvPermissions=["enterprise.ai.chat","enterprise.finance.receivables.read"];
  recvPosition=await db.enterprisePosition.create({data:{organizationId:org,positionCode:prefix+"-RECV",labelFr:"QA créances boutique",labelEn:"QA shop receivables",permissionsJson:recvPermissions,isActive:true}});
  async function createRecvActor(suffix,role,position){
   const client=await browser.newContext();const entry={client,user:null,conversation:null,message:null};recvActors.push(entry);
   const pwd=randomBytes(24).toString("base64url"),salt=randomBytes(16).toString("base64url");
   const passwordHash=["pbkdf2","210000",salt,pbkdf2Sync(pwd,salt,210000,32,"sha256").toString("base64url")].join(":");
   entry.user=await db.user.create({data:{email:(prefix+"-"+suffix).toLowerCase()+"@example.test",name:"QA receivables "+suffix,passwordHash,role:"CLIENT",status:"ACTIVE",locale:"fr"}});
   await db.organizationMember.create({data:{organizationId:org,userId:entry.user.id,role,status:"ACTIVE",...(position?{positionId:position.id,positionCode:position.positionCode}:{}),joinedAt:new Date()}});
   if(position)recvAssignment=await db.enterpriseRetailSiteAssignment.create({data:{organizationId:org,userId:entry.user.id,siteId:sites[0].id,roleCode:"MANAGER",permissionsJson:["VIEW_SALES"],isActive:true,createdByUserId:actor.id}});
   const login=await client.request.post(base+"/api/auth/sign-in",{headers,data:{email:entry.user.email,password:pwd,organizationId:org,next:"/dashboard"}});expect(login.ok(),await login.text()).toBeTruthy();
   const created=await client.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:prefix+" "+suffix}});expect(created.status(),await created.text()).toBe(201);entry.conversation=(await created.json()).conversation;
   entry.message=await db.enterpriseAiMessage.create({data:{organizationId:org,conversationId:entry.conversation.id,role:"assistant",content:"QA private receivables"}});return entry;
  }
  const recvAdmin=await createRecvActor("RECV-ADMIN","OWNER",null),recvOperator=await createRecvActor("RECV-MEMBER","MEMBER",recvPosition);
  expect(await recvData(recvAdmin.client,recvAdmin.message,sites[0].id)).toEqual(expectedA);
  expect(await recvData(recvAdmin.client,recvAdmin.message,sites[1].id)).toEqual([{currencyCode:"CDF",_sum:{outstandingAmount:"99"},_count:{_all:1}}]);
  expect((await recvRequest(recvAdmin.client,recvAdmin.message,sites[0].id,true)).status()).toBe(400);
  expect(await recvData(recvOperator.client,recvOperator.message,sites[0].id)).toEqual(expectedA);
  expect((await recvRequest(recvOperator.client,recvOperator.message,sites[1].id)).status()).toBe(403);
  expect((await recvRequest(recvOperator.client,recvOperator.message,prefix+"-UNKNOWN")).status()).toBe(403);
  await db.enterpriseRetailSiteAssignment.update({where:{id:recvAssignment.id},data:{isActive:false}});
  expect((await recvRequest(recvOperator.client,recvOperator.message,sites[0].id)).status()).toBe(403);
  await db.enterpriseRetailSiteAssignment.update({where:{id:recvAssignment.id},data:{isActive:true}});
  await db.enterprisePosition.update({where:{id:recvPosition.id},data:{permissionsJson:["enterprise.ai.chat"]}});
  expect((await recvRequest(recvOperator.client,recvOperator.message,sites[0].id)).status()).toBe(403);
  console.log("QA1262 receivables HTTP: owner A/B, restricted A, B/unknown denied, revoked assignment/right, exact currencies, checkpoint refused PASS");
  const codes=["ERP_RETAIL_POS_READ","ERP_MOBILE_MONEY_READ","ERP_TELCO_READ"];
  const read=async(siteId,toolCodes,currencyCode="CDF")=>{
   const reply=await owner.request.post(base+"/api/chat/v2?operation=research-private",{headers,data:{scope:"enterprise",messageId:message.id,privateOnly:true,steps:toolCodes.map(toolCode=>({toolCode,filters:{siteId,periodDays:7,currencyCode}}))}});
   expect(reply.status(),await reply.text()).toBe(200);
   const result=await reply.json();expect(result.status).toBe("completed");expect(result.steps.length).toBe(toolCodes.length);
   for(const step of result.steps){expect(step.status).toBe("success");expect(step.auditId).toBeTruthy();expect(step.evidence.data.siteId).toBe(siteId);expect(step.evidence.data.currencyCode).toBe(currencyCode);expect(step.evidence.data).not.toHaveProperty("items");}
   expect(JSON.stringify(result)).not.toMatch(/QA-PRIVATE-PHONE|QA-PRIVATE-OFFER|PRIVATE-REFERENCE/);
   return result.steps.map(step=>step.evidence.data);
  };
  const result=await read(sites[0].id,codes);
  expect(result[0].totalsByCurrency).toEqual([{currencyCode:"CDF",_sum:{grandTotal:"0.300003"},_count:{_all:2}}]);
  expect(result[1].totalsByCurrency[0]._sum.principalAmount).toBe("0.300003");
  expect(result[1].totalsByCurrency[0]._count._all).toBe(2);
  expect(result[2].totalsByCurrency[0]._sum.saleAmount).toBe("0.300003");
  expect(result[2].totalsByCurrency[0]._count._all).toBe(2);
  const [closeA]=await read(sites[0].id,["ERP_RETAIL_CLOSE_READ"]);
  expect(closeA.total).toBe(3);
  expect(closeA.approvedDiscrepancies).toEqual([{currencyCode:"CDF",accountType:"CASH",metric:"SHORTAGE",amount:"0.300003",lineCount:2}]);
  const resultB=await read(sites[1].id,codes);
  expect(resultB[0].totalsByCurrency[0]._sum.grandTotal).toBe("99");
  expect(resultB[1].totalsByCurrency[0]._sum.principalAmount).toBe("99");
  expect(resultB[2].totalsByCurrency[0]._sum.saleAmount).toBe("99");
  const [closeB]=await read(sites[1].id,["ERP_RETAIL_CLOSE_READ"]);
  expect(closeB.approvedDiscrepancies[0].amount).toBe("99");
  const usd=await read(sites[0].id,codes,"USD");expect(usd[0].totalsByCurrency[0]._sum.grandTotal).toBe("2.000003");expect(usd[1].totalsByCurrency[0]._sum.principalAmount).toBe("2.000003");expect(usd[2].totalsByCurrency[0]._sum.saleAmount).toBe("2.000003");
  console.log("QA1258 RETAIL HTTP PASS: four canonical readers, selected A/B, CDF/USD, exact totals, reversed exclusions, private aggregates");
  const password=randomBytes(24).toString("base64url"),salt=randomBytes(16).toString("base64url");
  const passwordHash=["pbkdf2","210000",salt,pbkdf2Sync(password,salt,210000,32,"sha256").toString("base64url")].join(":");
  operatorUser=await db.user.create({data:{email:prefix.toLowerCase()+"@example.test",name:"QA restricted shop operator",passwordHash,role:"CLIENT",status:"ACTIVE",locale:"fr"}});
  const permissions=["enterprise.ai.chat","enterprise.retail.pos.view","enterprise.retail.mobile_money.view","enterprise.retail.telco.view","enterprise.retail.close.view"];
  operatorPosition=await db.enterprisePosition.create({data:{organizationId:org,positionCode:prefix,labelFr:"QA boutique limitée",labelEn:"QA restricted shop",permissionsJson:permissions,isActive:true}});
  await db.organizationMember.create({data:{organizationId:org,userId:operatorUser.id,role:"MEMBER",status:"ACTIVE",positionId:operatorPosition.id,positionCode:operatorPosition.positionCode,joinedAt:new Date()}});
  assignment=await db.enterpriseRetailSiteAssignment.create({data:{organizationId:org,userId:operatorUser.id,siteId:sites[0].id,roleCode:"MANAGER",permissionsJson:["VIEW_SALES","CLOSE_CASH"],isActive:true,createdByUserId:actor.id}});
  const opLogin=await operator.request.post(base+"/api/auth/sign-in",{headers,data:{email:operatorUser.email,password,organizationId:org,next:"/dashboard"}});
  expect(opLogin.ok(),await opLogin.text()).toBeTruthy();
  const opCreated=await operator.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:prefix+" restricted"}});
  expect(opCreated.status(),await opCreated.text()).toBe(201);operatorConversation=(await opCreated.json()).conversation;
  operatorMessage=await db.enterpriseAiMessage.create({data:{organizationId:org,conversationId:operatorConversation.id,role:"assistant",content:"QA restricted shop research"}});
  const opRead=async(siteId,toolCodes)=>operator.request.post(base+"/api/chat/v2?operation=research-private",{headers,data:{scope:"enterprise",messageId:operatorMessage.id,privateOnly:true,steps:toolCodes.map(toolCode=>({toolCode,filters:{siteId,periodDays:7,currencyCode:"CDF"}}))}});
  const positive=await opRead(sites[0].id,codes);expect(positive.status(),await positive.text()).toBe(200);
  const opResult=await positive.json();expect(opResult.status).toBe("completed");
  expect(opResult.steps.map(step=>step.status)).toEqual(["success","success","success"]);
  for(const step of opResult.steps){expect(step.auditId).toBeTruthy();expect(step.evidence.data.siteId).toBe(sites[0].id);expect(step.evidence.data.currencyCode).toBe("CDF");}
  expect(opResult.steps[0].evidence.data.totalsByCurrency).toEqual(result[0].totalsByCurrency);
  expect(opResult.steps[1].evidence.data.totalsByCurrency).toEqual(result[1].totalsByCurrency);
  expect(opResult.steps[2].evidence.data.totalsByCurrency).toEqual(result[2].totalsByCurrency);
  expect(JSON.stringify(opResult)).not.toMatch(/QA-PRIVATE-PHONE|QA-PRIVATE-OFFER|PRIVATE-REFERENCE/);
  const positiveClose=await opRead(sites[0].id,["ERP_RETAIL_CLOSE_READ"]);expect(positiveClose.status(),await positiveClose.text()).toBe(200);
  const opClose=await positiveClose.json();expect(opClose.status).toBe("completed");expect(opClose.steps[0].evidence.data.approvedDiscrepancies).toEqual(closeA.approvedDiscrepancies);
  const deny=async(siteId,toolCodes)=>{const response=await opRead(siteId,toolCodes);expect(response.status(),await response.text()).toBe(403);expect(await response.json()).toEqual({error:"FORBIDDEN"});};
  const allCodes=[...codes,"ERP_RETAIL_CLOSE_READ"];
  for(const code of allCodes)await deny(sites[1].id,[code]);
  await deny(prefix+"-UNKNOWN",["ERP_RETAIL_POS_READ"]);
  await db.enterpriseRetailSiteAssignment.update({where:{id:assignment.id},data:{isActive:false}});
  for(const code of allCodes)await deny(sites[0].id,[code]);
  await db.enterpriseRetailSiteAssignment.update({where:{id:assignment.id},data:{isActive:true}});
  await db.enterprisePosition.update({where:{id:operatorPosition.id},data:{permissionsJson:permissions.filter(permission=>permission!=="enterprise.retail.pos.view")}});
  await deny(sites[0].id,["ERP_RETAIL_POS_READ"]);
  console.log("QA1258 RETAIL restricted HTTP: A success, B denied per reader, unknown site denied, revoked assignment denied per reader, module grant revoked, no private fields.");
 }finally{
  if(recvAssignment)await db.enterpriseRetailSiteAssignment.deleteMany({where:{id:recvAssignment.id,organizationId:org}});
  for(const entry of recvActors){
   if(entry.conversation){await db.aiToolExecution.deleteMany({where:{conversationId:entry.conversation.id,organizationId:org}});await db.enterpriseAiConversation.deleteMany({where:{id:entry.conversation.id,organizationId:org}});}
   if(entry.user){await db.organizationMember.deleteMany({where:{organizationId:org,userId:entry.user.id}});await db.user.update({where:{id:entry.user.id},data:{status:"SUSPENDED"}});}
   await entry.client.close();
  }
  if(recvPosition)await db.enterprisePosition.deleteMany({where:{id:recvPosition.id,organizationId:org}});
  await db.enterpriseRetailInvoiceCheckout.deleteMany({where:{organizationId:org,salesInvoiceId:{in:invoiceIds}}});
  await db.enterpriseReceivable.deleteMany({where:{organizationId:org,salesInvoiceId:{in:invoiceIds}}});
  await db.enterpriseSalesInvoice.deleteMany({where:{organizationId:org,id:{in:invoiceIds}}});
  if(receivableParty)await db.enterpriseBusinessParty.deleteMany({where:{organizationId:org,id:receivableParty.id}});
  await db.enterpriseRetailDailyCloseLine.deleteMany({where:{organizationId:org,dailyCloseId:{in:closes.map(row=>row.id)}}});
  await db.enterpriseRetailDailyClose.deleteMany({where:{organizationId:org,id:{in:closes.map(row=>row.id)}}});
  for(const model of [db.enterpriseRetailSale,db.enterpriseMobileMoneyTransaction,db.enterpriseTelcoTopup])await model.deleteMany({where:{organizationId:org,number:{startsWith:prefix+"-"}}});
  if(message)await db.enterpriseAiMessage.deleteMany({where:{id:message.id,organizationId:org}});
  if(conversation){await db.aiToolExecution.deleteMany({where:{conversationId:conversation.id,organizationId:org}});await db.enterpriseAiConversation.deleteMany({where:{id:conversation.id,organizationId:org}});}
  if(operatorConversation){await db.aiToolExecution.deleteMany({where:{conversationId:operatorConversation.id,organizationId:org}});await db.enterpriseAiConversation.deleteMany({where:{id:operatorConversation.id,organizationId:org}});}
  if(assignment)await db.enterpriseRetailSiteAssignment.deleteMany({where:{id:assignment.id,organizationId:org}});
  if(operatorUser)await db.organizationMember.deleteMany({where:{organizationId:org,userId:operatorUser.id}});
  if(operatorPosition)await db.enterprisePosition.deleteMany({where:{id:operatorPosition.id,organizationId:org}});
  // A unique synthetic login may have audit/session references; do not delete unrelated audit rows.
  if(operatorUser)await db.user.update({where:{id:operatorUser.id},data:{status:"SUSPENDED"}});
  await db.enterpriseFinancialAccount.deleteMany({where:{organizationId:org,id:{in:accounts.map(row=>row.id)}}});
  await db.enterpriseLedgerAccount.deleteMany({where:{organizationId:org,id:{in:ledgers.map(row=>row.id)}}});
  if(chart)await db.enterpriseChartOfAccounts.deleteMany({where:{organizationId:org,id:chart.id}});
  await db.enterpriseWarehouse.deleteMany({where:{organizationId:org,id:{in:warehouses.map(row=>row.id)}}});
  await db.enterpriseSite.deleteMany({where:{organizationId:org,id:{in:sites.map(row=>row.id)}}});
  for(const [moduleCode,prior] of previousModules){
   const where={organizationId_moduleCode:{organizationId:org,moduleCode}};
   if(prior)await db.enterpriseModule.update({where,data:{isEnabled:prior.isEnabled}});else await db.enterpriseModule.deleteMany({where:{organizationId:org,moduleCode}});
  }
  if(previousSector!==undefined)await db.organization.update({where:{id:org},data:{sectorCode:previousSector}});
  await operator.close();await owner.close();await db.$disconnect();
 }
});

test("QA1258 Agent dock keeps the composer reachable with expanded eligible tools", async ({browser})=>{
 const dbUrl=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
 if(!["localhost","127.0.0.1"].includes(dbUrl.hostname)||dbUrl.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org"||!process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test"))throw Error("Isolated synthetic acceptance required");
 test.setTimeout(180000);
 const context=await browser.newContext({viewport:{width:320,height:640}});
 const headers={origin:base,referer:base+"/dashboard"};
 try{
  const login=await context.request.post(base+"/api/auth/sign-in",{headers,data:{email:process.env.E2E_ADMIN_EMAIL,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/dashboard"}});
  expect(login.ok()).toBeTruthy();
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(base+"/enterprise-modules/AI_ASSISTANT");
  const hub=page.getByRole("button",{name:/Ouvrir les actions rapides|Open quick actions/});
  await hub.click();
  await page.getByRole("menuitem",{name:/Mode agent|Agent mode/}).click();
  const dialog=page.getByRole("dialog",{name:/Agent DTSC|DTSC Agent/});
  await expect(dialog).toBeVisible();
  const profile=dialog.locator("[data-agent-intelligence-profile]");
  await expect(profile.locator('option[value="FINANCE"]')).toHaveCount(1);
  await expect(profile).toBeEnabled();
  await profile.selectOption("FINANCE");
  const details=dialog.locator("[data-agent-tool-details]");
  await details.locator("summary").click();
  await expect(details.locator("li").first()).toBeVisible();
  await expect(details).not.toContainText(/FINANCE_[A-Z_]+_READ/);
  const goal=dialog.locator("[data-agent-goal]"),cta=dialog.locator("[data-agent-start]");
  await goal.fill("QA1258 mobile draft, no execution");
  await expect(cta).toBeEnabled();
  for(const width of [320,360,375,390,414,768,1024,1440]){
   await page.setViewportSize({width,height:width<768?640:900});
   await expect.poll(async()=>dialog.evaluate(el=>{
    const panel=el.querySelector("[data-dtsc-dialog-panel]"),scroll=el.querySelector("[data-dtsc-dialog-scroll]"),footer=el.querySelector("[data-agent-footer]"),button=el.querySelector("[data-agent-start]");
    if(!panel||!scroll||!footer||!button)return false;
    const r=button.getBoundingClientRect(),v=window.visualViewport;
    return r.top>=0&&r.bottom<=(v?.height||innerHeight)+1&&r.left>=0&&r.right<=innerWidth+1&&scroll.clientHeight>0&&scroll.contains(el.querySelector("[data-agent-tool-details]"))&&!footer.contains(el.querySelector("[data-agent-tool-details]"))&&panel.scrollWidth<=panel.clientWidth+1;
   })).toBe(true);
   await expect(cta).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("[data-floating-action-hub]")).toHaveAttribute("data-floating-action-hub-visible","true");
  await hub.click();
  await page.getByRole("menuitem",{name:/Mode agent|Agent mode/}).click();
  await expect(dialog.locator("[data-agent-goal]")).toHaveValue("QA1258 mobile draft, no execution");
  await page.keyboard.press("Escape");
  console.log("QA1258 Agent layout: 8 viewport widths, expanded tools, persistent composer and keyboard close/reopen");
  // Use the actual next-themes storage key and verify the applied root class.
  for(const theme of ["dark","light"]){
   await page.evaluate(theme=>localStorage.setItem("theme",theme),theme);
   await page.setViewportSize({width:360,height:640});
   await page.goto(base+"/enterprise-modules/AI_ASSISTANT");
   await expect(page.locator("html")).toHaveClass(new RegExp("(^| )"+theme+"( |$)"));
   await hub.click();await page.getByRole("menuitem",{name:/Mode agent|Agent mode/}).click();
   await expect(dialog).toBeVisible();
   await expect(dialog.locator("[data-agent-intelligence-profile]")).toBeEnabled();
   await dialog.locator("[data-agent-intelligence-profile]").selectOption("FINANCE");
   await dialog.locator("[data-agent-tool-details] summary").click();
   await dialog.locator("[data-agent-goal]").fill("QA theme and reduced viewport");
   await page.setViewportSize({width:360,height:380});
   await expect.poll(async()=>dialog.locator("[data-agent-start]").evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=(window.visualViewport?.height||innerHeight)+1&&r.right<=innerWidth+1;})).toBe(true);
   await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);
   await page.setViewportSize({width:360,height:640});
   await page.goto(base+"/chat");
   await expect(page.locator("html")).toHaveClass(new RegExp("(^| )"+theme+"( |$)"));
   // General AI uses an inline tab. Enterprise AI retains its modal.
   const history=page.getByRole("dialog",{name:"Conversations",exact:true});
   await expect(history).toBeVisible();
   await history.getByRole("button",{name:/Fermer les conversations|Close conversations/i}).click();
   await expect(history).toHaveCount(0);
   const mode=page.locator("[data-chat-mode-switch]");
   await expect(mode).toBeVisible();
   const agentTab=mode.getByRole("button",{name:"Agent"});
   await agentTab.click();
   await expect(agentTab).toHaveAttribute("aria-pressed","true");
   const inline=page.locator("[data-agent-inline]");
   await expect(inline).toBeVisible();
   await expect(inline.locator("[data-agent-intelligence-profile]")).toHaveCount(0);
   await inline.locator("[data-agent-goal]").fill("QA personal agent, no execution");
   await expect(inline.locator("[data-agent-start]")).toBeEnabled();
   for(const width of [320,360,375,390,414,768,1024,1440]){
    await page.setViewportSize({width,height:width<768?640:900});
    await expect.poll(async()=>inline.locator("[data-agent-start]").evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=(window.visualViewport?.height||innerHeight)+1&&r.left>=0&&r.right<=innerWidth+1;})).toBe(true);
   }
   await mode.getByRole("button",{name:/Chat|Discussion/i}).click();
   await expect(inline).toBeHidden();
   await mode.getByRole("button",{name:"Agent"}).click();
   await expect(inline.locator("[data-agent-goal]")).toHaveValue("QA personal agent, no execution");
   await mode.getByRole("button",{name:/Chat|Discussion/i}).click();
   await expect(inline).toBeHidden();
  }
  console.log("QA1258 Agent actual light/dark root classes, reduced-height viewport, both assistants; no external execution.");
 }finally{await context.close();}
});

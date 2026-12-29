import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCollaborationMath } from "../lib/collaboration-math.ts";
import { classifyRiskRead, createRiskReadCoverage, isEnterpriseRiskRead, RISK_READ_PRIORITY, selectRiskReadCodes } from "../lib/ai/agent/operational-risk-plan.ts";
import { parseCollaborationText, parseCollaborationInline, spreadsheetTextToMarkdown, plainCollaborationTableToMarkdown, serializeCollaborationTable, insertCollaborationRichPaste, COLLABORATION_TEXT_LIMIT, newCollaborationDraftHistory, recordCollaborationDraft, stepCollaborationDraft } from "../lib/collaboration-text-format.ts";

const message = "**Objet : relevé**\n\n| Date | Entrée | Sortie | Détail |\n|---|---|---|---|\n|28/11/2026|—|10 USD|Pièces|\n|29/11/2026|—|10 USD|Réparateur|\n\nMerci.";
const blocks = parseCollaborationText(message);
assert.equal(blocks.length, 3);
assert.equal(blocks[1].kind, "table");
assert.deepEqual(blocks[1].header, ["Date", "Entrée", "Sortie", "Détail"]);
assert.equal(blocks[1].rows[1][2], "10 USD");
assert.deepEqual(parseCollaborationText("| A | B |\n|---|---|\n| a |"), [{kind:"text", text:"| A | B |\n|---|---|\n| a |"}]);
assert.deepEqual(parseCollaborationText("Texte\n\n<script>alert(1)</script>"), [{kind:"text", text:"Texte\n\n<script>alert(1)</script>"}]);
assert.deepEqual(parseCollaborationInline("**gras** et *italique* ~~barré~~").map(x=>x.kind), ["strong","text","em","text","strike"]);
assert.deepEqual(parseCollaborationInline("https://example.com/a_b"), [{kind:"text",text:"https://example.com/a_b"}]);
assert.deepEqual(parseCollaborationInline("2 * 3 * 4").map(x=>x.text).join(""), "2 * 3 * 4");
console.log("PASS #1243: conservative text and table parsing; no HTML evaluation.");

assert.equal(spreadsheetTextToMarkdown("Date\tSortie\n28/11/2026\t10 USD"), "| Date | Sortie |\n| --- | --- |\n| 28/11/2026 | 10 USD |");
assert.equal(spreadsheetTextToMarkdown("a\tb\nc"), null);
assert.equal(spreadsheetTextToMarkdown("a\tb\nc|d\te"), "| a | b |\n| --- | --- |\n| c\\|d | e |");
assert.equal(isEnterpriseRiskRead("Identifie les risques opérationnels de l’entreprise"), true);
assert.equal(isEnterpriseRiskRead("Identifie les risques de l’entreprise et envoie un message"), false);
assert.equal(isEnterpriseRiskRead("Explique le risque de crédit"), false);
assert.deepEqual(selectRiskReadCodes([{code:"ERP_INVENTORY_READ",mode:"READ"},{code:"ERP_RETAIL_CLOSE_READ",mode:"READ"},{code:"FINANCE_TREASURY_READ",mode:"MUTATE"},{code:"MCP_BRAVE_SEARCH_WEB",mode:"READ"}]), ["ERP_RETAIL_CLOSE_READ","ERP_INVENTORY_READ"]);
console.log("PASS #1243: bounded TSV conversion and read-only risk selection.");

assert.deepEqual(parseCollaborationText("## Rapport\n- Un\n- Deux\n> Citation\n1. A\n2. B").map(x=>x.kind), ["heading","list","quote","list"]);
assert.deepEqual(parseCollaborationText("```txt\n|A|B|\n|---|---|\n|1|2|\n```"), [{kind:"code",text:"|A|B|\n|---|---|\n|1|2|"}]);
assert.deepEqual(parseCollaborationInline("`**code**`"), [{kind:"code",text:"**code**"}]);
console.log("PASS #1243: semantic blocks and literal fenced code.");

assert.equal(COLLABORATION_TEXT_LIMIT, 4000);
assert.equal(serializeCollaborationTable([["Date", "USD"], ["1/12", "10"]]), "| Date | USD |\n| --- | --- |\n| 1/12 | 10 |");
assert.equal(serializeCollaborationTable([["A", "B"], ["a|b", "c"]]), "| A | B |\n| --- | --- |\n| a\\|b | c |");
assert.equal(serializeCollaborationTable([["A", "B"], ["line\nbreak", "c"]]), null);
assert.equal(serializeCollaborationTable([["A", "B"], ["tab\tinside", "c"]]), null);
assert.equal(serializeCollaborationTable([["A", "B"], ["a".repeat(4000), "c"]]), null);
assert.deepEqual(parseCollaborationText("4. A\n5. B\n9. C"), [{kind:"list",ordered:true,start:4,items:["A","B"]},{kind:"list",ordered:true,start:9,items:["C"]}]);
assert.equal(isEnterpriseRiskRead("Identifie les risques opérationnels sans consulter les données de mon entreprise"), false);
console.log("PASS #1243: bounded table serialization, explicit numbering, risk read opt-out.");

assert.deepEqual(parseCollaborationInline("++souligné++ et ==important==").map(x=>x.kind), ["underline","text","highlight"]);
assert.deepEqual(parseCollaborationInline("x++ et a==b"), [{kind:"text",text:"x++ et a==b"}]);
let history = newCollaborationDraftHistory("A");
history = recordCollaborationDraft(history,"A","**A**");
history = recordCollaborationDraft(history,"**A**","**A** B");
history = stepCollaborationDraft(history,"**A** B","undo");
assert.equal(history.current,"**A**");
history = stepCollaborationDraft(history,"**A**","redo");
assert.equal(history.current,"**A** B");
assert.deepEqual(stepCollaborationDraft(history,"","undo"),newCollaborationDraftHistory(""));
history = stepCollaborationDraft(history,"**A** B","undo");
history = recordCollaborationDraft(history,"**A**","C");
assert.equal(history.future.length,0);
console.log("PASS #1243: inline marks and bounded undo/redo, external reset.");

assert.deepEqual(parseCollaborationInline("[[color:red]]Alerte[[/color]]"), [{kind:"color",color:"red",text:"Alerte"}]);
assert.deepEqual(parseCollaborationInline("[[color:expression()]]A[[/color]]"), [{kind:"text",text:"[[color:expression()]]A[[/color]]"}]);
assert.deepEqual(parseCollaborationInline("**gras** *italique* ++U++ ==S=="), [{kind:"strong",text:"gras"},{kind:"text",text:" "},{kind:"em",text:"italique"},{kind:"text",text:" "},{kind:"underline",text:"U"},{kind:"text",text:" "},{kind:"highlight",text:"S"}]);
console.log("PASS #1243: allowlisted palette and existing formatting.");

assert.deepEqual(parseCollaborationInline("[[math:x^{2}+1]]"),[{kind:"math",text:"x^{2}+1"}]);
assert.equal(parseCollaborationMath("x^{2}+1")?.kind,"row");
assert.equal(parseCollaborationMath("\\frac{1}{2}")?.children[0].kind,"fraction");
assert.equal(parseCollaborationMath("\\sqrt{4}")?.children[0].kind,"root");
assert.equal(parseCollaborationMath("\\href{https://example.test}{x}"),null);
assert.equal(parseCollaborationMath("x^{"),null);
assert.equal(parseCollaborationMath("1".repeat(201)),null);
console.log("PASS #1243: bounded formula AST and malformed/executable syntax rejected.");


// CX1 #1239: coverage derives from Gateway read receipts, not generated prose.
const riskCodes = selectRiskReadCodes([
  {code:"ERP_RETAIL_CLOSE_READ",mode:"READ"}, {code:"ERP_INVENTORY_READ",mode:"READ"},
  {code:"FINANCE_TREASURY_READ",mode:"READ"}, {code:"ERP_RETAIL_POS_READ",mode:"READ"},
  {code:"PHARMACY_LOW_STOCK_READ",mode:"READ"}, {code:"ERP_PROJECTS_READ",mode:"READ"},
  {code:"ERP_TASKS_READ",mode:"MUTATE"},
]);
const available = {ok:true,status:"SUCCESS",result:{toolName:"ERP_RETAIL_CLOSE_READ",status:"AVAILABLE",privatePayload:"DO NOT DISCLOSE"}};
const empty = {ok:true,status:"SUCCESS",result:{toolName:"ERP_INVENTORY_READ",status:"EMPTY"}};
assert.equal(classifyRiskRead(available,"ERP_RETAIL_CLOSE_READ"),"available");
assert.equal(classifyRiskRead(empty,"ERP_INVENTORY_READ"),"empty");
assert.equal(classifyRiskRead(available,"ERP_INVENTORY_READ"),"unqualified");
assert.equal(classifyRiskRead({ok:true,status:"SUCCESS",result:{data:{}}},"PHARMACY_LOW_STOCK_READ"),"unqualified");
assert.equal(classifyRiskRead({ok:false,status:"DENIED"},"FINANCE_TREASURY_READ"),"denied");
assert.equal(classifyRiskRead({ok:false,status:"FAILED",result:{status:"EMPTY"}},"ERP_RETAIL_POS_READ"),"failed");
assert.equal(classifyRiskRead({ok:false,status:"INVALID_OUTPUT"},"ERP_RETAIL_POS_READ"),"failed");
const coverage=createRiskReadCoverage(riskCodes);
coverage.record("ERP_RETAIL_CLOSE_READ",available);
coverage.record("ERP_RETAIL_CLOSE_READ",available);
coverage.record("ERP_INVENTORY_READ",empty);
coverage.record("FINANCE_TREASURY_READ",{ok:false,status:"DENIED"});
coverage.record("FINANCE_TREASURY_READ",{ok:false,status:"FAILED"});
coverage.record("ERP_RETAIL_POS_READ",{ok:false,status:"INVALID_INPUT"});
coverage.record("PHARMACY_LOW_STOCK_READ",{ok:true,status:"SUCCESS",result:{data:{}}});
coverage.record("ERP_TASKS_READ",{ok:true,status:"SUCCESS",result:{toolName:"ERP_TASKS_READ",status:"AVAILABLE"}});
coverage.record("MCP_BRAVE_SEARCH_WEB",{ok:true,status:"SUCCESS"});
for (const locale of ["fr","en"]) {
  const dictionary=JSON.parse(readFileSync(new URL("../locales/"+locale+".json",import.meta.url),"utf8"));
  const translate=key=>key.split(".").reduce((obj,part)=>obj?.[part],dictionary);
  const copy=dictionary.ai.riskCoverage;
  const rendered=coverage.render(translate);
  assert.ok(rendered.includes(copy.heading));
  for (const code of riskCodes) assert.ok(rendered.includes(copy.sources[code]));
  for (const state of ["available","empty","unqualified","denied","failed","notRead"]) assert.ok(rendered.includes(copy.outcomes[state]));
  assert.equal(rendered.split(copy.outcomes.available).length,2,"Repeated successful receipt does not duplicate its status");
  assert.ok(!rendered.includes(copy.sources.ERP_TASKS_READ),"Non-authorized sources must not appear");
  assert.ok(!rendered.includes("DO NOT DISCLOSE") && !rendered.includes("MCP_BRAVE") && !rendered.includes("undefined"));
  assert.ok(createRiskReadCoverage([]).render(translate).includes(copy.noAuthorized));
  // Every source in the allowlist is localized in both locales.
  assert.deepEqual(Object.keys(copy.sources).sort(), [...RISK_READ_PRIORITY].sort());
  for (const code of RISK_READ_PRIORITY) assert.ok(copy.sources[code]);
}
const runtime=readFileSync(new URL("../lib/ai/agent/runtime.ts",import.meta.url),"utf8");
assert.equal((runtime.match(/riskCoverage\?\.record\(toolCode, execution\)/g)||[]).length,2,"Track both planned and model-originated executions");
assert.ok(runtime.includes("createRiskReadCoverage(riskCodes)") && runtime.includes("riskCoverage.render(key => translate(input.locale, key))"));
assert.ok(runtime.includes("await input.onFinished?.({ ...result, content, contextWindowNear: lastContextWindowNear })") && runtime.includes("controller.enqueue(encoder.encode(content))"),"Persist and stream the same coverage");
console.log("PASS #1239: authorized source coverage, distinct outcomes, repeated attempts, FR/EN and shared persistence/streaming.");


// CX1: preserve actual cell values across TSV, Markdown and visual/source edit.
// Escape only literal pipe separators and their preceding backslashes.
const pipeRows = [["A|B","Chemin"],["x|y","C:\\Temp\\"],[String.raw`a\|b`,String.raw`\\server\share`],["||","<script>literal</script>"]];
const escapedTable = serializeCollaborationTable(pipeRows);
assert.ok(escapedTable);
const escapedBlocks = parseCollaborationText(escapedTable);
assert.equal(escapedBlocks.length,1);
assert.equal(escapedBlocks[0].kind,"table");
assert.deepEqual([escapedBlocks[0].header,...escapedBlocks[0].rows],pipeRows);
assert.equal(plainCollaborationTableToMarkdown(escapedTable),escapedTable);
assert.equal(plainCollaborationTableToMarkdown("A\tB\r\nx|y\t10"),"| A | B |\n| --- | --- |\n| x\\|y | 10 |");
assert.equal(plainCollaborationTableToMarkdown("|A|B|\n|---|---|\n|x\\|y|10|"),"| A | B |\n| --- | --- |\n| x\\|y | 10 |");
assert.equal(plainCollaborationTableToMarkdown("before\n|A|B|\n|---|---|\n|x|10|"),null);
assert.equal(plainCollaborationTableToMarkdown("|A|B|\n|---|---|\n|x|10\\|"),null,"Escaped terminal pipe is not a closing separator");
assert.equal(plainCollaborationTableToMarkdown("not a table"),null);
assert.equal(plainCollaborationTableToMarkdown("a\tb\nc"),null);
assert.equal(plainCollaborationTableToMarkdown("x".repeat(8001)),null);
const purePaste=insertCollaborationRichPaste("",0,0,escapedTable);
assert.deepEqual(purePaste,{value:escapedTable,caret:escapedTable.length});
assert.deepEqual(insertCollaborationRichPaste("beforeafter",6,6,"table"),{value:"before\ntable\nafter",caret:13});
assert.deepEqual(insertCollaborationRichPaste("a\nX\nb",2,3,"table"),{value:"a\ntable\nb",caret:7});
assert.equal(insertCollaborationRichPaste("a".repeat(4000),4000,4000,"b"),null);
assert.equal(insertCollaborationRichPaste("a".repeat(3999),0,3999,escapedTable).value,escapedTable);
console.log("PASS #1239: escaped cell separators, literal paths, bounded TSV/Markdown, lossless insertion and overflow refusal.");

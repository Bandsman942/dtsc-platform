import assert from "node:assert/strict";
import { parseCollaborationMath } from "../lib/collaboration-math.ts";
import { isEnterpriseRiskRead, selectRiskReadCodes } from "../lib/ai/agent/operational-risk-plan.ts";
import { parseCollaborationText, parseCollaborationInline, spreadsheetTextToMarkdown, serializeCollaborationTable, COLLABORATION_TEXT_LIMIT, newCollaborationDraftHistory, recordCollaborationDraft, stepCollaborationDraft } from "../lib/collaboration-text-format.ts";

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
assert.equal(spreadsheetTextToMarkdown("a\tb\nc|d\te"), null);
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
assert.equal(serializeCollaborationTable([["A", "B"], ["a|b", "c"]]), null);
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

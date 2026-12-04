import assert from "node:assert/strict";
import { parseCollaborationText, parseCollaborationInline } from "../lib/collaboration-text-format.ts";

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

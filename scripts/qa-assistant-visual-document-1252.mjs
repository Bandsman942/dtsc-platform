import assert from "node:assert/strict";
import {parseVisualDocument,serializeVisualDocument} from "../lib/ai/assistant-visual-document.ts";
for(const doc of ["","# Titre\n\nParagraphe","## Deux\n### Trois\n- Liste\n**Gras**\n*Italique*","Écriture simple\n"]){
 const blocks=parseVisualDocument(doc);assert.ok(blocks);assert.equal(serializeVisualDocument(blocks),doc);
}
for(const doc of ["Une **partie** en gras","<b>HTML</b>","[Lien](https://example.test)","| Colonne |","    code","---","1. Numéro","\x60\x60\x60\ncode\n\x60\x60\x60","a\r\nb",Array(201).fill("a").join("\n")])assert.equal(parseVisualDocument(doc),null);
assert.equal(serializeVisualDocument([{style:"heading2",text:"Titre"}]),"## Titre");
assert.equal(serializeVisualDocument([{style:"paragraph",text:"a\nb"}]),null);
assert.equal(serializeVisualDocument([{style:"paragraph",text:"*unsafe*"}]),null);
console.log("QA #1252 visual blocks: 21 assertions PASS");

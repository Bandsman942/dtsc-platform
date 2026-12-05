import assert from "node:assert/strict";
import fs from "node:fs";
import { parseAssistantWidget, splitAssistantResponse, buildAssistantWidgetInstruction } from "../lib/ai/assistant-rich-response.ts";
const base = {title:"Test",context:"Synthetic test data"};
const samples = [
  {...base,kind:"kpi",items:[{label:"Total",value:"0.0100",unit:"USD"}]},
  {...base,kind:"bar",unit:"CDF",items:[{label:"A",value:"-123.4500"},{label:"B",value:"0"}]},
  {...base,kind:"table",headers:["Date","Montant"],rows:[["2026-12-05","10.00"]]},
  {...base,kind:"timeline",items:[{when:"2026-12-05",label:"Test",detail:"Event"}]},
  {...base,kind:"alert",tone:"warning",detail:"<script>alert(1)</script>"},
];
const fence = (object) => "\x60\x60\x60dtsc-widget\n"+JSON.stringify(object)+"\n\x60\x60\x60";
for (const sample of samples) assert.deepEqual(parseAssistantWidget(JSON.stringify(sample)),sample);
const content = "Intro\n\n"+samples.map(fence).join("\n\n")+"\n\nEnd";
const parts = splitAssistantResponse(content);
assert.deepEqual(parts.filter(part=>part.kind==="widget").map(part=>part.widget),samples);
assert.equal(parts[0].content,"Intro\n");
assert.equal(parts.at(-1).content,"\nEnd");
for (const invalid of [
  {...samples[0],action:"approve"},
  {...samples[1],items:[{label:"A",value:"NaN"}]},
  {...samples[1],items:[{label:"A",value:"1e99"}]},
  {...samples[2],rows:[["one"]]},
  {...samples[2],rows:Array.from({length:51},()=>["a","b"])},
  {...base,kind:"form",endpoint:"/api/finance"},
  {...base,kind:"alert",tone:"success",detail:"Unverified"},
]) {
  assert.equal(parseAssistantWidget(JSON.stringify(invalid)),null);
  assert.deepEqual(splitAssistantResponse(fence(invalid)),[{kind:"markdown",content:fence(invalid)}]);
}
const unfinished = fence(samples[0]).slice(0,-3);
assert.deepEqual(splitAssistantResponse(unfinished),[{kind:"markdown",content:unfinished}]);
const quotedCode = "~~~~markdown\n"+fence(samples[0])+"\n~~~~";
assert.deepEqual(splitAssistantResponse(quotedCode),[{kind:"markdown",content:quotedCode}]);
assert.equal(splitAssistantResponse(Array.from({length:10},()=>fence(samples[0])).join("\n")).filter(p=>p.kind==="widget").length,8);
assert.equal(parseAssistantWidget(" ".repeat(24001)),null);
assert.equal(splitAssistantResponse("x".repeat(200001)).length,1);
assert.match(buildAssistantWidgetInstruction("fr"),/lecture seule/);
assert.match(buildAssistantWidgetInstruction("en"),/read-only/);
for (const path of ["app/api/chat/v2/route.ts","app/api/enterprise/ai/chat/route.ts"]) {
  assert.match(fs.readFileSync(path,"utf8"),/streamFormat === "events-v1" \? instructions \+ "\\n\\n" \+ buildAssistantWidgetInstruction\(locale\)/);
}
const renderer=fs.readFileSync("components/chat/assistant-rich-content.tsx","utf8");
assert.match(renderer,/data-assistant-rich-widget/);
assert.match(renderer,/data-horizontal-rail data-no-group-swipe/);
assert.doesNotMatch(renderer,/dangerouslySetInnerHTML|fetch\(|eval\(/);
for (const locale of ["fr","en"]) assert.equal(Object.keys(JSON.parse(fs.readFileSync("locales/"+locale+".json","utf8")).assistantRich).length,6);
console.log("QA #1244 bounded rich response schemas, inert widgets, fallback and FR/EN: PASS");

import assert from "node:assert/strict";
import fs from "node:fs";
import { parseAssistantWidget, splitAssistantResponse, buildAssistantWidgetInstruction, assistantCalendarDays } from "../lib/ai/assistant-rich-response.ts";
const base = {title:"Test",context:"Synthetic test data"};
const samples = [
  {...base,kind:"kpi",items:[{label:"Total",value:"0.0100",unit:"USD"}]},
  {...base,kind:"bar",unit:"CDF",items:[{label:"A",value:"-123.4500"},{label:"B",value:"0"}]},
  {...base,kind:"table",headers:["Date","Montant"],rows:[["2026-12-05","10.00"]]},
  {...base,kind:"timeline",items:[{when:"2026-12-05",label:"Test",detail:"Event"}]},
  {...base,kind:"alert",tone:"warning",detail:"<script>alert(1)</script>"},
];
const advanced = [
  {...base,kind:"calendar",month:"2028-02",events:[{date:"2028-02-29",label:"Test"}]},
  {...base,kind:"flow",steps:[{label:"First"},{label:"Second"}]},
  {...base,kind:"comparison",options:[{label:"A"},{label:"B"}],criteria:[{label:"Price",values:["12.00 USD","10.000 USD"]}]},
  {...base,kind:"formula",expression:"x^{2}+1"},
  {...base,kind:"preview",label:"Draft",text:"<script>throw 1</script>"},
];
const fence = (object) => "\x60\x60\x60dtsc-widget\n"+JSON.stringify(object)+"\n\x60\x60\x60";
for (const sample of [...samples,...advanced]) assert.deepEqual(parseAssistantWidget(JSON.stringify(sample)),sample);
for (const sample of advanced) assert.deepEqual(splitAssistantResponse(fence(sample)),[{kind:"widget",widget:sample}]);
assert.equal(assistantCalendarDays("2028-02").filter(Boolean).length,29);
assert.equal(assistantCalendarDays("2027-02").filter(Boolean).length,28);
assert.equal(assistantCalendarDays("1900-02").filter(Boolean).length,28);
assert.equal(assistantCalendarDays("2000-02").filter(Boolean).length,29);
assert.equal(assistantCalendarDays("2026-04").filter(Boolean).length,30);
assert.equal(assistantCalendarDays("2026-12").filter(Boolean).length,31);
assert.equal(assistantCalendarDays("2026-12").length % 7,0);
assert.equal(assistantCalendarDays("2026-12").indexOf("2026-12-01"),1);
assert.deepEqual(assistantCalendarDays("2026-13"),[]);
for (const invalid of [
  {...advanced[0],month:"2027-02",events:[{date:"2027-02-29",label:"Invalid"}]},
  {...advanced[0],events:[{date:"2028-03-01",label:"Wrong month"}]},
  {...advanced[0],month:"1900-02",events:[{date:"1900-02-29",label:"Invalid century"}]},
  {...advanced[0],month:"2026-04",events:[{date:"2026-04-31",label:"Invalid day"}]},
  {...advanced[1],steps:[{label:"One only"}]},
  {...advanced[2],criteria:[{label:"Price",values:["One"]}]},
  {...advanced[3],expression:"x".repeat(201)},
  {...advanced[4],text:"x".repeat(8001)},
  {...advanced[4],url:"https://example.test"},
]) assert.equal(parseAssistantWidget(JSON.stringify(invalid)),null);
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
assert.match(renderer,/parseCollaborationMath\(expression\)/);
assert.match(renderer,/aria-pressed=\{active===date\}/);
assert.match(renderer,/data-horizontal-rail data-no-group-swipe/);
assert.doesNotMatch(renderer,/dangerouslySetInnerHTML|fetch\(|eval\(/);
// Preserve every existing label and require both new contextual warnings in both languages.
const assistantRichKeys = ["allEvents","criterion","danger","events","formulaText","generated","historyChoose","historyRead","historyReadError","historyRefresh","historySaved","historyStopped","historyUncertain","info","label","modelContextNear","modelContextNearDetail","noEvents","reusePrompt","showData","thinking","warning"];
for (const locale of ["fr","en"]) {
  const dictionary = JSON.parse(fs.readFileSync("locales/"+locale+".json","utf8")).assistantRich;
  assert.deepEqual(Object.keys(dictionary).sort(), assistantRichKeys, `assistantRich key contract: ${locale}`);
  for (const key of assistantRichKeys) assert.ok(typeof dictionary[key] === "string" && dictionary[key].trim(), `missing translation ${locale}:${key}`);
}
console.log("QA #1244 bounded rich response schemas, inert widgets, fallback and FR/EN: PASS");

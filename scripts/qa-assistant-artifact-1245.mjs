import "./qa-assistant-action-preview-1252.mjs";
import "./qa-assistant-visual-document-1252.mjs";
import "./qa-assistant-private-bi-1252.mjs";
import "./qa-assistant-draft-history-1252.mjs";
import "./qa-assistant-cross-lots-1252.mjs";
import ExcelJS from "exceljs";
import { importArtifactWorkbookXlsx } from "../lib/ai/assistant-artifact-workbook-xlsx.ts";
import assert from "node:assert/strict";
import "./qa-assistant-workbook-preview-1252.mjs";
import "./qa-assistant-workbook-view-1252.mjs";
import "./qa-assistant-workbook-chart-1252.mjs";
import { readFileSync } from "node:fs";
import { artifactReadSchema, artifactSaveSchema, artifactExport, artifactTableCsv, artifactDocxEntries, assertArtifactXmlText, ARTIFACT_CONTENT_LIMIT } from "../lib/ai/assistant-artifact-contract.ts";
import { importArtifactWorkbookCsv, exportArtifactWorkbookCsv } from "../lib/ai/assistant-artifact-workbook-csv.ts";
const base = { scope:"personal", messageId:"msg-1", expectedRevision:0, title:" Rapport ", content:"\u00e9\n<script>not executed</script>\n" };
assert.equal(artifactSaveSchema.parse(base).title,"Rapport");
assert.equal(artifactSaveSchema.parse(base).content,base.content);
for(const invalid of [{...base,organizationId:"foreign"},{...base,scope:"other"},{...base,messageId:"../x"},{...base,expectedRevision:30},{...base,expectedRevision:-1},{...base,content:" "},{...base,content:"x".repeat(ARTIFACT_CONTENT_LIMIT+1)}]) assert.equal(artifactSaveSchema.safeParse(invalid).success,false);
assert.equal(artifactReadSchema.safeParse({scope:"enterprise",messageId:"msg-2",revision:"2"}).success,true);
const version={id:"v",title:"../../Étude",revision:2,createdAt:"2026-12-05T00:00:00Z",content:base.content};
assert.equal(artifactExport(version,"md").text,base.content);
assert.equal(artifactExport(version,"txt").text,base.content);
assert.equal(JSON.parse(artifactExport(version,"json").text).content,base.content);
assert.match(artifactExport(version,"md").filename,/^[a-zA-Z0-9_-]+-v2\.md$/);
const html=artifactExport(version,"html");
assert.ok(html.filename.endsWith("-v2.html")&&html.text.includes("&lt;script&gt;not executed&lt;/script&gt;")&&html.text.includes("default-src"));
assert.doesNotMatch(html.text,/<script>|<iframe|<img/);
assert.equal(artifactTableCsv(["Reference","Amount"],[["000123","12.3400"],['A,"B"',"-0.50"]]),'"Reference","Amount"\r\n"000123","12.3400"\r\n"A,""B""","-0.50"\r\n');
for(const cell of ["=1+1","+SUM(A1)","-cmd"," @SUM(A1)","\t=1","＝1","\u0000"])assert.throws(()=>artifactTableCsv(["Cell"],[[cell]]),/ARTIFACT_CSV_UNSAFE_CELL/);
assert.throws(()=>artifactTableCsv(["A","B"],[["1"]]),/ARTIFACT_CSV_INVALID_TABLE/);
const importedSheet = importArtifactWorkbookCsv('\uFEFFCode;Valeur\r\n00123;"A;B\r\nC ""D"""\r\n10;=1+1\r\n');
assert.deepEqual(importedSheet, [
  [{ kind: "text", value: "Code" }, { kind: "text", value: "Valeur" }],
  [{ kind: "text", value: "00123" }, { kind: "text", value: 'A;B\r\nC "D"' }],
  [{ kind: "text", value: "10" }, { kind: "text", value: "=1+1" }],
]);
assert.deepEqual(importArtifactWorkbookCsv("a,b,\n"), [[{ kind: "text", value: "a" }, { kind: "text", value: "b" }, null]]);
for (const invalid of ['"unclosed', '"closed"followed', "x".repeat(1001), "a,".repeat(26), "a\n".repeat(101)]) {
  assert.throws(() => importArtifactWorkbookCsv(invalid), /WORKBOOK_CSV_/);
}
assert.equal(exportArtifactWorkbookCsv({ name: "A", rows: [
  [{ kind: "number", value: "-1" }, { kind: "formula", expression: "A1+2" }],
  [{ kind: "text", value: " @SUM(A1)" }],
] }), '\uFEFF"-1","\'=A1+2"\r\n"\' @SUM(A1)",""\r\n');
const {artifactGraphicSvg}=await import("../lib/ai/assistant-artifact-contract.ts");
const graph=artifactGraphicSvg(version,{kind:"bar",title:"<script> & total",context:"Synthetic",unit:"CDF",items:[{label:"A",value:"-12.3400"},{label:"B",value:"0"},{label:"C",value:"2.50"}]});
assert.match(graph.text,/&lt;script&gt; &amp; total/);assert.ok(graph.text.includes("-12.3400 · CDF")&&graph.text.includes("2.50 · CDF"));assert.doesNotMatch(graph.text,/<script|<foreignObject|<image|href=|onload=/);
const flow=artifactGraphicSvg(version,{kind:"flow",title:"Workflow",context:"Example",steps:[{label:"Start"},{label:"End",detail:"Detail"}]});
assert.ok(flow.text.includes("1. Start")&&flow.text.includes("2. End")&&flow.text.includes("Detail"));assert.ok(flow.height<12000);
assert.throws(()=>artifactGraphicSvg(version,{kind:"bar",title:"Bad",context:"Example",unit:"CDF",items:[{label:"A",value:"NaN"}]}),/ARTIFACT_GRAPHIC_INVALID/);
const route=readFileSync("lib/ai/assistant-artifact-service.ts","utf8");
assert.match(readFileSync("app/api/chat/v2/route.ts","utf8"),/operation"\) === "artifact"\) return saveAssistantArtifact/);
assert.match(readFileSync("app/api/chat/v2/route.ts","utf8"),/return readAssistantArtifact\(req\)/);
assert.match(route,/readArtifactEvidence/);
for(const token of ["getSession()","requireActiveOrganizationMembership","getEnterpriseAiAccess","isSameOriginRequest(req)","await rateLimit","session.userId","expectedRevision","TransactionIsolationLevel.Serializable","REVISION_CONFLICT","private, no-store","writeAuditLog"]) assert.ok(route.includes(token),token);
assert.doesNotMatch(route,/assistantArtifactVersion\.(update|upsert|delete)/);
const migration=readFileSync("prisma/migrations/20261205210000_assistant_artifact_versions/migration.sql","utf8");
assert.match(migration,/CHECK[\s\S]*personalMessageId[\s\S]*enterpriseMessageId/);
assert.equal((migration.match(/ON DELETE CASCADE/g)||[]).length,2);
for(const path of ["components/chat/chat-workspace-v2.tsx","components/enterprise/enterprise-ai-workspace.tsx"]) assert.match(readFileSync(path,"utf8"),/<AssistantArtifactStudio/);
const fr=JSON.parse(readFileSync("locales/fr.json","utf8")).assistantArtifact, en=JSON.parse(readFileSync("locales/en.json","utf8")).assistantArtifact;
assert.deepEqual(Object.keys(fr).sort(),Object.keys(en).sort());
console.log("QA #1245 artifact validation, exact exports, immutable version and scope wiring PASS (not browser proof)");

const evidence=readFileSync("lib/ai/assistant-artifact-evidence.ts","utf8");
for(const token of ["citationsJson","organizationId: input.organizationId","userId: input.userId",'status: "READY"',"archivedAt: null","input.canReadSensitive","source.sourceVersion === reference.sourceVersion","source.indexVersion === reference.indexVersion","unavailableCount: raw.length - visible.length"]) assert.ok(evidence.includes(token),token);

const docx=artifactDocxEntries({...version,content:"One & two\n\n<script>\t=SUM(A1)\né 日本語"});
assert.deepEqual(docx.map(x=>x.name),["[Content_Types].xml","_rels/.rels","word/document.xml"]);
const documentXml=docx[2].content;
assert.ok(documentXml.includes("One &amp; two")&&documentXml.includes("&lt;script&gt;")&&documentXml.includes("<w:tab/>")&&documentXml.includes("é 日本語"));
assert.doesNotMatch(documentXml,/<script>|<w:instrText|<w:altChunk/);
assert.throws(()=>assertArtifactXmlText("\u0000"));
assert.throws(()=>artifactDocxEntries({...version,content:"Bad\u000b"}));

const formattedDocx=artifactDocxEntries({...version,content:"## Heading\nBefore **bold** and *italic* after\n\x60\x60\x60txt\n**literal**\n\x60\x60\x60\n**unfinished\n\\*escaped*"}).find(x=>x.name==="word/document.xml").content;
assert.match(formattedDocx,/<w:outlineLvl w:val="1"\/>/);
assert.match(formattedDocx,/<w:b\/><\/w:rPr><w:t xml:space="preserve">bold<\/w:t>/);
assert.match(formattedDocx,/<w:i\/><\/w:rPr><w:t xml:space="preserve">italic<\/w:t>/);
assert.ok(formattedDocx.includes("**literal**")&&formattedDocx.includes("**unfinished")&&formattedDocx.includes("\\*escaped*"));
assert.doesNotMatch(formattedDocx,/<w:instrText|<w:altChunk|<script>/);
const nestedDocx=artifactDocxEntries({...version,content:"**outer *inner* text**\n**simple** then ***nested***"}).find(x=>x.name==="word/document.xml").content;
assert.ok(nestedDocx.includes("**outer *inner* text**")&&nestedDocx.includes("**simple** then ***nested***"));


const {renderArtifactPdfBytes}=await import("../lib/reporting/professional-pdf-v2.ts");
const pdf=Buffer.from(renderArtifactPdfBytes({title:"QA PDF",revision:3,content:"Début\n\n"+Array.from({length:120},(_,i)=>"Line "+i).join("\n")+"\nEnd (safe)"})).toString("latin1");
assert.ok(pdf.startsWith("%PDF-1.4")&&pdf.includes("Line 119")&&pdf.includes("End \\(safe\\)")&&pdf.includes("/Count 3"));
assert.throws(()=>renderArtifactPdfBytes({title:"QA",revision:1,content:"日本語"}),/ARTIFACT_PDF_UNSUPPORTED_CHARACTER/);
const studio=readFileSync("components/chat/assistant-artifact-studio.tsx","utf8");
assert.match(studio,/formatSelection/);assert.match(studio,/<CollaborationFormattedText content=\{content\}/);

const {locateAssistantWidgets,replaceArtifactTable}=await import("../lib/ai/assistant-rich-response.ts");
const fence="\x60\x60\x60";
const table={kind:"table",title:"Amounts",context:"Synthetic",headers:["Ref","Amount"],rows:[["000123","12.3400"],["=1+1","-0.50"]]};
const block=fence+"dtsc-widget\n"+JSON.stringify(table)+"\n"+fence;
const input="Prefix\n"+block+"\nBetween\r\n"+block+"\nSuffix";
const located=locateAssistantWidgets(input);assert.equal(located.length,2);
const changed={...table,rows:[["000123","12.3500"],["=1+1","-0.50"]]};
const replaced=replaceArtifactTable(input,located[1],changed);
assert.equal(replaced,"Prefix\n"+block+"\nBetween\r\n"+fence+"dtsc-widget\n"+JSON.stringify(changed)+"\n"+fence+"\nSuffix");
assert.equal(replaceArtifactTable(input,located[1],{...table,rows:[["missing"]]}),null);
assert.equal(replaceArtifactTable(input,located[1],{...table,rows:[["","12"]]}),null);
assert.equal(replaceArtifactTable("Extra\n"+input,located[1],changed),null);
assert.equal(locateAssistantWidgets(fence+"js\n"+block+"\n"+fence).length,0);
const {zipStore}=await import("../lib/reporting/professional-export.ts");
const huge=zipStore([{name:"large.xml",content:"é".repeat(100000)}]);
assert.equal(Buffer.from(huge).readUInt32LE(0),0x04034b50);
assert.equal(Buffer.from(huge).readUInt32LE(18),200000);

const {readArtifactDeck,writeArtifactDeck,artifactPptxEntries}=await import("../lib/ai/assistant-artifact-contract.ts");
const deck={slides:[{title:"État & résultats",lines:["12.3400","<script>literal</script>"]},{title:"Suite",lines:["日本語"]}]};
const source="Original text\n"+block;
const deckContent=writeArtifactDeck(source,deck);
assert.equal(readArtifactDeck(deckContent).prefix,source);
assert.deepEqual(readArtifactDeck(deckContent).deck,deck);
const deck2={slides:[{title:"Updated",lines:["000123"]}]};
assert.equal(readArtifactDeck(writeArtifactDeck(deckContent,deck2)).prefix,source);
assert.equal(writeArtifactDeck(source,{slides:[]}),null);
assert.equal(writeArtifactDeck(source,{slides:[{title:"Bad",lines:["\u0000"]}]}),null);
assert.equal(writeArtifactDeck(source,{slides:Array(21).fill(deck.slides[0])}),null);
const ppt=artifactPptxEntries({...version,content:deckContent});
const byName=new Map(ppt.map(item=>[item.name,item.content]));
assert.ok(byName.get("ppt/presentation.xml").includes('id="257"'));
assert.ok(byName.get("ppt/slides/slide1.xml").includes("État &amp; résultats"));
assert.ok(byName.get("ppt/slides/slide1.xml").includes("&lt;script&gt;literal&lt;/script&gt;"));
assert.ok(byName.get("ppt/slides/slide2.xml").includes("日本語"));
assert.ok(ppt.every(item=>!item.content.includes('TargetMode="External"')));
assert.equal(Buffer.from(zipStore(ppt)).readUInt32LE(0),0x04034b50);
assert.throws(()=>artifactPptxEntries({...version,content:source}));
const suffix = "\n\nAccompanying notes\n" + fence + "dtsc-form\n{}\n" + fence;
const combined = deckContent + suffix;
assert.equal(readArtifactDeck(combined).suffix, suffix);
const contrast = { ...deck, theme: "contrast", slides: [...deck.slides].reverse() };
const editedDeck = writeArtifactDeck(combined, contrast);
assert.equal(readArtifactDeck(editedDeck).prefix, source);
assert.equal(readArtifactDeck(editedDeck).suffix, suffix);
assert.deepEqual(readArtifactDeck(editedDeck).deck, contrast);
assert.equal(writeArtifactDeck(source, { ...deck, theme: "#ABC" }), null);
assert.equal(readArtifactDeck(fence + fence + "md\n" + deckContent + "\n" + fence + fence), null);
assert.equal(writeArtifactDeck(source + "\n" + fence + "md", deck), null);
const contrastSlide = artifactPptxEntries({ ...version, content: editedDeck }).find(item => item.name === "ppt/slides/slide1.xml").content;
assert.ok(contrastSlide.includes('<a:srgbClr val="132541"'));
assert.ok(contrastSlide.includes(deck.slides[1].lines[0]));

const {artifactShareSchema,artifactShareText}=await import("../lib/ai/assistant-artifact-contract.ts");
const share={scope:"enterprise",messageId:"msg-1",revision:2,memberIds:["user-1","user-2"],confirmed:true};
assert.equal(artifactShareSchema.safeParse(share).success,true);
for(const invalid of [{...share,confirmed:false},{...share,memberIds:["user-1","user-1"]},{...share,content:"forged"},{...share,organizationId:"foreign"},{...share,revision:0}])assert.equal(artifactShareSchema.safeParse(invalid).success,false);
assert.equal(artifactShareText(version),version.title+" · v2\n\n"+version.content);
const messageRoute=readFileSync("app/api/collaborators/groups/[id]/messages/route.ts","utf8");
for(const token of ["authorizeArtifactShare(session,id,artifactShare)","checkArtifactShare(tx,session,id,artifactShare)","TransactionIsolationLevel.Serializable","!artifactShare && !isPoll && containsCollaborationMentionAll","message.artifact.share"])assert.ok(messageRoute.includes(token),token);
for(const token of ['visibility:"PRIVATE"','groupType:{in:["GROUP","PROJECT","DIRECT"]}','removedAt:null','artifactShareText(version)','input.memberIds','sourceWhere(scope,messageId,organizationId)'])assert.ok(route.includes(token),token);

const {editArtifactWidget,appendArtifactWidget}=await import("../lib/ai/assistant-rich-response.ts");
const bar={kind:"bar",title:"Chart",context:"Synthetic",unit:"CDF",items:[{label:"A",value:"-12.3400"}]};
const added=appendArtifactWidget("Original",JSON.stringify(bar));assert.ok(added.startsWith("Original\n\n"));const loc=locateAssistantWidgets(added)[0];assert.deepEqual(loc.widget,bar);
const modified=editArtifactWidget(added,loc,JSON.stringify({...bar,items:[{label:"A",value:"-12.3500"}]}));assert.ok(modified.includes("-12.3500"));assert.ok(added.includes("-12.3400"));
assert.equal(editArtifactWidget(added,loc,JSON.stringify(table)),null);assert.equal(editArtifactWidget(added,loc,JSON.stringify({...bar,items:[{label:"A",value:"NaN"}]})),null);assert.equal(editArtifactWidget("Extra\n"+added,loc,JSON.stringify(bar)),null);
assert.equal(appendArtifactWidget(fence+"js\n",JSON.stringify(bar)),null);assert.equal(appendArtifactWidget(Array(8).fill(block).join("\n"),JSON.stringify(bar)),null);

const {artifactFormSchema,artifactFormComplete,locateArtifactForms,writeArtifactForm}=await import("../lib/ai/assistant-artifact-form.ts");
const privateForm={title:"Checklist",description:"Synthetic",fields:[{id:"f1",label:"Ready?",kind:"boolean",required:true,options:[],answer:""}]};
assert.equal(artifactFormSchema.safeParse(privateForm).success,true);assert.equal(artifactFormComplete(privateForm),false);
const formContent=writeArtifactForm("Original",null,privateForm);assert.ok(formContent.startsWith("Original\n\n"));const locatedForm=locateArtifactForms(formContent)[0];assert.deepEqual(locatedForm.form,privateForm);
const filledForm={...privateForm,fields:[{...privateForm.fields[0],answer:"no"}]};assert.equal(artifactFormComplete(filledForm),true);
assert.ok(writeArtifactForm(formContent,locatedForm,filledForm).includes('"answer":"no"'));assert.equal(writeArtifactForm("Other\n"+formContent,locatedForm,filledForm),null);
assert.equal(writeArtifactForm(fence+"js\n",null,privateForm),null);
assert.equal(artifactFormSchema.safeParse({...privateForm,fields:[{...privateForm.fields[0],answer:"maybe"}]}).success,false);
assert.equal(artifactFormSchema.safeParse({...privateForm,fields:[{...privateForm.fields[0],kind:"choice",options:["A","A"],answer:"A"}]}).success,false);
assert.equal(artifactFormSchema.safeParse({...privateForm,fields:[privateForm.fields[0],privateForm.fields[0]]}).success,false);

const {parseCollaborationPoll,pollGroupAllowed,pollVoteSchema}=await import("../lib/collaboration-poll.ts");
const pollFixture={question:"Choose a time",options:["Morning","Evening"]};
assert.deepEqual(parseCollaborationPoll(JSON.stringify(pollFixture)),pollFixture);
assert.equal(parseCollaborationPoll(JSON.stringify({...pollFixture,options:["Same","same"]})),null);
assert.equal(parseCollaborationPoll(JSON.stringify({...pollFixture,organizationId:"foreign"})),null);
assert.equal(pollVoteSchema.safeParse({option:0}).success,true);
assert.equal(pollVoteSchema.safeParse({option:null}).success,true);
assert.equal(pollVoteSchema.safeParse({option:8}).success,false);
assert.equal(pollVoteSchema.safeParse({option:0,memberId:"other"}).success,false);
assert.equal(pollGroupAllowed({visibility:"PRIVATE",groupType:"PROJECT",status:"ACTIVE"}),true);
assert.equal(pollGroupAllowed({visibility:"PRIVATE",groupType:"DIRECT",status:"ACTIVE"}),false);
assert.equal(pollGroupAllowed({visibility:"PUBLIC",groupType:"PROJECT",status:"ACTIVE"}),false);

const pollService=readFileSync("lib/collaboration-poll-service.ts","utf8");
const pollMessageRoute=readFileSync("app/api/collaborators/messages/[id]/route.ts","utf8");
const pollClient=readFileSync("components/collaborators/collaboration-poll.tsx","utf8");
for(const token of ["assertGroupMemberForSession","isSameOriginRequest","requireActiveOrganizationMembership","TransactionIsolationLevel.Serializable","collaborationPollVote.upsert","collaborationPollVote.deleteMany"])assert.ok(pollService.includes(token),token);
for(const token of ["readCollaborationPoll(req, params)","mutateCollaborationPoll(req, params)",'searchParams.get("operation") !== "poll"',"export async function PATCH","export async function DELETE"])assert.ok(pollMessageRoute.includes(token),token);
assert.ok(pollClient.includes('"?operation=poll"'));

const pollWorkspace=readFileSync("components/collaborators/collaborators-conversation-workspace.tsx","utf8");
assert.ok(pollWorkspace.includes('key:"create-poll"'));
assert.ok(pollWorkspace.includes("pollGroupId===activeGroup.id"));
const composerStart=pollWorkspace.indexOf("<VoiceConversationComposer");
const composerEnd=pollWorkspace.indexOf('className="relative" />',composerStart);
assert.ok(composerStart>=0&&composerEnd>composerStart);
assert.ok(!pollWorkspace.slice(composerStart,composerEnd).includes("CollaborationPollComposer"));

const { exportArtifactFormAnswers } = await import("../lib/ai/assistant-artifact-form.ts");
const inputForm = {
  ...privateForm,
  fields: [
    { id: "f1", label: "Exact", kind: "number", required: true, options: [], answer: "9007199254740992.000001" },
    { id: "f2", label: "Day", kind: "date", required: true, options: [], answer: "2028-02-29" },
    { id: "f3", label: "Rating", kind: "rating", required: false, options: [], answer: "" },
  ],
};
assert.equal(artifactFormComplete(inputForm), true);
for (const [index, answer] of [[0, "1e3"], [0, "1.0000001"], [1, "2026-02-29"], [2, "6"]]) {
  const invalid = { ...inputForm, fields: inputForm.fields.map((field, i) => i === index ? { ...field, answer } : field) };
  assert.equal(artifactFormSchema.safeParse(invalid).success, false, answer);
}
const answeredContent = writeArtifactForm(editedDeck, null, inputForm);
const answers = JSON.parse(exportArtifactFormAnswers({ ...version, content: answeredContent }));
assert.equal(answers.revision, version.revision);
assert.deepEqual(answers.forms[0].fields.map(field => field.answer), ["9007199254740992.000001", "2028-02-29", null]);
assert.equal(readArtifactDeck(answeredContent).deck.theme, "contrast");
console.log("Studio #1246: private form inputs, saved responses and coexistence with presentations PASS.");

const { renderArtifactPresentationPdfBytes } = await import("../lib/reporting/professional-pdf-v2.ts");
const { ARTIFACT_PRESENTATION_THEMES } = await import("../lib/ai/assistant-artifact-contract.ts");
const contrastTheme = ARTIFACT_PRESENTATION_THEMES.contrast;
const printableDeck = { theme: "contrast", slides: [{ title: "Slide A", lines: ["Exact 8.2500 (CDF)"] }, { title: "Slide B", lines: ["Résumé"] }] };
const slidePdf = Buffer.from(renderArtifactPresentationPdfBytes(printableDeck.slides, version.revision, contrastTheme)).toString("latin1");
assert.ok(slidePdf.startsWith("%PDF-1.4"));
assert.ok(slidePdf.includes("/Count 2"));
assert.ok(slidePdf.includes("/MediaBox [0 0 960 540]"));
assert.ok(slidePdf.includes("Exact 8.2500 \\(CDF\\)"));
assert.ok(slidePdf.indexOf("Slide A") < slidePdf.indexOf("Slide B"));
assert.throws(() => renderArtifactPresentationPdfBytes(contrast.slides, version.revision, contrastTheme), /ARTIFACT_PDF_UNSUPPORTED_CHARACTER/);

const {readArtifactWorkbook,writeArtifactWorkbook,artifactXlsxEntries}=await import("../lib/ai/assistant-artifact-contract.ts");
const n=value=>({kind:"number",value}), txt=value=>({kind:"text",value}), formula=expression=>({kind:"formula",expression});
const workbook={version:1,sheets:[{name:"Données",rows:[[n("0.1"),n("0.2"),formula("A1+B1"),txt("=HYPERLINK(\"bad\")")],[formula("SUM(A1:C1)"),formula("AVERAGE(A1:B1)"),formula("MIN(A1:B1)"),formula("MAX(A1:B1)"),formula("IF(A1>0,B1,0)")]]},{name:"Notes",rows:[[txt("000123"),txt("<script>&")]]}]};
const workbookContent=writeArtifactWorkbook("Source",workbook);
assert.ok(workbookContent);
assert.deepEqual(readArtifactWorkbook(workbookContent).workbook,workbook);
assert.equal(writeArtifactWorkbook(workbookContent,workbook),workbookContent);
const standaloneWorkbook=writeArtifactWorkbook("",workbook);
assert.equal(writeArtifactWorkbook(standaloneWorkbook,workbook),standaloneWorkbook);
assert.equal(writeArtifactWorkbook(workbookContent+"\nEnd",workbook),workbookContent+"\nEnd");
const xlsx=artifactXlsxEntries({...version,content:workbookContent});
assert.equal(xlsx.length,6);
const sheet1=xlsx.find(x=>x.name==="xl/worksheets/sheet1.xml").content;
const sheet2=xlsx.find(x=>x.name==="xl/worksheets/sheet2.xml").content;
assert.ok(sheet1.includes('<f>A1+B1</f>')&&sheet1.includes('<f>SUM(A1:C1)</f>')&&sheet1.includes('<f>IF(A1&gt;0,B1,0)</f>'));
assert.match(sheet1,/t="inlineStr"><is><t xml:space="preserve">=HYPERLINK/);
assert.ok(sheet2.includes("000123")&&sheet2.includes("&lt;script&gt;&amp;"));
assert.doesNotMatch(sheet1,/<f>HYPERLINK|<f>=/);
for(const expression of ["WEBSERVICE(A1)","[file]A1+B1","Notes!A1+B1","C1+A1","Z1+A1","SUM(A1:C1)","SUM(B1:A1)","1+2","A1+B1\n","IF(A1>0,B1,C1)"]){
  const bad={version:1,sheets:[{name:"Test",rows:[[n("1"),n("2"),formula(expression)]]}]};
  assert.equal(writeArtifactWorkbook("",bad),null,expression);
}
for(const bad of [
  {version:1,sheets:[{name:"Test",rows:[[n("1234567890123456")]]}]},
  {version:1,sheets:[{name:"Test",rows:[[n("1\n")]]}]},
  {version:1,sheets:[{name:"Test",rows:[[txt("\u0000")]]}]},
  {version:1,sheets:[{name:"Test",rows:[[n("1")]]},{name:"test",rows:[[n("2")]]}]},
  {version:1,sheets:[{name:"Bad/Name",rows:[[n("1")]]}]},
  {version:1,sheets:[{name:"Test",rows:Array.from({length:100},()=>Array(26).fill(null))}]},
])assert.equal(writeArtifactWorkbook("",bad),null);
assert.throws(()=>artifactXlsxEntries({...version,content:"No workbook"}),/ARTIFACT_WORKBOOK_INVALID/);
console.log("QA #1246 native workbook contract, local formulas and text isolation PASS");

const bulletDocx=artifactDocxEntries({...version,content:"- **First**\n- Second\n\x60\x60\x60txt\n- literal\n\x60\x60\x60"});
const bulletDocument=bulletDocx.find(x=>x.name==="word/document.xml").content;
assert.equal((bulletDocument.match(/<w:numPr>/g)??[]).length,2);
assert.match(bulletDocument,/<w:pPr><w:numPr>.*?<\/w:numPr><w:spacing/);
assert.ok(bulletDocument.includes("- literal"));
assert.ok(bulletDocx.find(x=>x.name==="word/numbering.xml").content.includes('w:val="bullet"'));
assert.ok(bulletDocx.find(x=>x.name==="word/_rels/document.xml.rels").content.includes('Target="numbering.xml"'));
const bulletDeck=writeArtifactDeck("",{slides:[{title:"- Title",lines:["- First","Plain"]}]});
assert.ok(bulletDeck);
const bulletSlide=artifactPptxEntries({...version,content:bulletDeck}).find(x=>x.name==="ppt/slides/slide1.xml").content;
assert.equal((bulletSlide.match(/<a:buChar/g)??[]).length,1);
assert.ok(bulletSlide.includes("<a:t>- Title</a:t>")&&bulletSlide.includes("<a:t>First</a:t>")&&bulletSlide.includes("<a:t>Plain</a:t>"));

const sourceWorkbook = new ExcelJS.Workbook();
const sourceSheet = sourceWorkbook.addWorksheet("Office source");
sourceSheet.getCell("A1").value = 0.0000001;
sourceSheet.getCell("B1").value = { formula: "A1+2" };
sourceWorkbook.addWorksheet("Codes").getCell("A1").value = { text: "0012", hyperlink: "https://example.test" };
const sourceBytes = Uint8Array.from(await sourceWorkbook.xlsx.writeBuffer()).buffer;
const importedSheets = await importArtifactWorkbookXlsx(sourceBytes);
assert.deepEqual(importedSheets.map(sheet => sheet.name), ["Office source", "Codes"]);
assert.deepEqual(importedSheets[0].rows[0], [
  { kind: "number", value: "0.0000001" },
  { kind: "formula", expression: "A1+2" },
]);
assert.deepEqual(importedSheets[1].rows[0][0], { kind: "text", value: "0012" });
await assert.rejects(importArtifactWorkbookXlsx(sourceBytes.slice(0, sourceBytes.byteLength - 17)));
console.log("QA #1246 XLSX import preserves bounded native values, isolates links and rejects truncated archives.");

const boundedForm=(kind,answer,constraints)=>({title:"Bounds",description:"QA",fields:[{id:"f1",label:"Value",kind,required:true,options:[],answer,constraints}]});
assert.equal(artifactFormSchema.safeParse(boundedForm("number","9007199254740992.000001",{minimum:"9007199254740992.000001",maximum:"9007199254740992.000002"})).success,true);
assert.equal(artifactFormSchema.safeParse(boundedForm("number","9007199254740992.000000",{minimum:"9007199254740992.000001"})).success,false);
assert.equal(artifactFormSchema.safeParse(boundedForm("number","-2",{minimum:"-1",maximum:"0"})).success,false);
assert.equal(artifactFormSchema.safeParse(boundedForm("number","",{minimum:"2",maximum:"1"})).success,false);
assert.equal(artifactFormSchema.safeParse(boundedForm("date","2028-02-29",{minimum:"2028-02-01",maximum:"2028-03-01"})).success,true);
assert.equal(artifactFormSchema.safeParse(boundedForm("date","2027-02-28",{minimum:"2027-02-29"})).success,false);
assert.equal(artifactFormSchema.safeParse(boundedForm("text","abc",{maxLength:2})).success,false);
assert.equal(artifactFormSchema.safeParse(boundedForm("boolean","yes",{maximum:"1"})).success,false);
console.log("QA #1252 exact private form constraints: 8 assertions PASS");

await import("./qa-assistant-studio-1258.mjs");

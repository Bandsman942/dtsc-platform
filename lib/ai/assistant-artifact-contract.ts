import { z } from "zod";
import { locateAssistantFences, parseAssistantWidget, type AssistantWidget } from "./assistant-rich-response.ts";

export const ARTIFACT_CONTENT_LIMIT = 100_000;
export const ARTIFACT_VERSION_LIMIT = 30;
export const artifactScope = z.enum(["personal", "enterprise"]);
export type ArtifactScope = z.infer<typeof artifactScope>;
const sourceId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const artifactReadSchema = z.strictObject({
  scope: artifactScope, messageId: sourceId,
  revision: z.coerce.number().int().min(1).max(ARTIFACT_VERSION_LIMIT).optional(),
});
export const artifactSaveSchema = z.strictObject({
  scope: artifactScope, messageId: sourceId,
  expectedRevision: z.number().int().min(0).max(ARTIFACT_VERSION_LIMIT - 1),
  title: z.string().trim().min(1).max(160),
  content: z.string().min(1).max(ARTIFACT_CONTENT_LIMIT).refine(value => Boolean(value.trim())),
});

export type ArtifactVersion = { id: string; revision: number; title: string; content: string; createdAt: string };
export const ASSISTANT_ARTIFACT_ENDPOINT = "/api/chat/v2?operation=artifact";
export type ArtifactEvidenceSource = { title: string; sourceVersion: number; pageNumber: number | null; section: string | null; indexedAt: string | null; status: "current" | "changed" };
export type ArtifactEvidence = { status: "recorded" | "not_recorded"; checkedAt: string; unavailableCount: number; sources: ArtifactEvidenceSource[] };
export type ArtifactSnapshot = {
  original: string; canEdit: boolean; latestRevision: number; baseFingerprint:string; evidence: ArtifactEvidence;
  selected: ArtifactVersion | null; versions: Array<Omit<ArtifactVersion, "content">>;
};

/** Export only a saved snapshot. Never execute/render the content. */
export function artifactExport(version: ArtifactVersion, format: "md" | "txt" | "json" | "html") {
  const basename = version.title.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "document";
  return {
    filename: basename + "-v" + version.revision + "." + format,
    mime: format === "html" ? "text/html;charset=utf-8" : format === "json" ? "application/json;charset=utf-8" : format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    text: format === "html" ? artifactHtml(version) : format === "json" ? JSON.stringify({ title: version.title, revision: version.revision, createdAt: version.createdAt, content: version.content }, null, 2) : version.content,
  };
}


/** XML 1.0 text: reject unsupported controls rather than silently losing them. */
export function assertArtifactXmlText(value:string) {
  for(const char of value) {
    const code=char.codePointAt(0)!;
    if(code===9||code===10||code===13||(code>=32&&code<=0xd7ff)||(code>=0xe000&&code<=0xfffd)||(code>=0x10000&&code<=0x10ffff))continue;
    throw Error("ARTIFACT_XML_INVALID_CHARACTER");
  }
}
function artifactXml(value:string) {
  assertArtifactXmlText(value);
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
}
/** Standalone inert HTML, with escaped source and no active content. */
function artifactHtml(version: ArtifactVersion) {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+artifactXml(version.title)+'</title><style>body{font:16px system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;color:#14243b}header{border-bottom:2px solid #1678a8}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}small{color:#46586b}</style></head><body><header><h1>'+artifactXml(version.title)+'</h1><small>DTSC Platform · v'+version.revision+'</small></header><pre>'+artifactXml(version.content)+'</pre></body></html>';
}
/** Refuse potential spreadsheet formulas instead of silently changing values. */
export function artifactTableCsv(headers: readonly string[], rows: readonly (readonly string[])[]) {
  if(!headers.length||headers.length>10||!rows.length||rows.length>50||rows.some(row=>row.length!==headers.length))throw Error("ARTIFACT_CSV_INVALID_TABLE");
  const field=(value:string)=>{
    if(/[\u0000-\u001f\u007f]/u.test(value)||(/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value)&&!/^-\d+(?:\.\d+)?$/.test(value)))throw Error("ARTIFACT_CSV_UNSAFE_CELL");
    return '"'+value.replace(/"/g,'""')+'"';
  };
  return [headers,...rows].map(row=>row.map(field).join(",")).join("\r\n")+"\r\n";
}

export type ArtifactGraphic = Extract<AssistantWidget,{kind:"bar"|"flow"}>;
/** Fixed SVG vocabulary only; no external resources, markup or executable input.
 * Bar geometry is approximate; labels retain exact supplied decimals and units. */
export function artifactGraphicSvg(version:ArtifactVersion,input:ArtifactGraphic) {
  const widget=parseAssistantWidget(JSON.stringify(input));
  if(!widget||(widget.kind!=="bar"&&widget.kind!=="flow"))throw Error("ARTIFACT_GRAPHIC_INVALID");
  const width=1200,body:string[]=[];
  let y=48;
  const line=(value:string,x=48,size=22,color="#14243b")=>{
    for(const part of value.split(/\r\n|\r|\n/)){
      const chars=Array.from(part);
      const limit=Math.floor((width-x-48)/size);
      for(let offset=0;offset<Math.max(1,chars.length);offset+=limit){
        const text=chars.slice(offset,offset+limit).join("");
        body.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" xml:space="preserve">'+artifactXml(text)+'</text>');y+=size+9;
      }
    }
  };
  line(widget.title,48,30);line(widget.context,48,20);y+=12;
  if(widget.kind==="bar"){
    line(widget.unit,48,20);
    const values=widget.items.map(item=>Number(item.value));
    const min=Math.min(0,...values),max=Math.max(0,...values),span=max-min||1;
    const zero=48+(-min/span)*1104;
    for(const [index,item] of widget.items.entries()){
      line(item.label);line(item.value+" · "+widget.unit,48,18);
      const end=48+((values[index]-min)/span)*1104;
      body.push('<rect x="48" y="'+y+'" width="1104" height="22" rx="5" fill="#e8eef4"/>');
      body.push('<rect x="'+Math.min(zero,end)+'" y="'+y+'" width="'+Math.abs(end-zero)+'" height="22" rx="3" fill="#1678a8"/>');
      body.push('<line x1="'+zero+'" x2="'+zero+'" y1="'+(y-3)+'" y2="'+(y+25)+'" stroke="#14243b" stroke-width="2"/>');y+=56;
    }
  }else{
    for(const [index,step] of widget.steps.entries()){
      line((index+1)+". "+step.label,48,24);
      if(step.detail)line(step.detail,76,20);
      if(index<widget.steps.length-1){body.push('<path d="M60 '+y+' v20 l-7 -7 m7 7 l7 -7" stroke="#1678a8" stroke-width="3" fill="none"/>');y+=42;}
    }
  }
  y+=18;line("DTSC Platform · v"+version.revision,48,18,"#46586b");
  const height=y+24;
  if(height>12000)throw Error("ARTIFACT_GRAPHIC_TOO_LARGE");
  return {width,height,text:'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" font-family="sans-serif"><title>'+artifactXml(widget.title)+'</title><rect width="100%" height="100%" fill="#ffffff"/>'+body.join("")+'</svg>'};
}

/** Native editable Word runs for the Studio's simple Markdown controls.
 * Fenced content and unsupported syntax remain literal; no external relationships,
 * fields, embedded HTML, macros or model-generated XML. */
export function artifactDocxEntries(version:ArtifactVersion, options?: { literalText?: boolean; header?: string }) {
  assertArtifactXmlText(version.title);assertArtifactXmlText(version.content);if(options?.header)assertArtifactXmlText(options.header);
  const run=(value:string,props="")=>'<w:r>'+(props?'<w:rPr>'+props+'</w:rPr>':'')+value.split("\t").map((part,index)=>(index?'<w:tab/>':'')+'<w:t xml:space="preserve">'+artifactXml(part)+'</w:t>').join("")+'</w:r>';
  const paragraph=(runs:string,props="",numbering="")=>'<w:p><w:pPr>'+numbering+'<w:spacing w:after="80"/>'+props+'</w:pPr>'+runs+'</w:p>';
  // Only simple, non-nested emphasis from the existing Studio controls.
  // Preserve escaped markers, inline code, and complex/nested markup literally.
  const inline=(line:string)=>{
    if (/[\\\x60]/.test(line)) return run(line);
    const tokens=/(?<!\*)\*\*([^*\r\n]{1,1024})\*\*(?!\*)|(?<![\w*])\*([^*\r\n]{1,1024})\*(?![\w*])/gu;
    let cursor=0, result="";
    for(const match of line.matchAll(tokens)){
      const index=match.index ?? 0, body=match[1] ?? match[2];
      if(body.trim()!==body||!body)continue;
      const prefix=line.slice(cursor,index);
      if(prefix.includes("*"))return run(line);
      if(prefix)result+=run(prefix);
      result+=run(body,match[1]!==undefined?'<w:b/>':'<w:i/>');
      cursor=index+match[0].length;
    }
    const tail=line.slice(cursor);
    return tail.includes("*")?run(line):result+run(tail);
  };
  let fence:{marker:string;length:number}|null=null;
  let hasBullets=false;
  const body=version.content.split(/\r\n|\r|\n/).map(line=>{
    if(options?.literalText)return paragraph(run(line));
    const marker=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if(fence){
      if(marker&&marker[1][0]===fence.marker&&marker[1].length>=fence.length&&!marker[2].trim())fence=null;
      return paragraph(run(line));
    }
    if(marker){
      fence={marker:marker[1][0],length:marker[1].length};
      return paragraph(run(line));
    }
    const heading=/^(#{1,6})[ \t]+(\S.*)$/.exec(line);
    if(heading&&!/[#*\x60\\]/.test(heading[2])){
      const level=heading[1].length;
      return paragraph(run(heading[2],'<w:b/><w:sz w:val="'+Math.max(24,36-(level-1)*2)+'"/>'),'<w:outlineLvl w:val="'+(level-1)+'"/>');
    }
    const bullet=/^- (\S.*)$/.exec(line);
    if(bullet){hasBullets=true;return paragraph(inline(bullet[1]),"",'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');}
    return paragraph(inline(line));
  }).join("");
  const paragraphs=paragraph(run(version.title,'<w:b/><w:sz w:val="32"/>'))+paragraph(run((options?.header || "DTSC Platform")+" · v"+version.revision))+body;
  const entries=[
    {name:"[Content_Types].xml",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'+(hasBullets?'<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>':'')+'</Types>'},
    {name:"_rels/.rels",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'},
    {name:"word/document.xml",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>'},
  ];
  if(hasBullets){
    entries.push({name:"word/_rels/document.xml.rels",content:rels([["rId1","numbering","numbering.xml"]])});
    entries.push({name:"word/numbering.xml",content:xmlHeader+'<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="720"/></w:tabs><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'});
  }
  return entries;
}


/** Presentation data is a single terminal block of a private artifact draft.
 * Only explicit editor actions create or replace it; no generated markup executes. */
export const ARTIFACT_PRESENTATION_THEMES = {
  classic: { background: "FFFFFF", title: "172B3A", body: "334155", accent: "087EA4" },
  briefing: { background: "E9F8F4", title: "102E29", body: "23433E", accent: "08715C" },
  contrast: { background: "132541", title: "FFFFFF", body: "E2EBFA", accent: "99DFFF" },
} as const;

const deckSchema=z.strictObject({
  theme: z.enum(["classic", "briefing", "contrast"]).optional(),
  branding: z.string().trim().min(1).max(80).refine(v=>!/[\u0000-\u001f\u007f]/.test(v)).optional(),
  slides:z.array(z.strictObject({
  title:z.string().min(1).max(80).refine(v=>!!v.trim()&&!/[\r\n\t]/.test(v)),
  lines:z.array(z.string().min(1).max(100).refine(v=>!!v.trim()&&!/[\r\n\t]/.test(v))).min(1).max(5),
})).min(1).max(20)});
export type ArtifactDeck=z.infer<typeof deckSchema>;
const deckStart="\n\n\x60\x60\x60dtsc-presentation\n",deckEnd="\n\x60\x60\x60";
export function readArtifactDeck(content: string): { prefix: string; suffix: string; deck: ArtifactDeck } | null {
  if (content.length > ARTIFACT_CONTENT_LIMIT) return null;
  const decks = locateAssistantFences(content).filter(fence => fence.info === "dtsc-presentation");
  if (decks.length !== 1) return null;
  const [{ startLine, endLine }] = decks;
  const lines = content.split("\n");
  try {
    const parsed = deckSchema.safeParse(JSON.parse(lines.slice(startLine + 1, endLine).join("\n")));
    if (!parsed.success) return null;
    if(parsed.data.branding)assertArtifactXmlText(parsed.data.branding);
    for (const slide of parsed.data.slides) {
      assertArtifactXmlText(slide.title);
      slide.lines.forEach(assertArtifactXmlText);
    }
    const before = lines.slice(0, startLine).join("\n");
    const prefix = before.endsWith("\n") ? before.slice(0, -1) : before;
    const suffix = endLine < lines.length - 1 ? "\n" + lines.slice(endLine + 1).join("\n") : "";
    return { prefix, suffix, deck: parsed.data };
  } catch {
    return null;
  }
}

export function writeArtifactDeck(content: string, deck: ArtifactDeck): string | null {
  const parsed = deckSchema.safeParse(deck);
  if (!parsed.success || content.length > ARTIFACT_CONTENT_LIMIT) return null;
  const previous = readArtifactDeck(content);
  const next = (previous?.prefix ?? content) + deckStart + JSON.stringify(parsed.data) + deckEnd + (previous?.suffix ?? "");
  return readArtifactDeck(next) ? next : null;
}

const pNs="http://schemas.openxmlformats.org/presentationml/2006/main";
const aNs="http://schemas.openxmlformats.org/drawingml/2006/main";
const rNs="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const namespaces=' xmlns:p="'+pNs+'" xmlns:a="'+aNs+'" xmlns:r="'+rNs+'"';
const rels=(items:Array<[string,string,string]>)=>xmlHeader+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([id,type,target])=>'<Relationship Id="'+id+'" Type="'+rNs+'/'+type+'" Target="'+target+'"/>').join("")+'</Relationships>';
const group='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const colorMap='<p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/>';
const override='<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>';
const solid=(hex:string)=>'<a:solidFill><a:srgbClr val="'+hex+'"/></a:solidFill>';
function slideShape(id:number,name:string,x:number,y:number,w:number,h:number,lines:string[],size:number,color:string,bold=false){
  const paragraphs=lines.map(line=>{
    const bullet=name==="Body"&&/^- \S/.test(line);
    const props=bullet?'<a:pPr marL="342900" indent="-228600"><a:buChar char="•"/></a:pPr>':'<a:pPr marL="0" indent="0"><a:buNone/></a:pPr>';
    return '<a:p>'+props+'<a:r><a:rPr lang="fr-FR" sz="'+size+'" b="'+(bold?1:0)+'">'+solid(color)+'<a:latin typeface="Aptos"/></a:rPr><a:t>'+artifactXml(bullet?line.slice(2):line)+'</a:t></a:r><a:endParaRPr lang="fr-FR" sz="'+size+'"/></a:p>';
  }).join("");
  return '<p:sp><p:nvSpPr><p:cNvPr id="'+id+'" name="'+name+'"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="'+x+'" y="'+y+'"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>'+paragraphs+'</p:txBody></p:sp>';
}
/** Native editable OOXML shapes. Fixed, readable 16:9 layout, no external
 * relationships or active content; source text is escaped. */
export function artifactPptxEntries(version:ArtifactVersion){
  const parsed=readArtifactDeck(version.content);
  if(!parsed)throw Error("ARTIFACT_DECK_INVALID");
  const slides=parsed.deck.slides;
  const theme = ARTIFACT_PRESENTATION_THEMES[parsed.deck.theme ?? "classic"];
  const entries:Array<{name:string;content:string}>=[];
  const push=(name:string,content:string)=>entries.push({name,content});
  const typePrefix="application/vnd.openxmlformats-officedocument.presentationml.";
  const types=[["/ppt/presentation.xml",typePrefix+"presentation.main+xml"],["/ppt/slideMasters/slideMaster1.xml",typePrefix+"slideMaster+xml"],["/ppt/slideLayouts/slideLayout1.xml",typePrefix+"slideLayout+xml"],["/ppt/theme/theme1.xml","application/vnd.openxmlformats-officedocument.theme+xml"],...slides.map((_,i)=>["/ppt/slides/slide"+(i+1)+".xml",typePrefix+"slide+xml"])];
  push("[Content_Types].xml",xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.map(([part,type])=>'<Override PartName="'+part+'" ContentType="'+type+'"/>').join("")+'</Types>');
  push("_rels/.rels",rels([["rId1","officeDocument","ppt/presentation.xml"]]));
  push("ppt/presentation.xml",xmlHeader+'<p:presentation'+namespaces+'><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>'+slides.map((_,i)=>'<p:sldId id="'+(256+i)+'" r:id="rId'+(i+2)+'"/>').join("")+'</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>');
  push("ppt/_rels/presentation.xml.rels",rels([["rId1","slideMaster","slideMasters/slideMaster1.xml"],...slides.map((_,i):[string,string,string]=>["rId"+(i+2),"slide","slides/slide"+(i+1)+".xml"])]));
  push("ppt/slideMasters/slideMaster1.xml",xmlHeader+'<p:sldMaster'+namespaces+'><p:cSld><p:spTree>'+group+'</p:spTree></p:cSld>'+colorMap+'<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>');
  push("ppt/slideMasters/_rels/slideMaster1.xml.rels",rels([["rId1","slideLayout","../slideLayouts/slideLayout1.xml"],["rId2","theme","../theme/theme1.xml"]]));
  push("ppt/slideLayouts/slideLayout1.xml",xmlHeader+'<p:sldLayout'+namespaces+' type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>'+group+'</p:spTree></p:cSld>'+override+'</p:sldLayout>');
  push("ppt/slideLayouts/_rels/slideLayout1.xml.rels",rels([["rId1","slideMaster","../slideMasters/slideMaster1.xml"]]));
  const palette=[["dk1","172B3A"],["lt1","FFFFFF"],["dk2","334155"],["lt2","F1F5F9"],["accent1","087EA4"],["accent2","147D64"],["accent3","B45309"],["accent4","7C3AED"],["accent5","2563EB"],["accent6","BE185D"],["hlink","2563EB"],["folHlink","7C3AED"]];
  const fontSet=(name:string)=>'<a:'+name+'><a:latin typeface="Aptos"/><a:ea typeface=""/><a:cs typeface=""/></a:'+name+'>';
  const themeFill='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  push("ppt/theme/theme1.xml",xmlHeader+'<a:theme xmlns:a="'+aNs+'" name="DTSC"><a:themeElements><a:clrScheme name="DTSC">'+palette.map(([key,value])=>'<a:'+key+'><a:srgbClr val="'+value+'"/></a:'+key+'>').join("")+'</a:clrScheme><a:fontScheme name="DTSC">'+fontSet("majorFont")+fontSet("minorFont")+'</a:fontScheme><a:fmtScheme name="DTSC"><a:fillStyleLst>'+themeFill.repeat(3)+'</a:fillStyleLst><a:lnStyleLst>'+[6350,12700,19050].map(w=>'<a:ln w="'+w+'">'+themeFill+'</a:ln>').join("")+'</a:lnStyleLst><a:effectStyleLst>'+('<a:effectStyle><a:effectLst/></a:effectStyle>').repeat(3)+'</a:effectStyleLst><a:bgFillStyleLst>'+themeFill.repeat(3)+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>');
  slides.forEach((slide,i)=>{
    const name="slide"+(i+1);
    const shapes=slideShape(2,"Title",650000,450000,10892000,1200000,[slide.title],3000,theme.title,true)+slideShape(3,"Body",650000,1850000,10892000,4000000,slide.lines,2200,theme.body)+slideShape(4,"Footer",650000,6200000,10892000,350000,[(parsed.deck.branding??"DTSC Platform")+" · v"+version.revision+" · "+(i+1)+"/"+slides.length],1100,theme.accent);
    push("ppt/slides/"+name+".xml",xmlHeader+'<p:sld'+namespaces+'><p:cSld><p:bg><p:bgPr>'+solid(theme.background)+'<a:effectLst/></p:bgPr></p:bg><p:spTree>'+group+shapes+'</p:spTree></p:cSld>'+override+'</p:sld>');
    push("ppt/slides/_rels/"+name+".xml.rels",rels([["rId1","slideLayout","../slideLayouts/slideLayout1.xml"]]));
  });
  return entries;
}



/** Private, bounded workbook stored in the existing versioned artifact.
 * This is a native XLSX export contract, not a financial calculation engine.
 * Formula cells are explicit, strictly local and acyclic; text never becomes a formula. */
const workbookText=z.string().max(1000);
const workbookNumber=z.string().regex(/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,14})?$/).refine(v=>v.trim()===v&&v.replace(/[-.]/g,"").length<=15);
const workbookCell=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("text"),value:workbookText}),
  z.strictObject({kind:z.literal("number"),value:workbookNumber}),
  z.strictObject({kind:z.literal("formula"),expression:z.string().min(1).max(80)}),
]);
const workbookSheet=z.strictObject({
  name:z.string().min(1).max(31).regex(/^[\p{L}\p{N}_ -]+$/u).refine(v=>v.trim()===v&&!!v),
  rows:z.array(z.array(workbookCell.nullable()).min(1).max(26)).min(1).max(100),
});
export const artifactWorkbookSchema=z.strictObject({version:z.literal(1),sheets:z.array(workbookSheet).min(1).max(8)});
export type ArtifactWorkbook=z.infer<typeof artifactWorkbookSchema>;

// Narrow grammar: no external references, names, strings, ranges across sheets,
// volatile functions, macros, dynamic formulas or forward/circular references.
function workbookFormula(expression:string,rowIndex:number,columnIndex:number,rows:ArtifactWorkbook["sheets"][number]["rows"]) {
  const reference="[A-Z](?:[1-9][0-9]?)|[A-Z]100";
  const ref="(?:"+reference+")";
  const number="-?(?:0|[1-9][0-9]{0,8})(?:\\.[0-9]{1,6})?";
  const operand="(?:"+ref+"|"+number+")";
  const valid=new RegExp("^(?:"+operand+"[+*/-]"+operand+"|(?:SUM|AVERAGE|MIN|MAX)\\("+ref+":"+ref+"\\)|IF\\("+ref+"(?:<=|>=|<>|=|<|>)"+number+","+operand+","+operand+"\\))$");
  if(expression.trim()!==expression||!valid.test(expression))return false;
  const refs=expression.match(/[A-Z](?:100|[1-9][0-9]?)/g)??[];
  if(!refs.length)return false;
  const earlier=(row:number,col:number)=>row>=0&&row<rows.length&&col>=0&&col<rows[row].length&&(row<rowIndex||(row===rowIndex&&col<columnIndex));
  const coordinates=refs.map(v=>({row:Number(v.slice(1))-1,col:v.charCodeAt(0)-65}));
  if(coordinates.some(p=>!earlier(p.row,p.col)))return false;
  if(expression.includes(":")){
    const [first,last]=coordinates;
    if(!first||!last||first.row>last.row||first.col>last.col)return false;
    for(let row=first.row;row<=last.row;row++)for(let col=first.col;col<=last.col;col++)if(!earlier(row,col))return false;
  }
  return true;
}
function validatedWorkbook(input:unknown):ArtifactWorkbook|null{
  const parsed=artifactWorkbookSchema.safeParse(input);
  if(!parsed.success)return null;
  const names=new Set<string>();
  let cells=0;
  try{
    for(const sheet of parsed.data.sheets){
      const key=sheet.name.toUpperCase();
      if(names.has(key)||key==="HISTORY")return null;
      names.add(key);
      assertArtifactXmlText(sheet.name);
      for(const [r,row] of sheet.rows.entries()){
        cells+=row.length;if(cells>2000)return null;
        for(const [c,cell] of row.entries()){
          if(cell?.kind==="text")assertArtifactXmlText(cell.value);
          if(cell?.kind==="formula"&&!workbookFormula(cell.expression,r,c,sheet.rows))return null;
        }
      }
    }
    return parsed.data;
  }catch{return null;}
}
const workbookFence="\x60\x60\x60";
export function readArtifactWorkbook(content:string):{prefix:string;suffix:string;workbook:ArtifactWorkbook}|null{
  if(content.length>ARTIFACT_CONTENT_LIMIT)return null;
  const fences=locateAssistantFences(content).filter(f=>f.info==="dtsc-workbook");
  if(fences.length!==1)return null;
  const [{startLine,endLine}]=fences;
  const lines=content.split("\n");
  try{
    const workbook=validatedWorkbook(JSON.parse(lines.slice(startLine+1,endLine).join("\n")));
    if(!workbook)return null;
    return {prefix:startLine===0?"":lines.slice(0,startLine).join("\n")+"\n",suffix:endLine<lines.length-1?"\n"+lines.slice(endLine+1).join("\n"):"",workbook};
  }catch{return null;}
}
export function writeArtifactWorkbook(content:string,input:ArtifactWorkbook):string|null{
  if(content.length>ARTIFACT_CONTENT_LIMIT)return null;
  const workbook=validatedWorkbook(input);
  if(!workbook)return null;
  const previous=readArtifactWorkbook(content);
  if(!previous&&locateAssistantFences(content).some(f=>f.info==="dtsc-workbook"))return null;
  const prefix=previous?previous.prefix:content?content+"\n\n":"";
  const next=prefix+workbookFence+"dtsc-workbook\n"+JSON.stringify(workbook)+"\n"+workbookFence+(previous?.suffix??"");
  return readArtifactWorkbook(next)?next:null;
}

/** No cached or invented formula values: Excel calculates on open. */
export function artifactXlsxEntries(version:ArtifactVersion){
  const parsed=readArtifactWorkbook(version.content);
  if(!parsed)throw Error("ARTIFACT_WORKBOOK_INVALID");
  const sheets=parsed.workbook.sheets;
  const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const type="application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const entries:Array<{name:string;content:string}>=[
    {name:"[Content_Types].xml",content:xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+type+'sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="'+type+'worksheet+xml"/>').join("")+'</Types>'},
    {name:"_rels/.rels",content:rels([["rId1","officeDocument","xl/workbook.xml"]])},
    {name:"xl/workbook.xml",content:xmlHeader+'<workbook xmlns="'+ns+'" xmlns:r="'+rNs+'"><sheets>'+sheets.map((sheet,i)=>'<sheet name="'+artifactXml(sheet.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets><calcPr calcId="0" calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/></workbook>'},
    {name:"xl/_rels/workbook.xml.rels",content:rels(sheets.map((_,i):[string,string,string]=>["rId"+(i+1),"worksheet","worksheets/sheet"+(i+1)+".xml"]))},
  ];
  sheets.forEach((sheet,i)=>{
    const rows=sheet.rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((cell,c)=>{
      if(!cell)return "";
      const ref=String.fromCharCode(65+c)+(r+1);
      if(cell.kind==="text")return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+artifactXml(cell.value)+'</t></is></c>';
      if(cell.kind==="number")return '<c r="'+ref+'" t="n"><v>'+artifactXml(cell.value)+'</v></c>';
      return '<c r="'+ref+'"><f>'+artifactXml(cell.expression)+'</f></c>';
    }).join("")+'</row>').join("");
    entries.push({name:"xl/worksheets/sheet"+(i+1)+".xml",content:xmlHeader+'<worksheet xmlns="'+ns+'"><sheetData>'+rows+'</sheetData></worksheet>'});
  });
  return entries;
}

export const artifactShareSchema=z.strictObject({
  scope:artifactScope,messageId:sourceId,revision:z.number().int().min(1).max(ARTIFACT_VERSION_LIMIT),
  memberIds:z.array(sourceId).min(1).max(100).refine(ids=>new Set(ids).size===ids.length),
  confirmed:z.literal(true),
});
export type ArtifactShare=z.infer<typeof artifactShareSchema>;
export type ArtifactShareTarget={id:string;name:string;members:Array<{id:string;name:string}>};
export function artifactShareText(version:Pick<ArtifactVersion,"title"|"revision"|"content">){
  return version.title+" · v"+version.revision+"\n\n"+version.content;
}

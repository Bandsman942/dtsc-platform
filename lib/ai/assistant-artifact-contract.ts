import { z } from "zod";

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
  original: string; canEdit: boolean; latestRevision: number; evidence: ArtifactEvidence;
  selected: ArtifactVersion | null; versions: Array<Omit<ArtifactVersion, "content">>;
};

/** Export only a saved snapshot. Never execute/render the content. */
export function artifactExport(version: ArtifactVersion, format: "md" | "txt" | "json") {
  const basename = version.title.normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "document";
  return {
    filename: basename + "-v" + version.revision + "." + format,
    mime: format === "json" ? "application/json;charset=utf-8" : format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    text: format === "json" ? JSON.stringify({ title: version.title, revision: version.revision, createdAt: version.createdAt, content: version.content }, null, 2) : version.content,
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
/** Minimal native Word document; literal editable source, no active fields,
 * embedded HTML, external relationships, macros or model-generated XML. */
export function artifactDocxEntries(version:ArtifactVersion) {
  assertArtifactXmlText(version.title);assertArtifactXmlText(version.content);
  const paragraph=(value:string,bold=false)=>'<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r>'+(bold?'<w:rPr><w:b/><w:sz w:val="32"/></w:rPr>':'')+value.split("\t").map((part,index)=>(index?'<w:tab/>':'')+'<w:t xml:space="preserve">'+artifactXml(part)+'</w:t>').join("")+'</w:r></w:p>';
  const paragraphs=paragraph(version.title,true)+paragraph("DTSC Platform · v"+version.revision)+version.content.split(/\r\n|\r|\n/).map(line=>paragraph(line)).join("");
  return [
    {name:"[Content_Types].xml",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'},
    {name:"_rels/.rels",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'},
    {name:"word/document.xml",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>'},
  ];
}

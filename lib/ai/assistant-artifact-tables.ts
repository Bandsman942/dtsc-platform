import { locateAssistantWidgets, parseAssistantWidget, type AssistantWidget } from "./assistant-rich-response.ts";
export { locateAssistantWidgets } from "./assistant-rich-response.ts";
export type ArtifactTable = Extract<AssistantWidget,{kind:"table"}>;
type Located = ReturnType<typeof locateAssistantWidgets>[number];
/** Change just the selected validated block, preserving other source bytes.
 * Reject stale ranges, wrong shapes and overflowing drafts. */
export function replaceArtifactTable(content:string,original:Located,next:ArtifactTable):string|null {
  if(original.widget.kind!=="table"||next.kind!=="table")return null;
  const current=locateAssistantWidgets(content).find(item=>item.startLine===original.startLine&&item.endLine===original.endLine);
  if(!current||JSON.stringify(current.widget)!==JSON.stringify(original.widget))return null;
  const raw=JSON.stringify(next),validated=parseAssistantWidget(raw);
  if(!validated||validated.kind!=="table"||JSON.stringify(validated)!==raw)return null;
  const lines=content.split("\n"),fence="\x60\x60\x60";
  // Preserve the original newline style at the boundary of the edited block.
  const cr=lines[original.endLine].endsWith("\r")?"\r":"";
  const replacement=[fence+"dtsc-widget"+cr,raw+cr,fence+cr];
  const value=[...lines.slice(0,original.startLine),...replacement,...lines.slice(original.endLine+1)].join("\n");
  return value.length<=100000?value:null;
}

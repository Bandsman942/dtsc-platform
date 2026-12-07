import { z } from "zod";
import type { ArtifactVersion } from "./assistant-artifact-contract.ts";
import { locateAssistantFences } from "./assistant-rich-response.ts";
import { isValidEnterpriseActivityCivilDate } from "../enterprise/enterprise-activity-civil-date.ts";

const line = (max: number) => z.string().min(1).max(max).refine(value => Boolean(value.trim()) && !/[\u0000-\u001f\u007f]/.test(value));
export const ARTIFACT_FORM_KINDS = ["text", "paragraph", "choice", "boolean", "number", "date", "rating"] as const;

const field = z.strictObject({
  id: z.string().regex(/^f[1-9]\d{0,3}$/),
  label: line(120),
  kind: z.enum(ARTIFACT_FORM_KINDS),
  required: z.boolean(),
  options: z.array(line(100)).max(8),
  answer: z.string().max(1000).refine(value => !value.includes("\u0000")),
}).refine(({ kind, options, answer }) => {
  if (kind === "choice") {
    return options.length >= 2 && new Set(options).size === options.length && (!answer || options.includes(answer));
  }
  if (options.length) return false;
  if (!answer) return true;
  switch (kind) {
    case "text": return answer.length <= 250 && !/[\r\n]/.test(answer);
    case "boolean": return answer === "yes" || answer === "no";
    case "number": return /^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,6})?$/.test(answer);
    case "date": return isValidEnterpriseActivityCivilDate(answer);
    case "rating": return /^[1-5]$/.test(answer);
    case "paragraph": return true;
  }
});
export const artifactFormSchema=z.strictObject({title:line(120),description:line(500),fields:z.array(field).min(1).max(12)}).refine(v=>new Set(v.fields.map(f=>f.id)).size===v.fields.length);
export type ArtifactForm=z.infer<typeof artifactFormSchema>;
export type ArtifactFormField=ArtifactForm["fields"][number];
export function parseArtifactForm(raw:string):ArtifactForm|null{
  if(raw.length>24000)return null;
  try{const result=artifactFormSchema.safeParse(JSON.parse(raw));return result.success?result.data:null;}catch{return null;}
}
export function artifactFormComplete(form:ArtifactForm){
  return artifactFormSchema.safeParse(form).success&&form.fields.every(field=>!field.required||!!field.answer.trim());
}
type LocatedForm={form:ArtifactForm;startLine:number;endLine:number};
const fence="\x60\x60\x60";
export function locateArtifactForms(content: string): LocatedForm[] {
  if (content.length > 100_000) return [];
  const lines = content.split("\n");
  return locateAssistantFences(content).flatMap(({ info, startLine, endLine }) => {
    if (info !== "dtsc-form") return [];
    const form = parseArtifactForm(lines.slice(startLine + 1, endLine).join("\n"));
    return form ? [{ form, startLine, endLine }] : [];
  });
}

export function exportArtifactFormAnswers(version: ArtifactVersion) {
  return JSON.stringify({
    title: version.title,
    revision: version.revision,
    savedAt: version.createdAt,
    forms: locateArtifactForms(version.content).map(({ form }) => ({
      title: form.title,
      complete: artifactFormComplete(form),
      fields: form.fields.map(({ id, label, kind, required, answer }) => ({
        id, label, kind, required,
        answer: answer.trim() ? answer : null,
      })),
    })),
  }, null, 2);
}

export function writeArtifactForm(content:string,original:LocatedForm|null,next:ArtifactForm):string|null{
  const raw=JSON.stringify(next);
  if(!parseArtifactForm(raw))return null;
  const forms=locateArtifactForms(content);
  let value:string;
  if(original){
    const current=forms.find(f=>f.startLine===original.startLine&&f.endLine===original.endLine);
    if(!current||JSON.stringify(current.form)!==JSON.stringify(original.form))return null;
    const lines=content.split("\n"),cr=lines[current.endLine].endsWith("\r")?"\r":"";
    value=[...lines.slice(0,current.startLine),fence+"dtsc-form"+cr,raw+cr,fence+cr,...lines.slice(current.endLine+1)].join("\n");
  }else{
    if(forms.length>=4)return null;
    value=content+"\n\n"+fence+"dtsc-form\n"+raw+"\n"+fence;
    const after=locateArtifactForms(value);
    if(after.length!==forms.length+1||JSON.stringify(after.slice(0,-1))!==JSON.stringify(forms))return null;
  }
  return value.length<=100000?value:null;
}

import { z } from "zod";
import type { ArtifactVersion } from "./assistant-artifact-contract.ts";
import { locateAssistantFences } from "./assistant-rich-response.ts";
import { isValidEnterpriseActivityCivilDate } from "../enterprise/enterprise-activity-civil-date.ts";

const line = (max: number) => z.string().min(1).max(max).refine(value => Boolean(value.trim()) && !/[\u0000-\u001f\u007f]/.test(value));
export const ARTIFACT_FORM_KINDS = ["text", "paragraph", "choice", "boolean", "number", "date", "rating", "email", "time", "multiple"] as const;

const decimalPattern=/^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,6})?$/;
// Exact scaled integer; never compare business decimals through Number.
function decimalOrder(value:string){const [whole,fraction=""]=value.replace(/^-/,"").split(".");const scaled=BigInt(whole)*BigInt(1000000)+BigInt(fraction.padEnd(6,"0"));return value.startsWith("-")?-scaled:scaled;}
const constraints=z.strictObject({minimum:z.string().max(24).optional(),maximum:z.string().max(24).optional(),maxLength:z.number().int().min(1).max(1000).optional()});
const civilTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const emailAnswer=z.email().max(254);
/** Multiple selections are stored as a canonical JSON array in the existing answer string. */
export function multipleFormAnswers(answer:string):string[]{
  if(!answer)return [];
  try{const value:unknown=JSON.parse(answer);return Array.isArray(value)&&value.every(v=>typeof v==="string")?value:[];}catch{return [];}
}
export function encodeMultipleFormAnswers(options:readonly string[],selected:readonly string[]){const ordered=options.filter(option=>selected.includes(option));return ordered.length?JSON.stringify(ordered):"";}
export const artifactFormFieldSchema = z.strictObject({
  id: z.string().regex(/^f[1-9]\d{0,3}$/),
  label: line(120),
  kind: z.enum(ARTIFACT_FORM_KINDS),
  help: line(250).optional(),
  required: z.boolean(),
  options: z.array(line(100)).max(8),
  answer: z.string().max(1000).refine(value => !value.includes("\u0000")),
  constraints: constraints.optional(),
}).refine(({ kind, options, answer, constraints }) => {
  if(constraints){
    const {minimum,maximum,maxLength}=constraints;
    if(maxLength!==undefined){if(!["text","paragraph"].includes(kind)||maxLength>(kind==="text"?250:1000)||answer.length>maxLength)return false;}
    if(minimum!==undefined||maximum!==undefined){
      if(kind!=="number"&&kind!=="date"&&kind!=="time")return false;
      const valid=(v:string)=>kind==="number"?decimalPattern.test(v):kind==="time"?civilTime.test(v):isValidEnterpriseActivityCivilDate(v);
      if([minimum,maximum,...(answer?[answer]:[])].some(v=>v!==undefined&&!valid(v)))return false;
      const compare=(a:string,b:string)=>kind==="number"?decimalOrder(a)<decimalOrder(b):a<b;
      if(minimum!==undefined&&maximum!==undefined&&compare(maximum,minimum))return false;
      if(answer&&((minimum!==undefined&&compare(answer,minimum))||(maximum!==undefined&&compare(maximum,answer))))return false;
    }
  }
  if (kind === "choice") {
    return options.length >= 2 && new Set(options).size === options.length && (!answer || options.includes(answer));
  }
  if(kind==="multiple"){
    if(options.length<2||new Set(options).size!==options.length)return false;
    if(!answer)return true;
    const selected=multipleFormAnswers(answer);
    return selected.length>0&&selected.every(v=>options.includes(v))&&new Set(selected).size===selected.length&&encodeMultipleFormAnswers(options,selected)===answer;
  }
  if (options.length) return false;
  if (!answer) return true;
  switch (kind) {
    case "text": return answer.length <= 250 && !/[\r\n]/.test(answer);
    case "boolean": return answer === "yes" || answer === "no";
    case "number": return /^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,6})?$/.test(answer);
    case "date": return isValidEnterpriseActivityCivilDate(answer);
    case "rating": return /^[1-5]$/.test(answer);
    case "email": return emailAnswer.safeParse(answer).success;
    case "time": return civilTime.test(answer);
    case "paragraph": return true;
  }
});
export const artifactFormSchema=z.strictObject({title:line(120),description:line(500),fields:z.array(artifactFormFieldSchema).min(1).max(12)}).refine(v=>new Set(v.fields.map(f=>f.id)).size===v.fields.length);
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
      fields: form.fields.map(({ id, label, kind, required, answer, constraints, help, options }) => ({
        id, label, kind, required, ...(help?{help}:{}), ...(constraints?{constraints}:{}), ...(kind==="multiple"?{options,selections:multipleFormAnswers(answer)}:{}),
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

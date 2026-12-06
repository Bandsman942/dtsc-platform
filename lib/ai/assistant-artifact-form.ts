import {z} from "zod";
const line=(max:number)=>z.string().min(1).max(max).refine(v=>!!v.trim()&&!/[\u0000-\u001f\u007f]/.test(v));
const field=z.strictObject({
  id:z.string().regex(/^f[1-9]\d{0,3}$/),label:line(120),
  kind:z.enum(["text","paragraph","choice","boolean"]),required:z.boolean(),
  options:z.array(line(100)).max(8),answer:z.string().max(1000).refine(v=>!v.includes("\u0000")),
}).refine(v=>v.kind==="choice"?v.options.length>=2&&new Set(v.options).size===v.options.length&&(v.answer===""||v.options.includes(v.answer)):v.options.length===0&&(v.kind==="boolean"?["","yes","no"].includes(v.answer):v.kind==="text"?v.answer.length<=250&&!/[\r\n]/.test(v.answer):true));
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
export function locateArtifactForms(content:string):LocatedForm[]{
  if(content.length>100000)return [];
  const lines=content.split("\n"),forms:LocatedForm[]=[];
  let open:{marker:string;info:string;index:number}|null=null;
  for(let i=0;i<lines.length;i++){
    const match=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(lines[i].replace(/\r$/,""));
    if(!match)continue;
    const marker=match[1],info=match[2].trim();
    if(!open){if(marker[0]==="\x60"&&info.includes("\x60"))continue;open={marker,info,index:i};continue;}
    if(marker[0]!==open.marker[0]||marker.length<open.marker.length||info)continue;
    if(open.info==="dtsc-form"){const form=parseArtifactForm(lines.slice(open.index+1,i).join("\n"));if(form)forms.push({form,startLine:open.index,endLine:i});}
    open=null;
  }
  return forms;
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

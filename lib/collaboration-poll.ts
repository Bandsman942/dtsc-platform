import {z} from "zod";
const line=(max:number)=>z.string().trim().min(1).max(max).refine(v=>!/[\u0000-\u001f\u007f]/.test(v));
// Poll text is never interpreted as a mention or executed as markup.
export const collaborationPollSchema=z.strictObject({
  question:line(240),options:z.array(line(100)).min(2).max(8),
}).refine(v=>new Set(v.options.map(o=>o.toLowerCase())).size===v.options.length);
export type CollaborationPoll=z.infer<typeof collaborationPollSchema>;
export const pollVoteSchema=z.strictObject({option:z.number().int().min(0).max(7).nullable()});
export function parseCollaborationPoll(raw:string):CollaborationPoll|null{
  if(raw.length>4000)return null;
  try{const parsed=collaborationPollSchema.safeParse(JSON.parse(raw));return parsed.success?parsed.data:null;}catch{return null;}
}
export function pollGroupAllowed(group:{visibility?:string|null;groupType:string;status:string;archived?:boolean}){
  return group.visibility==="PRIVATE"&&group.status==="ACTIVE"&&!group.archived&&["GROUP","PROJECT","COMPANY","INTERNAL"].includes(group.groupType);
}
export type PollResult={counts:number[];total:number;own:number|null};

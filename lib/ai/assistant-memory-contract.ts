import {z} from "zod";
export const ASSISTANT_MEMORY_ENDPOINT="/api/chat/v2?operation=memory";
export const MEMORY_LIMIT=2000;
export const memoryScope=z.enum(["personal","enterprise"]);
export type MemoryScope=z.infer<typeof memoryScope>;
const version=z.strictObject({id:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),revision:z.number().int().min(1).max(2147483646)});
export const memoryMutation=z.discriminatedUnion("action",[
  z.strictObject({scope:memoryScope,action:z.literal("save"),expected:version.nullable(),content:z.string().min(1).max(MEMORY_LIMIT).refine(v=>!!v.trim()&&!v.includes("\u0000"))}),
  z.strictObject({scope:memoryScope,action:z.literal("delete"),expected:version,confirmed:z.literal(true)}),
]);
export type MemoryNote={id:string;revision:number;content:string;updatedAt:string};
export function memoryContext(scope:MemoryScope,organizationId:string|null){
  if(scope==="enterprise"&&!organizationId)return null;
  return scope+":"+(organizationId?"org:"+organizationId:"global");
}

export const ASSISTANT_SHARED_MEMORY_ENDPOINT="/api/chat/v2?operation=shared-memory";
export const sharedMemoryMutation=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("save"),expected:version.nullable(),content:z.string().min(1).max(MEMORY_LIMIT).refine(v=>!!v.trim()&&!v.includes("\u0000")),confirmed:z.literal(true)}),
  z.strictObject({action:z.literal("delete"),expected:version,confirmed:z.literal(true)}),
]);

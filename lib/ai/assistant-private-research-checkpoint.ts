import { z } from "zod";
import { privateResearchInput } from "./assistant-private-research-contract.ts";
export const privateCheckpointSchema=z.strictObject({
  input:privateResearchInput,
  conversationId:z.string().min(1).max(128),
  turnId:z.uuid(),
  profileCode:z.string().max(128).nullable(),
  checkedAt:z.iso.datetime(),
  entries:z.array(z.strictObject({stampHash:z.string().regex(/^[a-f0-9]{64}$/),argumentsHash:z.string().regex(/^[a-f0-9]{64}$/),auditId:z.uuid().nullable()})).min(1).max(3)
}).refine(v=>v.entries.length===v.input.steps.length);
export const privateCheckpointMessage=z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export type PrivateCheckpoint=z.infer<typeof privateCheckpointSchema>;

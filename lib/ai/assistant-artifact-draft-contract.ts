import {z} from "zod";
import {artifactScope, ARTIFACT_CONTENT_LIMIT, ARTIFACT_VERSION_LIMIT} from "./assistant-artifact-contract.ts";
const messageId=z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
export const draftKeySchema=z.strictObject({scope:artifactScope,messageId});
export const draftWriteSchema=draftKeySchema.extend({baseRevision:z.number().int().min(0).max(ARTIFACT_VERSION_LIMIT),baseFingerprint:z.string().regex(/^[a-f0-9]{64}$/),expectedDraftRevision:z.number().int().min(0).max(2147483646),title:z.string().max(160),content:z.string().max(ARTIFACT_CONTENT_LIMIT)});
export const draftDeleteSchema=draftKeySchema.extend({expectedDraftRevision:z.number().int().min(1).max(2147483646)});
export const ARTIFACT_DRAFT_ENDPOINT="/api/chat/v2?operation=artifact-draft";
export type RecoverableDraft={baseRevision:number;revision:number;title:string;content:string;updatedAt:string;stale:boolean};

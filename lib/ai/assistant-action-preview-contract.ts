import {z} from "zod";
import {enterpriseActionCodes,enterpriseActionInputs} from "@/lib/ai/tools/enterprise-action-contract";
export const ACTION_PREVIEW_ENDPOINT="/api/chat/v2?operation=enterprise-action-preview";
export const actionPreviewInput=z.strictObject({
 messageId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
 toolCode:z.enum(enterpriseActionCodes),
 arguments:z.unknown()
}).superRefine((value,ctx)=>{if(!enterpriseActionInputs[value.toolCode].safeParse(value.arguments).success)ctx.addIssue({code:"custom",path:["arguments"],message:"Invalid action arguments"});});

export const ACTION_APPROVAL_ENDPOINT="/api/chat/v2?operation=enterprise-action-approval";
export const actionApprovalInput=z.strictObject({
 messageId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
 toolCode:z.enum(enterpriseActionCodes),arguments:z.unknown(),
 command:z.enum(["prepare","execute","cancel"]),confirmationId:z.string().uuid().optional(),
}).superRefine((value,ctx)=>{
 if(!enterpriseActionInputs[value.toolCode].safeParse(value.arguments).success)ctx.addIssue({code:"custom",path:["arguments"],message:"Invalid arguments"});
 if((value.command==="prepare")===Boolean(value.confirmationId))ctx.addIssue({code:"custom",path:["confirmationId"],message:"Invalid confirmation binding"});
});

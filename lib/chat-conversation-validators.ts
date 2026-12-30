import { z } from "zod";
import { ASSISTANT_REASONING_EFFORTS, ASSISTANT_RESPONSE_LENGTHS, ASSISTANT_RESPONSE_STYLES } from "@/lib/assistant-conversation-preferences";

export const chatConversationActionSchema = z.object({
  action: z.enum(["update", "configure", "pin", "unpin", "archive", "restore", "select-version"]).default("update"),
  /** With `select-version`: the version of a message to display (lot 8 1/4, #1479). */
  messageId: z.string().trim().min(1).max(160).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  projectName: z.string().trim().max(120).optional().or(z.literal("")),
  projectId: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  modelOverride: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  responseStyle: z.enum(ASSISTANT_RESPONSE_STYLES).optional().nullable(),
  responseLength: z.enum(ASSISTANT_RESPONSE_LENGTHS).optional().nullable(),
  reasoningEffort: z.enum(ASSISTANT_REASONING_EFFORTS).optional(),
  useAccountProfile: z.boolean().optional(),
  useProfessionalProfile: z.boolean().optional(),
  usePersonalActivities: z.boolean().optional(),
  usePersonalMemory: z.boolean().optional(),
  usePersonalAgenda: z.boolean().optional(),
  focusDocumentId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/).nullable().optional(),
  useHistory: z.boolean().optional(),
  useConnectedApps: z.boolean().optional(),
  useCompanyContext: z.boolean().optional(),
  useKnowledge: z.boolean().optional(),
  customInstructions: z.string().trim().max(4_000).optional().nullable().or(z.literal("")),
});

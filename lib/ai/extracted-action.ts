import { z } from "zod";

const extractedActionSchema = z.object({
  action: z.enum(["NONE", "SEND_EMAIL", "CREATE_TICKET"]).catch("NONE"),
  missing: z.array(z.string()).max(10).catch([]),
  subject: z.string().max(500).catch(""),
  message: z.string().max(8000).catch(""),
  priority: z.string().max(20).catch(""),
}).partial();
export type ExtractedAction = z.infer<typeof extractedActionSchema>;

/** The action written by a model, or null. Some models wrap their JSON in a code block despite the instruction. */
export function parseExtractedAction(text: string): ExtractedAction | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return extractedActionSchema.safeParse(JSON.parse(text.slice(start, end + 1))).data ?? null;
  } catch {
    return null;
  }
}

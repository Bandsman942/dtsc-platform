import { z } from "zod";
import { publicPublicationSchema } from "@/lib/validators";

/** Extend the canonical publication validator with optional SEO fields. */
export const publicPublicationEditorSchema = publicPublicationSchema.extend({
  seoTitle: z.string().trim().max(180).optional(),
  seoDescription: z.string().trim().max(500).optional(),
  /** Language of the text. Left as it is when the caller says nothing. */
  locale: z.enum(["fr", "en"]).optional(),
  /** Date of the version the person opened. The save is refused when someone saved in between. */
  expectedUpdatedAt: z.string().datetime().optional(),
});

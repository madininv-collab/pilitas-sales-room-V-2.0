import { z } from "zod";
import { ConciergeActionSchema } from "../tools/schemas";

export const PresentationDecisionSchema = z.object({
  kind: z.literal("presentation"),
  steps: z.array(z.object({
    actions: z.array(ConciergeActionSchema).max(4),
    narration: z.string().trim().min(1).max(1500),
  }).strict()).min(1).max(8),
}).strict();

export const DecisionSchema = z.union([
  PresentationDecisionSchema,
  z.object({ kind: z.literal("action"), action: ConciergeActionSchema, thought: z.string().optional() }).strict(),
  z.object({ kind: z.enum(["reply", "clarification", "unsupported"]), message: z.string().trim().min(1).max(4000) }).strict(),
]);

export type PresentationDecision = z.infer<typeof PresentationDecisionSchema>;

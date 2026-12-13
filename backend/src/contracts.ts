import { z } from "zod";

export const categorySchema = z.enum(["cultivation_guide", "policy", "farm_record"]);
export type Category = z.infer<typeof categorySchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  user_id: z.string().min(1).max(100),
  thread_id: z.string().max(200).nullable().optional(),
});

export const farmerMemoryUpdateSchema = z.object({
  user_id: z.string().min(1).max(100),
  field_id: z.string().trim().min(1).max(100),
  crop: z.string().trim().min(1).max(100),
});

export const userIdQuerySchema = z.object({ user_id: z.string().min(1).max(100) });

export const askRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  thread_id: z.string().max(200).nullable().optional(),
});

export const searchRequestSchema = z.object({
  query: z.string().min(1),
  category: categorySchema.nullable().optional(),
  k: z.number().int().min(1).max(20).default(4),
  rerank: z.boolean().default(true),
});

export const feedbackRequestSchema = z.object({
  trace_id: z.string().min(1).max(100),
  positive: z.boolean(),
  comment: z.string().max(1000).nullable().optional(),
});

export const sourceSchema = z.object({
  id: z.string(),
  source: z.string(),
  page: z.number().int(),
  category: categorySchema,
  text: z.string(),
  rerank_score: z.number().nullable().optional(),
});

export const findingSchema = z.object({ summary: z.string(), data: z.record(z.string(), z.unknown()) });

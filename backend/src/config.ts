import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Load the shared app-level environment file regardless of the directory used to start Express.
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const truthy = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}, z.boolean());

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8000),
  DATABASE_URL: z.string().url(),
  AGRIVIBE_INTERNAL_API_SECRET: z.string().min(32),
  OPENAI_API_KEY: z.string().min(1),
  PINECONE_API_KEY: z.string().min(1),
  CHAT_MODEL: z.string().default("gpt-6.1-terra"),
  JUDGE_MODEL: z.string().default("gpt-6.1-terra"),
  EMBEDDING_MODEL: z.string().default("text-embedding-3-large"),
  EMBEDDING_DIMENSION: z.coerce.number().int().positive().default(3072),
  PINECONE_INDEX: z.string().default("fieldoracle-large-3072"),
  PINECONE_CLOUD: z.string().default("aws"),
  PINECONE_REGION: z.string().default("us-east-1"),
  CHUNK_SIZE: z.coerce.number().int().positive().default(1000),
  CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(150),
  SEARCH_K: z.coerce.number().int().min(1).max(20).default(4),
  RERANKER: z.enum(["pinecone", "none"]).default("pinecone"),
  RERANK_MODEL: z.string().default("bge-reranker-v2-m3"),
  RERANK_CANDIDATES: z.coerce.number().int().min(1).default(20),
  FIELDSAT_URL: z.string().url().default("http://127.0.0.1:8001/mcp"),
  FIELDSAT_PORT: z.coerce.number().int().positive().default(8001),
  FIELDSAT_DEMO: truthy.default(true),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  GUARDRAILS: truthy.default(true),
  MODERATION: truthy.default(true),
  MODERATION_MODEL: z.string().default("omni-moderation-latest"),
  MAX_DOSE_KG_PER_HA: z.coerce.number().positive().default(150),
  MAX_MODEL_CALLS: z.coerce.number().int().positive().default(12),
  MAX_TOOL_CALLS: z.coerce.number().int().positive().default(10),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_BASE_URL: z.string().url().default("https://cloud.langfuse.com"),
  LANGFUSE_ENVIRONMENT: z.string().default("development"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("\n");
  throw new Error(`Invalid backend environment:\n${issues}`);
}

export const config = {
  ...parsed.data,
  judgeModel: parsed.data.JUDGE_MODEL,
  corsOrigins: parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
};

export type AppConfig = typeof config;

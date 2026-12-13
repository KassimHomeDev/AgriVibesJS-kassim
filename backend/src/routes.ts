import { Router } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config } from "./config.js";
import { askRequestSchema, categorySchema, chatRequestSchema, farmerMemoryUpdateSchema, feedbackRequestSchema, searchRequestSchema, userIdQuerySchema } from "./contracts.js";
import { chat } from "./services/chat.js";
import { farmerMemoryService } from "./services/farmer-memory.js";
import { requireProxyIdentity } from "./middleware/proxy-identity.js";
import { answerFromKnowledge, getAskHistory, saveAskHistory } from "./services/knowledge-agent.js";
import { indexPdf, searchKnowledge } from "./services/knowledge.js";
import { getPrismaClient } from "./db/prisma.js";

export const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.use(["/chat", "/memory"], requireProxyIdentity);
router.use("/conversations", requireProxyIdentity);

router.get("/health", (_request, response) => response.json({ status: "ok" }));

router.get("/conversations", async (request, response) => {
  const parsed = userIdQuerySchema.safeParse({ user_id: request.query.user_id });
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const conversations = await getPrismaClient().conversation.findMany({ where: { userId: parsed.data.user_id }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, title: true, updatedAt: true } });
  return response.json({ conversations });
});

router.get("/conversations/:id", async (request, response) => {
  const parsed = userIdQuerySchema.safeParse({ user_id: request.query.user_id });
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const conversation = await getPrismaClient().conversation.findFirst({ where: { id: request.params.id, userId: parsed.data.user_id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!conversation) return response.status(404).json({ detail: "Conversation not found." });
  return response.json({ conversation });
});

router.patch("/conversations/:id", async (request, response) => {
  const parsed = z.object({ user_id: z.string().min(1).max(100), title: z.string().trim().min(1).max(200) }).safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const db = getPrismaClient();
  const result = await db.conversation.updateMany({ where: { id: request.params.id, userId: parsed.data.user_id }, data: { title: parsed.data.title } });
  if (!result.count) return response.status(404).json({ detail: "Conversation not found." });
  return response.json({ updated: true });
});

router.delete("/conversations/:id", async (request, response) => {
  const parsed = userIdQuerySchema.safeParse({ user_id: request.query.user_id });
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const result = await getPrismaClient().conversation.deleteMany({ where: { id: request.params.id, userId: parsed.data.user_id } });
  if (!result.count) return response.status(404).json({ detail: "Conversation not found." });
  return response.json({ deleted: true });
});

router.get("/memory", async (request, response) => {
  const parsed = userIdQuerySchema.safeParse({ user_id: request.query.user_id });
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  return response.json({ memory: await farmerMemoryService.get(parsed.data.user_id) });
});

router.put("/memory", async (request, response) => {
  const parsed = farmerMemoryUpdateSchema.safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const memory = await farmerMemoryService.save(parsed.data.user_id, parsed.data.field_id, parsed.data.crop);
  return response.json({ memory });
});

router.delete("/memory", async (request, response) => {
  const parsed = userIdQuerySchema.safeParse({ user_id: request.query.user_id });
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const deleted = await farmerMemoryService.forget(parsed.data.user_id);
  return response.json({ deleted });
});

router.post("/documents", upload.single("file"), async (request, response) => {
  if (!request.file || !request.file.originalname.toLowerCase().endsWith(".pdf")) {
    return response.status(415).json({ detail: "Only PDF files can be indexed." });
  }
  const parsedCategory = categorySchema.safeParse(request.body.category);
  if (!parsedCategory.success) return response.status(422).json({ detail: "Invalid document category." });
  const result = await indexPdf(request.file.originalname, request.file.buffer, parsedCategory.data);
  return response.status(201).json(result);
});

router.post("/search", async (request, response) => {
  const parsed = searchRequestSchema.safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  return response.json(await searchKnowledge(parsed.data.query, parsed.data.k, parsed.data.category, parsed.data.rerank));
});

router.post("/ask", async (request, response) => {
  const parsed = askRequestSchema.safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  const { question } = parsed.data;
  const threadId = parsed.data.thread_id || randomUUID();
  const result = await answerFromKnowledge(question, getAskHistory(threadId));
  saveAskHistory(threadId, result.history);
  const { history: _history, ...body } = result;
  return response.json({ ...body, thread_id: threadId });
});

router.post("/chat", async (request, response) => {
  const parsed = chatRequestSchema.safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  return response.json(await chat(parsed.data.message, parsed.data.user_id, parsed.data.thread_id));
});

router.post("/feedback", async (request, response) => {
  const parsed = feedbackRequestSchema.safeParse(request.body);
  if (!parsed.success) return response.status(422).json({ detail: parsed.error.flatten() });
  if (!config.LANGFUSE_PUBLIC_KEY || !config.LANGFUSE_SECRET_KEY) {
    return response.status(503).json({ detail: "Feedback needs Langfuse, and the Langfuse keys are not set." });
  }
  const credentials = Buffer.from(`${config.LANGFUSE_PUBLIC_KEY}:${config.LANGFUSE_SECRET_KEY}`).toString("base64");
  const result = await fetch(`${config.LANGFUSE_BASE_URL.replace(/\/$/, "")}/api/public/scores`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      traceId: parsed.data.trace_id,
      name: "user_feedback",
      value: parsed.data.positive ? 1 : 0,
      dataType: "BOOLEAN",
      comment: parsed.data.comment,
    }),
  });
  if (!result.ok) return response.status(502).json({ detail: "Langfuse could not record this feedback." });
  return response.status(204).end();
});

export const routeErrorHandler: import("express").ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof z.ZodError) return response.status(422).json({ detail: error.flatten() });
  const status = typeof error?.status === "number" ? error.status : 500;
  if (status >= 500) console.error("API request failed", error);
  return response.status(status).json({ detail: status >= 500 ? "Internal server error." : error.message });
};

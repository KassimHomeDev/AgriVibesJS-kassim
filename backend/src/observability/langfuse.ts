import { LangfuseClient } from "@langfuse/client";
import { CallbackHandler } from "@langfuse/langchain";
import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { config } from "../config.js";

const enabled = Boolean(config.LANGFUSE_PUBLIC_KEY && config.LANGFUSE_SECRET_KEY);
const phonePattern = /(?:\+94|0)[\s-]?7\d(?:[\s-]?\d){7}/g;

export function redactSensitiveText(value: string | null | undefined): string | null | undefined {
  return value?.replace(phonePattern, "[REDACTED_PHONE]");
}

export type ChatTraceResult = {
  answer: string;
  tools_called?: string[];
  guardrails?: string[];
};

/**
 * Wrap one chat turn in a trace and let LangChain's callback integration record
 * the agent loop, model generations, token usage, and tool calls as child spans.
 * The agent still runs normally if tracing is unconfigured or unavailable.
 */
export async function traceChatTurn<T extends ChatTraceResult>(input: {
  userId: string;
  threadId: string;
  question: string;
  run: (handler?: CallbackHandler) => Promise<T>;
}): Promise<{ result: T; traceId: string | null }> {
  if (!enabled) return { result: await input.run(), traceId: null };

  let result: T | undefined;
  let runStarted = false;
  try {
    const handler = new CallbackHandler({
      userId: input.userId,
      sessionId: input.threadId,
      tags: ["agrivibe", "chat"],
      traceMetadata: { feature: "chat" },
    });

    const traceId = await propagateAttributes({
      userId: input.userId,
      sessionId: input.threadId,
      tags: ["agrivibe", "chat"],
      traceName: "agrivibe-chat-turn",
      environment: config.LANGFUSE_ENVIRONMENT,
    }, async () => startActiveObservation("chat-response", async (root) => {
      root.update({
        input: { question: redactSensitiveText(input.question) },
        metadata: { feature: "chat" },
      });
      runStarted = true;
      result = await input.run(handler);
      root.update({
        output: redactSensitiveText(result.answer),
        metadata: {
          tools_called: result.tools_called ?? [],
          guardrails: result.guardrails ?? [],
        },
      });
      return root.traceId;
    }));

    return { result: result!, traceId };
  } catch (error) {
    if (runStarted && !result) throw error;
    // Do not log request content or let a telemetry failure fail a farmer's chat.
    console.warn("Langfuse tracing failed for a chat turn; continuing without trace metadata.");
    if (result) return { result, traceId: null };
    return { result: await input.run(), traceId: null };
  }
}

export async function recordModerationTrace(input: {
  userId: string;
  threadId: string;
  question: string;
  answer: string;
}): Promise<string | null> {
  if (!enabled) return null;
  try {
    return await propagateAttributes({
      userId: input.userId,
      sessionId: input.threadId,
      tags: ["agrivibe", "chat", "guardrail"],
      traceName: "agrivibe-chat-turn",
      environment: config.LANGFUSE_ENVIRONMENT,
    }, async () => startActiveObservation("chat-response", async (root) => {
      root.update({
        input: { question: redactSensitiveText(input.question) },
        output: redactSensitiveText(input.answer),
        metadata: { feature: "chat", guardrails: ["input_flagged"] },
      });
      return root.traceId;
    }));
  } catch {
    console.warn("Langfuse could not record a moderation event.");
    return null;
  }
}

export const langfuseClient = enabled
  ? new LangfuseClient({
      publicKey: config.LANGFUSE_PUBLIC_KEY,
      secretKey: config.LANGFUSE_SECRET_KEY,
      baseUrl: config.LANGFUSE_BASE_URL,
    })
  : null;

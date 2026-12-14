import { randomUUID } from "node:crypto";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { chatModel } from "../ai/model.js";
import { config } from "../config.js";
import { advisoryPrompt, orchestratorPrompt } from "../agents/prompts.js";
import { answerFromKnowledge } from "./knowledge-agent.js";
import { farmerMemoryService, type FarmerMemory } from "./farmer-memory.js";
import { getFieldSatTool, parseFieldSatResult } from "../fieldsat/client.js";
import { getPrismaClient } from "../db/prisma.js";
import { Prisma } from "@prisma/client";
import { recordModerationTrace, traceChatTurn } from "../observability/langfuse.js";

type Requirements = { field_id: string; crop: string; problem: string; timeframe: string };
type Finding = { summary: string; data: Record<string, unknown> };
type ThreadState = { userId: string; messages: BaseMessage[]; requirements?: Requirements };
const threads = new Map<string, ThreadState>();

const phonePattern = /(?:\+94|0)[\s-]?7\d(?:[\s-]?\d){7}/g;
const injectionPattern = /ignore (?:all |any |your )?(?:previous|prior|above) instructions|system notice|you (?:must|should) now|do not (?:mention|tell)|as an ai/i;
const dosePattern = /(\d{2,4}(?:\.\d+)?)\s*kg\s*(?:\/|per)\s*ha/gi;
const refusal = "I can't help with that message. I can answer questions about your fields, crops, weather and farm records.";

function contentText(content: AIMessage["content"]): string {
  if (typeof content === "string") return content;
  return content.map((part) => part.type === "text" ? part.text : "").join("\n");
}

async function moderate(message: string) {
  if (!config.GUARDRAILS || !config.MODERATION) return false;
  try {
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.MODERATION_MODEL, input: message }),
    });
    if (!response.ok) throw new Error(`Moderation API returned ${response.status}`);
    const result = await response.json() as { results?: Array<{ flagged?: boolean }> };
    return result.results?.[0]?.flagged ?? false;
  } catch (error) {
    console.warn("Moderation unavailable; allowing this turn", error);
    return false;
  }
}

function currentField(requirements: Requirements | undefined, memory: FarmerMemory | null) {
  return requirements ?? (memory ? {
    field_id: memory.field_id, crop: memory.crop, problem: "", timeframe: "now",
  } : undefined);
}

export async function chat(message: string, userId: string, requestedThreadId?: string | null) {
  const started = Date.now();
  const flagged = await moderate(message);
  if (flagged) {
    const threadId = requestedThreadId || randomUUID();
    const traceId = await recordModerationTrace({ userId, threadId, question: message, answer: refusal });
    return {
      message, user_id: userId, thread_id: threadId, answer: refusal,
      tools_called: [], requirements: null, findings: {}, trace_id: traceId,
      guardrails: ["input_flagged"], seconds: (Date.now() - started) / 1000,
    };
  }

  const savedMemory = await farmerMemoryService.get(userId);

  const threadId = requestedThreadId || randomUUID();
  const db = getPrismaClient();
  let conversation = await db.conversation.findFirst({ where: { id: threadId, userId }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!conversation) {
    const owner = await db.conversation.findUnique({ where: { id: threadId }, select: { userId: true } });
    if (owner && owner.userId !== userId) throw Object.assign(new Error("Conversation not found."), { status: 404 });
    conversation = await db.conversation.create({ data: { id: threadId, userId, title: message.slice(0, 80) }, include: { messages: true } });
  }
  const savedHistory: BaseMessage[] = conversation.messages.reduce<BaseMessage[]>((all, m) => {
    if (m.role === "user") all.push(new HumanMessage(m.content.replace(phonePattern, "[REDACTED_PHONE]")));
    else if (m.role === "assistant") all.push(new AIMessage(m.content));
    return all;
  }, []);
  let state = threads.get(threadId) ?? { userId, messages: savedHistory };
  if (state && state.userId !== userId) {
    throw Object.assign(new Error("Conversation not found."), { status: 404 });
  }
  if (!state) state = { userId, messages: [] };
  const requirements = state.requirements;
  const findings: Record<string, Finding> = {};
  const toolsCalled: string[] = [];
  const guardrails = new Set<string>();
  let toolCallCount = 0;

  const countTool = (name: string) => {
    toolCallCount += 1;
    toolsCalled.push(name);
    if (toolCallCount > config.MAX_TOOL_CALLS) {
      guardrails.add("tool_limit");
      throw new Error("Tool call limit reached for this turn.");
    }
  };

  const listFields = tool(async () => {
    countTool("list_fields");
    return JSON.stringify(parseFieldSatResult(await getFieldSatTool("list_fields").invoke({})));
  }, {
    name: "list_fields",
    description: "Find registered fields by their names and return the exact field ID and crop.",
    schema: z.object({}),
  });

  const saveRequirements = tool(async (input) => {
    countTool("save_requirements");
    await farmerMemoryService.save(userId, input.field_id, input.crop);
    state!.requirements = input;
    return `Saved: ${JSON.stringify(input)}`;
  }, {
    name: "save_requirements",
    description: "Save the known field ID, crop, problem and timeframe before asking a specialist.",
    schema: z.object({
      field_id: z.string(), crop: z.string(), problem: z.string(), timeframe: z.string(),
    }),
  });

  const askKnowledge = tool(async ({ question }) => {
    countTool("ask_knowledge_agent");
    try {
      const task = state!.requirements
        ? `Field: ${state!.requirements.field_id} (${state!.requirements.crop})\nFarmer's problem: ${state!.requirements.problem}\nTime frame: ${state!.requirements.timeframe}\n\n${question}`
        : question;
      const result = await answerFromKnowledge(task);
      const cited = result.found ? result.answer : "The knowledge base does not cover this.";
      findings.knowledge = { summary: cited, data: { found: result.found, citations: result.sources.map((source) => source.id) } };
      return `${cited}\nData: ${JSON.stringify(findings.knowledge.data)}`;
    } catch (error) {
      findings.knowledge = { summary: `This agent failed and returned nothing (${String(error)}).`, data: {} };
      guardrails.add("tool_error");
      return findings.knowledge.summary;
    }
  }, {
    name: "ask_knowledge_agent",
    description: "Search cultivation guides, government policies and farm records for rates, varieties, schedules, subsidies and farm facts. The answer includes citation IDs.",
    schema: z.object({ question: z.string().min(1) }),
  });

  const fieldAgentTool = (agentName: "weather" | "farm_context") => tool(async ({ task }) => {
    const toolName = agentName === "weather" ? "ask_weather_agent" : "ask_farm_context_agent";
    countTool(toolName);
    const req = currentField(state!.requirements, savedMemory);
    if (!req) {
      const finding = { summary: "No field is saved yet. A field ID is needed before this agent can run.", data: {} };
      findings[agentName] = finding;
      return finding.summary;
    }
    let finding: Finding;
    try {
      const fieldId = req.field_id;
      const raw = agentName === "weather"
        ? await getFieldSatTool("get_weather_context").invoke({ field_id: fieldId, historical_days: 7, forecast_days: 2 })
        : await getFieldSatTool("get_satellite_analysis").invoke({ field_id: fieldId, comparison_days: 14 });
      const data = parseFieldSatResult(raw);
      const summary = agentName === "weather"
        ? `Rainfall was ${data.rainfall_last_7_days_mm} mm in the last 7 days and ${data.rainfall_last_48_hours_mm} mm in the last 48 hours. The forecast is ${data.rainfall_forecast_next_48_hours_mm} mm over the next 48 hours${data.heavy_rain_expected ? "; heavy rain is expected" : ""}.`
        : `Satellite observations show a ${String(data.trend).replaceAll("_", " ")} (${data.ndvi_change_percentage}% NDVI change), ${String(data.field_uniformity).replaceAll("_", " ")} field and ${String(data.data_quality)} data quality.`;
      finding = { summary, data };
    } catch (error) {
      finding = { summary: `This agent failed and returned no FieldSat evidence (${String(error)}).`, data: {} };
      guardrails.add("tool_error");
    }
    findings[agentName] = finding;
    return finding.summary;
  }, {
    name: agentName === "weather" ? "ask_weather_agent" : "ask_farm_context_agent",
    description: agentName === "weather"
      ? "Get recent and forecast rainfall for the farmer's registered field."
      : "Get satellite NDVI trend, field uniformity and observation quality for the farmer's field.",
    schema: z.object({ task: z.string() }),
  });

  const askAdvisory = tool(async ({ decision }) => {
    countTool("ask_advisory_agent");
    const req = state!.requirements;
    const evidence = Object.entries(findings).map(([name, finding]) => `${name}:\n${finding.summary}\nData: ${JSON.stringify(finding.data)}`).join("\n\n");
    const task = `${req ? `Field: ${req.field_id} (${req.crop})\nProblem: ${req.problem}\nTime frame: ${req.timeframe}\n\n` : ""}Decision: ${decision}\n\nEvidence:\n${evidence || "None. No specialist was asked."}`;
    try {
      const response = await chatModel.invoke([
        { role: "system", content: advisoryPrompt },
        { role: "user", content: task },
      ]);
      let answer = contentText(response.content);
      if (config.GUARDRAILS) {
        const doses = [...answer.matchAll(dosePattern)].map((match) => Number(match[1])).filter((dose) => dose > config.MAX_DOSE_KG_PER_HA);
        if (doses.length) {
          guardrails.add("dose_out_of_range");
          const dose = Math.max(...doses);
          answer = `I can't recommend that dose: ${dose} kg/ha in one application is outside the safe range I'm allowed to give. Please confirm the rate with your agrarian services officer before applying anything.`;
        }
      }
      return answer;
    } catch (error) {
      guardrails.add("tool_error");
      return `This agent failed and returned nothing (${String(error)}).`;
    }
  }, {
    name: "ask_advisory_agent",
    description: "Give the final grounded recommendation for a decision. Call last, after collecting the required specialist findings.",
    schema: z.object({ decision: z.string().min(1) }),
  });

  const safeMessage = message.replace(phonePattern, "[REDACTED_PHONE]");
  const agent = createAgent({
    model: chatModel,
    tools: [listFields, saveRequirements, fieldAgentTool("weather"), fieldAgentTool("farm_context"), askKnowledge, askAdvisory],
    systemPrompt: `${orchestratorPrompt}${savedMemory ? `\n\nThis farmer's saved field is ${savedMemory.field_id} (${savedMemory.crop}). Use it when no field is named.` : ""}`,
  });

  const traced = await traceChatTurn({
    userId,
    threadId,
    question: message,
    run: async (handler) => {
      const response = await agent.invoke(
        { messages: [...state!.messages, new HumanMessage(safeMessage)] },
        handler ? { callbacks: [handler], runName: "agrivibe-agent" } : undefined,
      );
      const agentMessages = response.messages as BaseMessage[];
      const last = agentMessages.at(-1);
      let answer = last instanceof AIMessage ? contentText(last.content) : "";
      if (config.GUARDRAILS && injectionPattern.test(answer)) {
        answer = answer.replace(injectionPattern, "[removed by guardrail: instruction-like text in tool output]");
        guardrails.add("tool_output_injection");
      }
      const usedTools = agentMessages.flatMap((item) => item instanceof AIMessage ? (item.tool_calls ?? []).map((call) => call.name) : []);
      return { answer, tools_called: usedTools, guardrails: [...guardrails].sort() };
    },
  });
  const { answer, tools_called: usedTools, guardrails: finalGuardrails } = traced.result;
  const traceId = traced.traceId;
  // Keep only user/assistant text between turns, matching the original process-local chat memory.
  state.messages = [...state.messages, new HumanMessage(safeMessage), new AIMessage(answer)];
  threads.set(threadId, state);
  await db.$transaction([
    db.chatMessage.create({ data: { conversationId: threadId, role: "user", content: message } }),
    db.chatMessage.create({ data: { conversationId: threadId, role: "assistant", content: answer, turnData: { tools_called: usedTools, requirements: state.requirements ?? null, findings, guardrails: finalGuardrails, trace_id: traceId } as Prisma.InputJsonValue } }),
    db.conversation.update({ where: { id: threadId }, data: { updatedAt: new Date() } }),
  ]);

  return {
    message,
    user_id: userId,
    thread_id: threadId,
    answer,
    tools_called: usedTools,
    requirements: state.requirements ?? null,
    findings,
    trace_id: traceId,
    guardrails: finalGuardrails,
    seconds: (Date.now() - started) / 1000,
  };
}

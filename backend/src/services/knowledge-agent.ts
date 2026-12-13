import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { tool, createAgent } from "langchain";
import { z } from "zod";
import { chatModel } from "../ai/model.js";
import { config } from "../config.js";
import type { Category } from "../contracts.js";
import { searchChunks, type SearchHit } from "./knowledge.js";
import { fieldOraclePrompt } from "../agents/prompts.js";

const citationPattern = /\[([a-z0-9][a-z0-9_-]*(?:,\s*[a-z0-9][a-z0-9_-]*)*)\]/gi;
const askThreads = new Map<string, BaseMessage[]>();

function textOf(message: AIMessage) {
  return typeof message.content === "string"
    ? message.content
    : message.content.map((part) => part.type === "text" ? part.text : "").join("\n");
}

export function getAskHistory(threadId: string) {
  return askThreads.get(threadId) || [];
}

export function saveAskHistory(threadId: string, history: BaseMessage[]) {
  askThreads.set(threadId, history);
}

export async function answerFromKnowledge(question: string, history: BaseMessage[] = []) {
  const retrieved = new Map<string, SearchHit>();
  const searches: string[] = [];
  const searchTool = tool(
    async ({ query, category }) => {
      searches.push(query);
      const hits = await searchChunks(query, config.SEARCH_K, category as Category | undefined);
      hits.forEach((hit) => retrieved.set(hit.id, hit));
      if (!hits.length) return "No passages found.";
      return hits.map((hit) => `[${hit.id}] ${hit.source}, page ${hit.page}\n${hit.text}`).join("\n\n");
    },
    {
      name: "search_knowledge",
      description: "Search indexed Sri Lankan cultivation guides, policies, and farm records. Use a short query, and optionally filter by category.",
      schema: z.object({
        query: z.string().min(1).describe("Short search query, not the full farmer message"),
        category: z.enum(["cultivation_guide", "policy", "farm_record"]).optional(),
      }),
    },
  );

  const agent = createAgent({ model: chatModel, tools: [searchTool], systemPrompt: fieldOraclePrompt });
  const response = await agent.invoke({ messages: [...history, new HumanMessage(question)] });
  const last = response.messages.at(-1);
  const answer = last instanceof AIMessage ? textOf(last) : "";
  const citedIds = [...answer.matchAll(citationPattern)].flatMap((match) => match[1]!.split(/,\s*/));
  const uniqueIds = [...new Set(citedIds)];
  const found = uniqueIds.length > 0;
  const sentences = found
    ? answer.split(/(?<=[.!?])\s+(?=[A-Z])/).map((sentence) => {
        const citations = [...sentence.matchAll(citationPattern)].flatMap((match) => match[1]!.split(/,\s*/));
        return { sentence: sentence.replace(citationPattern, "").trim(), citations: [...new Set(citations)] };
      }).filter((item) => item.sentence)
    : [];
  const sources = uniqueIds.map((id) => retrieved.get(id)).filter((hit): hit is SearchHit => Boolean(hit));
  const newHistory = [...history, new HumanMessage(question), ...(last ? [last] : [])];

  return {
    question,
    found,
    answer: found ? answer : "The indexed documents do not cover this question.",
    sentences,
    sources,
    searches,
    history: newHistory,
  };
}

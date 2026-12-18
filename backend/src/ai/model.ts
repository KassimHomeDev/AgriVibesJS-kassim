import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { config } from "../config.js";

export const chatModel = new ChatOpenAI({
  model: config.CHAT_MODEL,
  apiKey: config.OPENAI_API_KEY,
  streaming: true,
  useResponsesApi: true,
});

export const embeddings = new OpenAIEmbeddings({
  model: config.EMBEDDING_MODEL,
  dimensions: config.EMBEDDING_DIMENSION,
  apiKey: config.OPENAI_API_KEY,
});

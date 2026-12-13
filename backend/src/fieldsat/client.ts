import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import { config } from "../config.js";

type CallableTool = { name: string; invoke(input: Record<string, unknown>): Promise<unknown> };
let client: MultiServerMCPClient | undefined;
let tools = new Map<string, CallableTool>();

export async function connectFieldSat() {
  client = new MultiServerMCPClient({ fieldsat: { transport: "http", url: config.FIELDSAT_URL } });
  const discovered = await client.getTools("fieldsat");
  tools = new Map(discovered.map((item) => [item.name, item as CallableTool]));
  for (const required of ["list_fields", "get_weather_context", "get_satellite_analysis"]) {
    if (!tools.has(required)) throw new Error(`FieldSat MCP server does not expose required tool "${required}".`);
  }
  console.info(`FieldSat connected at ${config.FIELDSAT_URL}; discovered ${discovered.map((item) => item.name).join(", ")}`);
}

export function getFieldSatTool(name: string): CallableTool {
  const found = tools.get(name);
  if (!found) throw new Error(`FieldSat tool "${name}" is not connected.`);
  return found;
}

export async function closeFieldSat() {
  await client?.close();
  client = undefined;
  tools.clear();
}

export function parseFieldSatResult(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { return JSON.parse(value) as Record<string, unknown>; } catch { throw new Error("FieldSat returned non-JSON evidence."); }
  }
  if (Array.isArray(value)) {
    const text = value.find((item) => item && typeof item === "object" && "type" in item && item.type === "text" && "text" in item);
    if (text && typeof text === "object" && "text" in text && typeof text.text === "string") return parseFieldSatResult(text.text);
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const result = value as Record<string, unknown>;
    if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent as Record<string, unknown>;
    if (result.type === "text" && typeof result.text === "string") return parseFieldSatResult(result.text);
    if (Array.isArray(result.content)) return parseFieldSatResult(result.content);
    return result;
  }
  throw new Error("FieldSat returned an unsupported result.");
}

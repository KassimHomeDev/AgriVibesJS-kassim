import express, { type Request, type Response } from "express";
import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { fieldSatConfig } from "./config.js";
import { allDemoFields, lookupField, productionFields, satelliteContextSchema, weatherContextSchema, type Field } from "./domain.js";
import { calculateWeather, demoSatellite, demoWeather, liveSatellite, liveWeather, SourceUnavailableError } from "./providers.js";

function fieldSatServer() {
  const server = new McpServer({ name: "AgriVibe FieldSat", version: "1.0.0" });
  const fields = fieldSatConfig.FIELDSAT_DEMO ? allDemoFields : productionFields;
  const fieldOutput = z.object({ fields: z.array(z.object({ id: z.string(), name: z.string(), crop: z.enum(["paddy", "tea"]) })) });

  server.registerTool("list_fields", {
    title: "List registered fields",
    description: "List agricultural fields this server can analyse. Call this first when the farmer gives a place name instead of a field ID.",
    inputSchema: {}, outputSchema: fieldOutput,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const result = { fields: fields.map(({ id, name, crop }) => ({ id, name, crop })) };
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  });

  server.registerTool("get_weather_context", {
    title: "Get weather context",
    description: "Recent rainfall and humidity for the last 7 days, plus rainfall forecast for the next 48 hours, for one registered field. Estimates are not on-field gauge readings.",
    inputSchema: { field_id: z.string().min(1).max(64).describe("Registered field identifier, e.g. SL-PADDY-MINNERIYA"), historical_days: z.number().int().min(1).max(30).default(7), forecast_days: z.number().int().min(1).max(7).default(2) },
    outputSchema: weatherContextSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ field_id }) => {
    const field = lookupField(field_id, fieldSatConfig.FIELDSAT_DEMO);
    if (!field) return toolError(`FIELD_NOT_REGISTERED: Field "${field_id}" is not registered (404). Check the field ID.`);
    try {
      const evidence = fieldSatConfig.FIELDSAT_DEMO ? await demoWeather(field) : await liveWeather(field);
      const result = calculateWeather(evidence);
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch (error) { return sourceError("weather", error); }
  });

  server.registerTool("get_satellite_analysis", {
    title: "Get satellite analysis",
    description: "Sentinel-2 vegetation (NDVI) change and data quality. Compares a current period with the previous period of the same length. Measurements do not diagnose a cause.",
    inputSchema: { field_id: z.string().min(1).max(64).describe("Registered field identifier"), comparison_days: z.number().int().min(1).max(90).default(14) },
    outputSchema: satelliteContextSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async ({ field_id, comparison_days }) => {
    const field = lookupField(field_id, fieldSatConfig.FIELDSAT_DEMO);
    if (!field) return toolError(`FIELD_NOT_REGISTERED: Field "${field_id}" is not registered (404). Check the field ID.`);
    try {
      const result = fieldSatConfig.FIELDSAT_DEMO ? await demoSatellite(field) : await liveSatellite(field, comparison_days);
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch (error) { return sourceError("satellite", error); }
  });

  server.resource("field_registry", "fields://registry", { mimeType: "application/json" }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(fields.map(({ id, name, crop, time_zone }) => ({ id, name, crop, time_zone })), null, 2) }],
  }));
  server.prompt("field_health_brief", "Create a short evidence-only health brief for one registered field.",
    { field_id: z.string(), audience: z.enum(["farmer", "extension_officer"]).default("extension_officer") },
    async ({ field_id, audience }) => ({ messages: [{ role: "user", content: { type: "text", text: `Write a short field health brief on field ${field_id} for a ${audience === "farmer" ? "farmer" : "agricultural extension officer"}. Call get_satellite_analysis with comparison_days=14 and get_weather_context. Report NDVI trend, field uniformity, recent and forecast rain, and data quality in at most six lines. Measurements only; do not diagnose pests or disease. If data quality is poor, say the reading is unreliable first.` } }] }));
  return server;
}

function toolError(message: string) { return { isError: true, content: [{ type: "text" as const, text: message }] }; }
function sourceError(source: "satellite" | "weather", error: unknown) {
  const detail = error instanceof SourceUnavailableError ? error.message : "Provider returned invalid evidence.";
  const label = source === "satellite" ? "Satellite" : "Weather";
  const code = source === "satellite" ? "SATELLITE_SOURCE_UNAVAILABLE" : "WEATHER_SOURCE_UNAVAILABLE";
  return toolError(`${code}: ${label} source unavailable (503): ${detail}`);
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({ status: "ok", service: "fieldsat", mode: fieldSatConfig.FIELDSAT_DEMO ? "demo" : "live" }));
app.all("/mcp", async (req: Request, res: Response) => {
  const server = fieldSatServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    res.on("close", () => { void transport.close(); void server.close(); });
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("FieldSat MCP request failed", error);
    if (!res.headersSent) res.status(500).json({ error: "FieldSat MCP request failed." });
  }
});

const httpServer = createServer(app);
httpServer.listen(fieldSatConfig.FIELDSAT_PORT, "0.0.0.0", () => {
  console.info(`FieldSat MCP (${fieldSatConfig.FIELDSAT_DEMO ? "demo" : "live"}) listening on port ${fieldSatConfig.FIELDSAT_PORT}`);
});
function stop(signal: string) { console.info(`${signal}: stopping FieldSat`); httpServer.close(() => process.exit(0)); }
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

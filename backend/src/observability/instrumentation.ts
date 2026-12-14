import { NodeSDK } from "@opentelemetry/sdk-node";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { config } from "../config.js";

const isConfigured = Boolean(config.LANGFUSE_PUBLIC_KEY && config.LANGFUSE_SECRET_KEY);
const phonePattern = /(?:\+94|0)[\s-]?7\d(?:[\s-]?\d){7}/g;

function redact(value: unknown): unknown {
  if (typeof value === "string") return value.replace(phonePattern, "[REDACTED_PHONE]");
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, redact(child)]));
  }
  return value;
}

const sdk = isConfigured
  ? new NodeSDK({
      spanProcessors: [new LangfuseSpanProcessor({
        publicKey: config.LANGFUSE_PUBLIC_KEY,
        secretKey: config.LANGFUSE_SECRET_KEY,
        baseUrl: config.LANGFUSE_BASE_URL,
        mask: ({ data }) => redact(data),
      })],
    })
  : null;

sdk?.start();

export async function shutdownLangfuseTracing(): Promise<void> {
  if (sdk) await sdk.shutdown();
}

import "./observability/instrumentation.js";
import { app } from "./app.js";
import { config } from "./config.js";
import { disconnectPrisma, getPrismaClient } from "./db/prisma.js";
import { closeFieldSat, connectFieldSat } from "./fieldsat/client.js";
import { ensurePineconeIndex } from "./db/pinecone.js";
import { indexSampleDocuments } from "./services/sample-document-loader.js";
import { shutdownLangfuseTracing } from "./observability/instrumentation.js";

let server: ReturnType<typeof app.listen> | undefined;
async function start() {
  await getPrismaClient().$connect();
  await connectFieldSat();
  await ensurePineconeIndex();
  await indexSampleDocuments();
  server = app.listen(config.PORT, "0.0.0.0", () => console.info(`AgriVibe Express API listening on port ${config.PORT}`));
}
void start().catch((error) => {
  console.error("AgriVibe could not start. Check that PostgreSQL and FieldSat are running and that DATABASE_URL and FIELDSAT_URL are correct.", error);
  void disconnectPrisma().finally(() => { process.exitCode = 1; });
});

async function shutdown(signal: string) {
  console.info(`${signal}: shutting down AgriVibe API`);
  await closeFieldSat();
  await shutdownLangfuseTracing();
  if (server) server.close(() => void disconnectPrisma().finally(() => process.exit(0)));
  else await disconnectPrisma().finally(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { farmerMemoryService } from "../src/services/farmer-memory.js";
import { getPrismaClient } from "../src/db/prisma.js";

test("PostgreSQL keeps memory after a Prisma client restart", async (context) => {
  const userId = `memory-test-${randomUUID()}`;
  const email = `${userId}@example.test`;
  let db: ReturnType<typeof getPrismaClient>;
  try { db = getPrismaClient(); } catch {
    context.skip("Prisma Client has not been generated; run npm run db:generate first.");
    return;
  }
  try {
    await db.$connect();
  } catch {
    context.skip("PostgreSQL is not running; start nextjsAgriibes/compose.yaml to run this integration test.");
    return;
  }

  const { PrismaClient } = await import("@prisma/client");
  const restartedClient = new PrismaClient();
  try {
    await db.user.create({ data: { id: userId, email, displayName: "Memory integration test" } });
    await farmerMemoryService.save(userId, "SL-PADDY-MINNERIYA", "paddy");
    await db.$disconnect();

    const persisted = await restartedClient.farmerMemory.findUnique({ where: { userId } });
    assert.equal(persisted?.fieldId, "SL-PADDY-MINNERIYA");
    assert.equal(persisted?.crop, "paddy");

    const updated = await restartedClient.farmerMemory.update({
      where: { userId },
      data: { fieldId: "SL-PADDY-KALA-WEWA" },
    });
    assert.equal(updated.fieldId, "SL-PADDY-KALA-WEWA");
    await restartedClient.farmerMemory.delete({ where: { userId } });
    assert.equal(await restartedClient.farmerMemory.findUnique({ where: { userId } }), null);
  } finally {
    await restartedClient.user.deleteMany({ where: { id: userId } });
    await restartedClient.$disconnect();
    await db.$disconnect();
  }
});

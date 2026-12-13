import assert from "node:assert/strict";
import { test } from "node:test";
import { createFarmerMemoryService, type FarmerMemoryRepository } from "../src/services/farmer-memory.js";

type RecordRow = {
  userId: string;
  fieldId: string;
  crop: string;
  createdAt: Date;
  updatedAt: Date;
};

function memoryDatabase(): FarmerMemoryRepository {
  const rows = new Map<string, RecordRow>();
  return {
    async findByUserId(userId) {
      const row = rows.get(userId);
      return row ? { ...row } : null;
    },
    async upsert(userId, fieldId, crop) {
      const current = rows.get(userId);
      const now = new Date();
      const row = {
        userId,
        fieldId,
        crop,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      rows.set(userId, row);
      return { ...row };
    },
    async deleteByUserId(userId) {
      return rows.delete(userId);
    },
  };
}

test("saved farmer memory can be read by a newly created service instance", async () => {
  const repository = memoryDatabase();
  const firstProcess = createFarmerMemoryService(repository);
  await firstProcess.save("farmer-001", "SL-PADDY-MINNERIYA", "paddy");

  const restartedProcess = createFarmerMemoryService(repository);
  const result = await restartedProcess.get("farmer-001");

  assert.equal(result?.field_id, "SL-PADDY-MINNERIYA");
  assert.equal(result?.crop, "paddy");
});

test("saving a changed field updates the farmer's existing memory", async () => {
  const service = createFarmerMemoryService(memoryDatabase());
  await service.save("farmer-001", "SL-PADDY-MINNERIYA", "paddy");

  const updated = await service.save("farmer-001", "SL-PADDY-KALA-WEWA", "paddy");

  assert.equal(updated.field_id, "SL-PADDY-KALA-WEWA");
  assert.equal(updated.crop, "paddy");
  assert.equal((await service.get("farmer-001"))?.field_id, "SL-PADDY-KALA-WEWA");
});

test("one farmer cannot read, update or delete another farmer's memory", async () => {
  const service = createFarmerMemoryService(memoryDatabase());
  await service.save("farmer-001", "SL-PADDY-MINNERIYA", "paddy");
  await service.save("farmer-002", "SL-PADDY-SAMMANTHURAI", "paddy");

  assert.equal((await service.get("farmer-001"))?.field_id, "SL-PADDY-MINNERIYA");
  await service.save("farmer-002", "SL-PADDY-KALA-WEWA", "paddy");
  assert.equal((await service.get("farmer-001"))?.field_id, "SL-PADDY-MINNERIYA");

  assert.equal(await service.forget("farmer-002"), true);
  assert.equal(await service.get("farmer-002"), null);
  assert.equal((await service.get("farmer-001"))?.field_id, "SL-PADDY-MINNERIYA");
});

test("forgetting memory is idempotent", async () => {
  const service = createFarmerMemoryService(memoryDatabase());
  assert.equal(await service.forget("farmer-001"), false);
  await service.save("farmer-001", "SL-PADDY-MINNERIYA", "paddy");
  assert.equal(await service.forget("farmer-001"), true);
  assert.equal(await service.forget("farmer-001"), false);
});

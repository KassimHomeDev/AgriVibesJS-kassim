import { getPrismaClient } from "../db/prisma.js";

export type FarmerMemory = {
  user_id: string;
  field_id: string;
  crop: string;
  created_at: string;
  updated_at: string;
};

type MemoryRecord = {
  userId: string;
  fieldId: string;
  crop: string;
  createdAt: Date;
  updatedAt: Date;
};

export interface FarmerMemoryRepository {
  findByUserId(userId: string): Promise<MemoryRecord | null>;
  upsert(userId: string, fieldId: string, crop: string): Promise<MemoryRecord>;
  deleteByUserId(userId: string): Promise<boolean>;
}

export function createFarmerMemoryService(repository: FarmerMemoryRepository) {
  const toDto = (record: MemoryRecord): FarmerMemory => ({
    user_id: record.userId,
    field_id: record.fieldId,
    crop: record.crop,
    created_at: record.createdAt.toISOString(),
    updated_at: record.updatedAt.toISOString(),
  });

  return {
    async get(userId: string): Promise<FarmerMemory | null> {
      const record = await repository.findByUserId(userId);
      return record ? toDto(record) : null;
    },
    async save(userId: string, fieldId: string, crop: string): Promise<FarmerMemory> {
      const record = await repository.upsert(userId, fieldId, crop);
      return toDto(record);
    },
    forget(userId: string) {
      return repository.deleteByUserId(userId);
    },
  };
}

const prismaRepository: FarmerMemoryRepository = {
  findByUserId: (userId) => getPrismaClient().farmerMemory.findUnique({ where: { userId } }),
  upsert: (userId, fieldId, crop) => getPrismaClient().farmerMemory.upsert({
    where: { userId },
    create: { userId, fieldId, crop },
    update: { fieldId, crop },
  }),
  deleteByUserId: async (userId) => {
    const result = await getPrismaClient().farmerMemory.deleteMany({ where: { userId } });
    return result.count > 0;
  },
};

export const farmerMemoryService = createFarmerMemoryService(prismaRepository);

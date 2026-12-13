import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

const globalForPrisma = globalThis as typeof globalThis & { agrivibePrisma?: PrismaClient };

export function getPrismaClient() {
  if (!globalForPrisma.agrivibePrisma) {
    globalForPrisma.agrivibePrisma = new PrismaClient();
  }
  return globalForPrisma.agrivibePrisma;
}

export async function disconnectPrisma() {
  if (globalForPrisma.agrivibePrisma) await globalForPrisma.agrivibePrisma.$disconnect();
}

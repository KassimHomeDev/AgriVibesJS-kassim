import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const prisma = new PrismaClient();

async function main() {
  for (const number of [1, 2]) {
    const id = process.env[`AUTH_USER_${number}_ID`]?.trim();
    const email = process.env[`AUTH_USER_${number}_EMAIL`]?.trim().toLowerCase();
    const displayName = process.env[`AUTH_USER_${number}_NAME`]?.trim();
    if (!id || !email || !displayName) {
      throw new Error(`AUTH_USER_${number}_ID, EMAIL and NAME must be set in nextjsAgriibes/.env`);
    }

    await prisma.user.upsert({
      where: { id },
      create: { id, email, displayName },
      update: { email, displayName },
    });
  }
  console.info("Synchronized the two configured AgriVibe accounts (passwords are not stored in PostgreSQL).");
}

main()
  .catch((error) => {
    console.error("Could not seed configured AgriVibe users.", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

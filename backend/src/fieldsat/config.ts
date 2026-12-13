import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });
const bool = z.preprocess((value) => typeof value === "string" ? ["1", "true", "yes", "on"].includes(value.toLowerCase()) : value, z.boolean());
const schema = z.object({ FIELDSAT_PORT: z.coerce.number().int().positive().default(8001), FIELDSAT_DEMO: bool.default(true) });
const parsed = schema.parse(process.env);
export const fieldSatConfig = { ...parsed, live: !parsed.FIELDSAT_DEMO };

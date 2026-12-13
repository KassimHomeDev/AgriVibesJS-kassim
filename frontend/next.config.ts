import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import { fileURLToPath } from "node:url";

// Next.js normally reads env files from `frontend/`; load the shared file from `nextjsAgriibes/`.
const sharedEnvDirectory = fileURLToPath(new URL("../", import.meta.url));
loadEnvConfig(sharedEnvDirectory, process.env.NODE_ENV !== "production");

const nextConfig: NextConfig = {};

export default nextConfig;

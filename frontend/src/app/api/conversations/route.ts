import { NextResponse } from "next/server";
import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";
import { getSessionUser, signBackendIdentity } from "../../../lib/auth";

const env = loadEnvConfig(resolve(process.cwd(), ".."), process.env.NODE_ENV !== "production", undefined, true).combinedEnv;
export const runtime = "nodejs";
export async function GET(request: Request) {
  const user = getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const api = process.env.AGRIVIBE_API?.trim() || env.AGRIVIBE_API?.trim();
  if (!api) return NextResponse.json({ error: "Backend is not configured." }, { status: 503 });
  const path = `/conversations?user_id=${encodeURIComponent(user.id)}`;
  const response = await fetch(`${api.replace(/\/$/, "")}${path}`, { headers: signBackendIdentity(user.id, "GET", path), cache: "no-store" });
  return NextResponse.json(await response.json(), { status: response.status });
}

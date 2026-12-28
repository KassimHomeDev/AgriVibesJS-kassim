import { NextResponse } from "next/server";
import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";
import { getSessionUser, signBackendIdentity } from "../../../../lib/auth";

const env = loadEnvConfig(resolve(process.cwd(), ".."), process.env.NODE_ENV !== "production", undefined, true).combinedEnv;
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const api = process.env.AGRIVIBE_API?.trim() || env.AGRIVIBE_API?.trim();
  if (!api) return NextResponse.json({ error: "Backend is not configured." }, { status: 503 });
  const { id } = await context.params;
  const path = `/conversations/${encodeURIComponent(id)}?user_id=${encodeURIComponent(user.id)}`;
  const response = await fetch(`${api.replace(/\/$/, "")}${path}`, { headers: signBackendIdentity(user.id, "GET", path), cache: "no-store" });
  return NextResponse.json(await response.json(), { status: response.status });
}

async function forward(request: Request, context: { params: Promise<{ id: string }> }, method: "PATCH" | "DELETE") {
  const user = getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const api = process.env.AGRIVIBE_API?.trim() || env.AGRIVIBE_API?.trim();
  if (!api) return NextResponse.json({ error: "Backend is not configured." }, { status: 503 });
  const { id } = await context.params;
  let path = `/conversations/${encodeURIComponent(id)}?user_id=${encodeURIComponent(user.id)}`;
  let body: string | undefined;
  if (method === "PATCH") {
    const input = await request.json().catch(() => ({}));
    body = JSON.stringify({ user_id: user.id, title: input.title });
    path = `/conversations/${encodeURIComponent(id)}`;
  }
  const headers = signBackendIdentity(user.id, method, path, body);
  const response = await fetch(`${api.replace(/\/$/, "")}${path}`, { method, headers: { ...headers, ...(body ? { "Content-Type": "application/json" } : {}) }, body, cache: "no-store" });
  return NextResponse.json(await response.json(), { status: response.status });
}
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) { return forward(request, context, "PATCH"); }
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) { return forward(request, context, "DELETE"); }

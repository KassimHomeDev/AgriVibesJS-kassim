import { NextResponse } from "next/server";
import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";
import { getSessionUser, isSameOriginRequest, signBackendIdentity } from "../../../lib/auth";

// The frontend and Express share nextjsAgriibes/.env. Load it from this server route too,
// so the chat proxy does not depend on Next's startup working directory or config cache.
const sharedEnvironment = loadEnvConfig(
  resolve(process.cwd(), ".."),
  process.env.NODE_ENV !== "production",
  undefined,
  true,
).combinedEnv;

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Requête refusée." }, { status: 403 });
  }

  let user;
  try {
    user = getSessionUser(request);
  } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée sur le serveur." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Connectez-vous pour continuer." }, { status: 401 });

  const api = process.env.AGRIVIBE_API?.trim() || sharedEnvironment.AGRIVIBE_API?.trim();
  if (!api) {
    return NextResponse.json(
      { error: "Le backend n'est pas configuré. Définissez AGRIVIBE_API ou utilisez le mode aperçu." },
      { status: 503 },
    );
  }

  try {
    const body = (await request.json()) as { message?: unknown; thread_id?: unknown };
    if (typeof body.message !== "string" || !body.message.trim() || body.message.length > 2000) {
      return NextResponse.json({ error: "Écrivez une question (2 000 caractères maximum)." }, { status: 400 });
    }

    const backendBody = {
      message: body.message.trim(),
      user_id: user.id,
      ...(typeof body.thread_id === "string" && body.thread_id ? { thread_id: body.thread_id } : {}),
    };
    const serializedBody = JSON.stringify(backendBody);
    const response = await fetch(`${api.replace(/\/$/, "")}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...signBackendIdentity(user.id, "POST", "/chat", serializedBody),
      },
      body: serializedBody,
      cache: "no-store",
      signal: AbortSignal.timeout(180_000),
    });

    const payload = await response.json().catch(() => ({ error: "Réponse backend illisible." }));
    return NextResponse.json(payload, { status: response.status });
  } catch {
    return NextResponse.json(
      { error: "Le backend AgriVibe ne répond pas. Vérifiez qu’il est démarré puis réessayez." },
      { status: 502 },
    );
  }
}

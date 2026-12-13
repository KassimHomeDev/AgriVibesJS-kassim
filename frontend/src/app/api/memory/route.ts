import { NextResponse } from "next/server";
import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";
import { getSessionUser, isSameOriginRequest, signBackendIdentity } from "../../../lib/auth";

export const runtime = "nodejs";

const sharedEnvironment = loadEnvConfig(
  resolve(process.cwd(), ".."),
  process.env.NODE_ENV !== "production",
  undefined,
  true,
).combinedEnv;

function backendUrl() {
  const value = process.env.AGRIVIBE_API?.trim() || sharedEnvironment.AGRIVIBE_API?.trim();
  if (!value) throw new Error("Backend API is not configured.");
  return value.replace(/\/$/, "");
}

function authenticatedUser(request: Request) {
  return getSessionUser(request);
}

export async function GET(request: Request) {
  let user;
  try { user = authenticatedUser(request); } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Connectez-vous pour continuer." }, { status: 401 });

  try {
    const path = `/memory?user_id=${encodeURIComponent(user.id)}`;
    const response = await fetch(`${backendUrl()}${path}`, {
      headers: signBackendIdentity(user.id, "GET", path),
      cache: "no-store",
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "La mémoire agricole est momentanément inaccessible." }, { status: 502 });
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Requête refusée." }, { status: 403 });
  let user;
  try { user = authenticatedUser(request); } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Connectez-vous pour continuer." }, { status: 401 });

  let body: { field_id?: unknown; crop?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }
  if (typeof body.field_id !== "string" || !body.field_id.trim() || body.field_id.length > 100 ||
      typeof body.crop !== "string" || !body.crop.trim() || body.crop.length > 100) {
    return NextResponse.json({ error: "Indiquez un identifiant de champ et une culture valides." }, { status: 422 });
  }

  try {
    const backendBody = { user_id: user.id, field_id: body.field_id.trim(), crop: body.crop.trim() };
    const serializedBody = JSON.stringify(backendBody);
    const response = await fetch(`${backendUrl()}/memory`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...signBackendIdentity(user.id, "PUT", "/memory", serializedBody),
      },
      body: serializedBody,
      cache: "no-store",
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "La mémoire agricole est momentanément inaccessible." }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Requête refusée." }, { status: 403 });
  let user;
  try { user = authenticatedUser(request); } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Connectez-vous pour continuer." }, { status: 401 });

  try {
    const path = `/memory?user_id=${encodeURIComponent(user.id)}`;
    const response = await fetch(`${backendUrl()}${path}`, {
      method: "DELETE",
      headers: signBackendIdentity(user.id, "DELETE", path),
      cache: "no-store",
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "La mémoire agricole est momentanément inaccessible." }, { status: 502 });
  }
}

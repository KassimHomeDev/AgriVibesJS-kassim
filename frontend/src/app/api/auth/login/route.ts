import { NextResponse } from "next/server";
import { authenticate, isSameOriginRequest, setSessionCookie } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Requête refusée." }, { status: 403 });

  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  if (typeof body.email !== "string" || typeof body.password !== "string" || body.password.length > 512) {
    return NextResponse.json({ error: "Adresse e-mail ou mot de passe incorrect." }, { status: 401 });
  }

  try {
    const user = authenticate(body.email, body.password);
    if (!user) return NextResponse.json({ error: "Adresse e-mail ou mot de passe incorrect." }, { status: 401 });
    const response = NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
    setSessionCookie(response, user);
    return response;
  } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée sur le serveur." }, { status: 503 });
  }
}

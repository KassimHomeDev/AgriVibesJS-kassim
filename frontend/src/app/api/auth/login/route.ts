import { NextResponse } from "next/server";
import { isSameOriginRequest, selectLoginUser, setSessionCookie } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Requête refusée." }, { status: 403 });

  let body: { userId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  if (typeof body.userId !== "string") {
    return NextResponse.json({ error: "Sélectionnez un utilisateur configuré." }, { status: 400 });
  }

  try {
    const user = selectLoginUser(body.userId);
    if (!user) return NextResponse.json({ error: "Utilisateur inconnu." }, { status: 401 });
    const response = NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
    setSessionCookie(response, user);
    return response;
  } catch {
    return NextResponse.json({ error: "La connexion n’est pas configurée sur le serveur." }, { status: 503 });
  }
}

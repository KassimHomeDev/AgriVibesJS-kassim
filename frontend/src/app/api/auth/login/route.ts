import { NextResponse } from "next/server";
import { isSameOriginRequest, selectLoginUser, setSessionCookie } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Request rejected." }, { status: 403 });

  let body: { userId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (typeof body.userId !== "string") {
    return NextResponse.json({ error: "Select a configured user." }, { status: 400 });
  }

  try {
    const user = selectLoginUser(body.userId);
    if (!user) return NextResponse.json({ error: "Unknown user." }, { status: 401 });
    const response = NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
    setSessionCookie(response, user);
    return response;
  } catch {
    return NextResponse.json({ error: "Sign-in is not configured on the server." }, { status: 503 });
  }
}

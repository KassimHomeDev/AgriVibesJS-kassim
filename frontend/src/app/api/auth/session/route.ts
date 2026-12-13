import { NextResponse } from "next/server";
import { getSessionUser } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = getSessionUser(request);
    return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ user: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

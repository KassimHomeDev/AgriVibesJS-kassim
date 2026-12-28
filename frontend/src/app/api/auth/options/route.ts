import { NextResponse } from "next/server";
import { getLoginOptions } from "../../../../lib/auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    return NextResponse.json(
      { users: getLoginOptions() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Sign-in configuration is unavailable on the server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

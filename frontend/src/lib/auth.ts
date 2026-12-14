import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";

const COOKIE_NAME = "agrivibe_session";
const SESSION_SECONDS = 8 * 60 * 60;

export type SessionUser = { id: string; name: string; email: string };
type ConfiguredUser = SessionUser & { password: string };

function environment() {
  return loadEnvConfig(
    resolve(process.cwd(), ".."),
    process.env.NODE_ENV !== "production",
    undefined,
    true,
  ).combinedEnv;
}

function envValue(env: Record<string, string | undefined>, key: string) {
  return process.env[key]?.trim() || env[key]?.trim() || "";
}

function configuredUsers(): ConfiguredUser[] {
  const env = environment();
  const users = [1, 2].map((number) => ({
    id: envValue(env, `AUTH_USER_${number}_ID`),
    name: envValue(env, `AUTH_USER_${number}_NAME`),
    email: envValue(env, `AUTH_USER_${number}_EMAIL`).toLowerCase(),
    password: envValue(env, `AUTH_USER_${number}_PASSWORD`),
  }));

  if (users.some((user) => !user.id || !user.name || !user.email || !user.password)) {
    throw new Error("Authentication accounts are not configured.");
  }
  if (new Set(users.map((user) => user.id)).size !== users.length ||
      new Set(users.map((user) => user.email)).size !== users.length) {
    throw new Error("Authentication accounts must have unique IDs and emails.");
  }
  return users;
}

export function getLoginOptions(): Array<Pick<SessionUser, "id" | "name">> {
  return configuredUsers().map(({ id, name }) => ({ id, name }));
}

function sessionSecret() {
  const env = environment();
  const secret = envValue(env, "AUTH_SESSION_SECRET");
  if (Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("Authentication session secret is missing or too short.");
  }
  return secret;
}

function constantTimeStringEqual(left: string, right: string) {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function sign(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function authenticate(userId: string, password: string): SessionUser | null {
  const user = configuredUsers().find((candidate) => candidate.id === userId);
  if (!user || !constantTimeStringEqual(password, user.password)) return null;
  return { id: user.id, name: user.name, email: user.email };
}

export function createSession(user: SessionUser) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }))
    .toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function getSessionUser(request: Request): SessionUser | null {
  const cookieHeader = request.headers.get("cookie") || "";
  const cookie = cookieHeader.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${COOKIE_NAME}=`));
  if (!cookie) return null;

  try {
    const token = decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1));
    const [payload, suppliedSignature, extra] = token.split(".");
    if (!payload || !suppliedSignature || extra) return null;
    const expectedSignature = sign(payload);
    const supplied = Buffer.from(suppliedSignature, "base64url");
    const expected = Buffer.from(expectedSignature, "base64url");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id?: unknown; exp?: unknown };
    if (typeof claims.id !== "string" || typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000) return null;
    const user = configuredUsers().find((candidate) => candidate.id === claims.id);
    return user ? { id: user.id, name: user.name, email: user.email } : null;
  } catch {
    return null;
  }
}

export function setSessionCookie(response: import("next/server").NextResponse, user: SessionUser) {
  response.cookies.set(COOKIE_NAME, createSession(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export function clearSessionCookie(response: import("next/server").NextResponse) {
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const suppliedOrigin = new URL(origin);
    const requestUrl = new URL(request.url);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || request.headers.get("host") || requestUrl.host;
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto ? `${forwardedProto}:` : requestUrl.protocol;
    return suppliedOrigin.host.toLowerCase() === host.toLowerCase() && suppliedOrigin.protocol === protocol;
  } catch {
    return false;
  }
}

export function signBackendIdentity(userId: string, method: string, path: string, body = "") {
  const secret = envValue(environment(), "AGRIVIBE_INTERNAL_API_SECRET");
  if (Buffer.byteLength(secret, "utf8") < 32) throw new Error("Internal API signing secret is missing or too short.");
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signedPayload = `${timestamp}\n${method.toUpperCase()}\n${path}\n${userId}\n${body}`;
  const signature = createHmac("sha256", secret).update(signedPayload).digest("hex");
  return {
    "X-AgriVibe-User-Id": userId,
    "X-AgriVibe-Timestamp": timestamp,
    "X-AgriVibe-Signature": signature,
  };
}

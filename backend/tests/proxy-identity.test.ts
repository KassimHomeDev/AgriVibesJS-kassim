import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { Request, Response } from "express";
import { test } from "node:test";
import { config } from "../src/config.js";
import { requireProxyIdentity } from "../src/middleware/proxy-identity.js";

function invokeProxyGuard({
  method = "GET",
  path = "/memory?user_id=farmer-001",
  signedUserId = "farmer-001",
  body = {},
  withSignature = true,
}: {
  method?: string;
  path?: string;
  signedUserId?: string;
  body?: Record<string, unknown>;
  withSignature?: boolean;
} = {}) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = `${timestamp}\n${method}\n${path}\n${signedUserId}\n${method === "GET" || method === "DELETE" ? "" : JSON.stringify(body)}`;
  const signature = withSignature ? createHmac("sha256", config.AGRIVIBE_INTERNAL_API_SECRET).update(payload).digest("hex") : "";
  const headers: Record<string, string> = {
    "X-AgriVibe-User-Id": signedUserId,
    "X-AgriVibe-Timestamp": timestamp,
    "X-AgriVibe-Signature": signature,
  };
  let status = 200;
  let responseBody: unknown;
  let nextCalled = false;
  const request = {
    method,
    originalUrl: path,
    query: Object.fromEntries(new URLSearchParams(path.split("?")[1] || "")),
    body,
    get(name: string) { return headers[name]; },
  } as unknown as Request;
  const response = {
    locals: {} as Record<string, unknown>,
    status(code: number) { status = code; return this; },
    json(value: unknown) { responseBody = value; return this; },
  } as unknown as Response;

  requireProxyIdentity(request, response, () => { nextCalled = true; });
  return { status, responseBody, nextCalled, locals: response.locals };
}

test("the signed frontend identity is accepted", () => {
  const result = invokeProxyGuard();
  assert.equal(result.status, 200);
  assert.equal(result.nextCalled, true);
  assert.equal(result.locals.userId, "farmer-001");
});

test("unsigned direct requests are rejected", () => {
  const result = invokeProxyGuard({ withSignature: false });
  assert.equal(result.status, 401);
  assert.equal(result.nextCalled, false);
});

test("a signed user cannot target another account's memory", () => {
  const body = { user_id: "farmer-002", field_id: "SL-PADDY-KALA-WEWA", crop: "paddy" };
  const result = invokeProxyGuard({ method: "PUT", path: "/memory", signedUserId: "farmer-001", body });
  assert.equal(result.status, 403);
  assert.equal(result.nextCalled, false);
});

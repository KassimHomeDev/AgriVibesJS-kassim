import { createHmac, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { config } from "../config.js";

export const requireProxyIdentity: RequestHandler = (request, response, next) => {
  const userId = request.get("X-AgriVibe-User-Id") || "";
  const timestamp = request.get("X-AgriVibe-Timestamp") || "";
  const signature = request.get("X-AgriVibe-Signature") || "";
  const sentAt = Number(timestamp);

  if (!userId || !timestamp || !signature || !Number.isInteger(sentAt) || Math.abs(Date.now() / 1000 - sentAt) > 60) {
    return response.status(401).json({ detail: "A valid frontend session is required." });
  }

  const body = request.method === "GET" || request.method === "DELETE" ? "" : JSON.stringify(request.body ?? {});
  const payload = `${timestamp}\n${request.method.toUpperCase()}\n${request.originalUrl}\n${userId}\n${body}`;
  const expected = createHmac("sha256", config.AGRIVIBE_INTERNAL_API_SECRET).update(payload).digest();
  const supplied = Buffer.from(signature, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return response.status(401).json({ detail: "A valid frontend session is required." });
  }

  const requestedUserId = request.method === "GET" || request.method === "DELETE"
    ? request.query.user_id
    : request.body?.user_id;
  if (requestedUserId !== userId) {
    return response.status(403).json({ detail: "The requested account does not match the signed-in user." });
  }

  response.locals.userId = userId;
  return next();
};

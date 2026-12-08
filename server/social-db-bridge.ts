import { timingSafeEqual } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as db from "./db";

const providerSchema = z.enum(["x", "linkedin"]);
const userOpenIdSchema = z.string().trim().min(1).max(128);
const connectionSchema = z.object({
  userOpenId: userOpenIdSchema,
  record: z.object({
    provider: providerSchema,
    providerAccountId: z.string().trim().min(1).max(191),
    displayName: z.string().trim().max(255).nullable().optional(),
    encryptedAccessToken: z.string().min(1).max(8192),
    encryptedRefreshToken: z.string().min(1).max(8192).nullable().optional(),
    tokenExpiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    scopes: z.string().max(2000).nullable().optional(),
  }).strict(),
}).strict();
const revokeSchema = z.object({
  userOpenId: userOpenIdSchema,
  provider: providerSchema,
}).strict();

export function verifyBridgeBearerToken(suppliedHeader: string | undefined, expectedSecret: string | undefined): boolean {
  if (!expectedSecret || expectedSecret.length < 32 || !suppliedHeader) return false;
  const match = suppliedHeader.match(/^Bearer\s+(\S+)$/i);
  const supplied = match?.[1];
  if (!supplied || supplied.length !== expectedSecret.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(expectedSecret));
}

function bridgeAuth(expectedSecret: string | undefined) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!verifyBridgeBearerToken(req.header("authorization"), expectedSecret)) {
      // Do not reveal whether the bridge exists to unauthenticated callers.
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  };
}

function noStore(res: Response) {
  res.setHeader("cache-control", "no-store");
}

export function registerSocialDbBridgeRoutes(app: Express, expectedSecret = process.env.SOCIAL_DB_BRIDGE_SECRET) {
  const authorize = bridgeAuth(expectedSecret);

  app.get("/api/internal/social-connections/connections", authorize, async (req, res) => {
    noStore(res);
    const parsed = userOpenIdSchema.safeParse(req.query.userOpenId);
    if (!parsed.success) return res.status(400).json({ error: "userOpenId is required" });
    try {
      const user = await db.getUserByOpenId(parsed.data);
      if (!user) return res.status(404).json({ error: "User not found" });
      return res.json({ connections: await db.getSocialConnectionsByUserId(user.id) });
    } catch (error) {
      console.error("[Social Bridge] list failed", error);
      return res.status(503).json({ error: "Database unavailable" });
    }
  });

  app.post("/api/internal/social-connections/upsert", authorize, async (req, res) => {
    noStore(res);
    const parsed = connectionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid social connection payload" });
    try {
      const user = await db.getUserByOpenId(parsed.data.userOpenId);
      if (!user) return res.status(404).json({ error: "User not found" });
      const record = parsed.data.record;
      const tokenExpiresAt = record.tokenExpiresAt ? new Date(record.tokenExpiresAt) : null;
      await db.upsertSocialConnection(user.id, {
        provider: record.provider,
        providerAccountId: record.providerAccountId,
        displayName: record.displayName ?? null,
        encryptedAccessToken: record.encryptedAccessToken,
        encryptedRefreshToken: record.encryptedRefreshToken ?? null,
        tokenExpiresAt,
        scopes: record.scopes ?? null,
      });
      return res.json({ success: true });
    } catch (error) {
      console.error("[Social Bridge] upsert failed", error);
      return res.status(503).json({ error: "Database unavailable" });
    }
  });

  app.post("/api/internal/social-connections/revoke", authorize, async (req, res) => {
    noStore(res);
    const parsed = revokeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid revoke payload" });
    try {
      const user = await db.getUserByOpenId(parsed.data.userOpenId);
      if (!user) return res.status(404).json({ error: "User not found" });
      await db.revokeSocialConnection(user.id, parsed.data.provider);
      return res.json({ success: true });
    } catch (error) {
      console.error("[Social Bridge] revoke failed", error);
      return res.status(503).json({ error: "Database unavailable" });
    }
  });
}

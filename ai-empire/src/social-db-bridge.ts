export type SocialProvider = "x" | "linkedin";

export type SocialBridgeRecord = {
  provider: SocialProvider;
  providerAccountId: string;
  displayName?: string | null;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string | null;
  tokenExpiresAt?: string | null;
  scopes?: string | null;
};

export type SocialBridgeEnv = {
  SOCIAL_DB_BRIDGE_URL?: string;
  SOCIAL_DB_BRIDGE_SECRET?: string;
};

function bridgeConfig(env: SocialBridgeEnv): { baseUrl: string; secret: string } {
  const baseUrl = env.SOCIAL_DB_BRIDGE_URL?.replace(/\/$/, "");
  const secret = env.SOCIAL_DB_BRIDGE_SECRET;
  if (!baseUrl || !secret) throw new Error("Social database bridge is not configured");
  if (secret.length < 32) throw new Error("SOCIAL_DB_BRIDGE_SECRET must be at least 32 characters");
  if (!/^https:\/\//i.test(baseUrl)) throw new Error("SOCIAL_DB_BRIDGE_URL must use HTTPS");
  return { baseUrl, secret };
}

async function bridgeFetch<T>(env: SocialBridgeEnv, path: string, init: RequestInit = {}): Promise<T> {
  const { baseUrl, secret } = bridgeConfig(env);
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${secret}`);
  headers.set("accept", "application/json");
  headers.set("cache-control", "no-store");
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`Social database bridge returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export async function bridgeListConnections(env: SocialBridgeEnv, userOpenId: string) {
  const result = await bridgeFetch<{ connections: Array<Record<string, unknown>> }>(
    env,
    `/connections?userOpenId=${encodeURIComponent(userOpenId)}`,
  );
  return result.connections;
}

export async function bridgeUpsertConnection(env: SocialBridgeEnv, userOpenId: string, record: SocialBridgeRecord) {
  return bridgeFetch<{ success: true }>(env, "/upsert", {
    method: "POST",
    body: JSON.stringify({ userOpenId, record }),
  });
}

export async function bridgeRevokeConnection(env: SocialBridgeEnv, userOpenId: string, provider: SocialProvider) {
  return bridgeFetch<{ success: true }>(env, "/revoke", {
    method: "POST",
    body: JSON.stringify({ userOpenId, provider }),
  });
}

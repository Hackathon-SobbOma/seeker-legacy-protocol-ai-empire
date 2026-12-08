import { describe, expect, it, vi } from "vitest";
import { bridgeListConnections, bridgeRevokeConnection, bridgeUpsertConnection } from "../src/social-db-bridge";

describe("Worker social database bridge", () => {
  it("rejects non-HTTPS bridge URLs", async () => {
    await expect(bridgeListConnections({ SOCIAL_DB_BRIDGE_URL: "http://internal.example", SOCIAL_DB_BRIDGE_SECRET: "secret-".padEnd(32, "x") }, "user-1")).rejects.toThrow("HTTPS");
  });

  it("sends bearer authentication and the expected JSON payloads", async () => {
    const secret = "bridge-secret-".padEnd(32, "x");
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      expect(request.headers.get("authorization")).toBe(`Bearer ${secret}`);
      expect(request.headers.get("cache-control")).toBe("no-store");
      if (request.url.endsWith("/connections?userOpenId=user-1")) return Response.json({ connections: [] });
      if (request.url.endsWith("/upsert")) {
        const body = await request.json() as { userOpenId: string };
        expect(body.userOpenId).toBe("user-1");
        return Response.json({ success: true });
      }
      if (request.url.endsWith("/revoke")) {
        const body = await request.json() as { provider: string };
        expect(body.provider).toBe("x");
        return Response.json({ success: true });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const env = { SOCIAL_DB_BRIDGE_URL: "https://internal.example/api/internal/social-connections", SOCIAL_DB_BRIDGE_SECRET: secret };

    await expect(bridgeListConnections(env, "user-1")).resolves.toEqual([]);
    await expect(bridgeUpsertConnection(env, "user-1", { provider: "x", providerAccountId: "acct-1", encryptedAccessToken: "v1.encrypted" })).resolves.toEqual({ success: true });
    await expect(bridgeRevokeConnection(env, "user-1", "x")).resolves.toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });
});

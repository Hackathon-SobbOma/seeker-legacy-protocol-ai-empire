import { describe, expect, it } from "vitest";
import { verifyBridgeBearerToken } from "./social-db-bridge";

describe("social database bridge bearer authentication", () => {
  const secret = "bridge-secret-".padEnd(32, "x");

  it("accepts exactly the configured bearer token", () => {
    expect(verifyBridgeBearerToken(`Bearer ${secret}`, secret)).toBe(true);
    expect(verifyBridgeBearerToken(`bearer ${secret}`, secret)).toBe(true);
  });

  it("rejects missing, malformed, wrong, and prefix-only credentials", () => {
    expect(verifyBridgeBearerToken(undefined, secret)).toBe(false);
    expect(verifyBridgeBearerToken("", secret)).toBe(false);
    expect(verifyBridgeBearerToken(`Basic ${secret}`, secret)).toBe(false);
    expect(verifyBridgeBearerToken(`Bearer wrong-${secret}`, secret)).toBe(false);
    expect(verifyBridgeBearerToken("Bearer ", secret)).toBe(false);
    expect(verifyBridgeBearerToken(`Bearer ${secret}`, undefined)).toBe(false);
    expect(verifyBridgeBearerToken("Bearer short-secret", "short-secret")).toBe(false);
  });
});

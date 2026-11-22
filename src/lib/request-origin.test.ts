import { afterEach, describe, expect, it, vi } from "vitest";
import { hasSameOrigin } from "@/lib/request-origin";

describe("same-origin request guard", () => {
  const request = (origin?: string, host = "attacker.example", forwarded?: string) => {
    const headers = new Headers({ host });
    if (origin !== undefined) headers.set("origin", origin);
    if (forwarded !== undefined) headers.set("x-forwarded-host", forwarded);
    return new Request("http://127.0.0.1/api/example", { method: "POST", headers });
  };

  afterEach(() => vi.unstubAllEnvs());

  it("rejects a forged Host even when Origin matches it", () => {
    vi.stubEnv("APP_ORIGIN", "https://app.example");
    expect(hasSameOrigin(request("http://attacker.example"))).toBe(false);
  });

  it.each([
    ["a missing Origin", undefined],
    ["a null Origin", "null"],
  ])("rejects %s", (_label, origin) => {
    vi.stubEnv("APP_ORIGIN", "https://app.example");
    expect(hasSameOrigin(request(origin))).toBe(false);
  });

  it("accepts the exact canonical APP_ORIGIN regardless of Host", () => {
    vi.stubEnv("APP_ORIGIN", "https://app.example");
    expect(hasSameOrigin(request("https://app.example"))).toBe(true);
  });

  it("fails closed outside development when APP_ORIGIN is missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "");
    expect(hasSameOrigin(request("http://127.0.0.1"))).toBe(false);
  });

  it("falls back to the request URL origin in development only", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ORIGIN", "");
    expect(hasSameOrigin(request("http://127.0.0.1"))).toBe(true);
    expect(hasSameOrigin(request("https://attacker.example"))).toBe(false);
  });

  it("ignores x-forwarded-host unless a positive TRUSTED_PROXY_COUNT is configured", () => {
    vi.stubEnv("APP_ORIGIN", "https://app.example");
    vi.stubEnv("TRUSTED_PROXY_COUNT", "0");
    expect(hasSameOrigin(request("https://app.example", "attacker.example", "attacker.example"))).toBe(true);

    vi.stubEnv("TRUSTED_PROXY_COUNT", "1");
    expect(hasSameOrigin(request("https://app.example", "attacker.example", "app.example"))).toBe(true);
    expect(hasSameOrigin(request("https://app.example", "app.example", "attacker.example"))).toBe(false);
  });

  it.each(["https://user@app.example", "ftp://app.example", "https://app.example/path", "https://app.example?query=1", "https://app.example#hash"])("rejects invalid configured APP_ORIGIN %s", configured => {
    vi.stubEnv("APP_ORIGIN", configured);
    expect(hasSameOrigin(request("https://app.example"))).toBe(false);
  });
});

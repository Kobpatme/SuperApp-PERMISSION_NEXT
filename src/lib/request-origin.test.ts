import { describe, expect, it } from "vitest";
import { hasSameOrigin } from "@/lib/request-origin";

describe("same-origin request guard", () => {
  const request = (origin: string, host = "workspace.example", forwarded = "evil.example") => new Request("http://127.0.0.1/api/example", { method: "POST", headers: { origin, host, "x-forwarded-host": forwarded } });

  it("uses the browser Host when the internal listen URL differs", () => {
    expect(hasSameOrigin(request("http://workspace.example"))).toBe(true);
  });

  it.each(["http://evil.example", "http://workspace.example:9999", "https://workspace.example", "null", ""])("rejects unsafe origin %s", origin => {
    expect(hasSameOrigin(request(origin))).toBe(false);
  });

  it("rejects a malformed Host and ignores forwarded-host injection", () => {
    expect(hasSameOrigin(request("http://workspace.example", "workspace.example/evil"))).toBe(false);
    expect(hasSameOrigin(request("http://evil.example", "workspace.example", "evil.example"))).toBe(false);
  });
});

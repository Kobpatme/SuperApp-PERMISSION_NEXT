/**
 * Compare a browser Origin header with the deployment's canonical APP_ORIGIN.
 * Host is intentionally ignored because it is client-controlled. A forwarded
 * host is checked only when an explicit trusted-proxy count enables it.
 */
export function hasSameOrigin(request: Request) {
  try {
    const supplied = request.headers.get("origin");
    const configured = process.env.APP_ORIGIN?.trim() || (process.env.NODE_ENV === "development" ? new URL(request.url).origin : "");
    if (!supplied || supplied === "null" || !configured) return false;

    const expected = new URL(configured);
    if (
      expected.username ||
      expected.password ||
      expected.pathname !== "/" ||
      expected.search ||
      expected.hash ||
      !["http:", "https:"].includes(expected.protocol)
    ) return false;

    const trustedProxyCount = Number.parseInt(process.env.TRUSTED_PROXY_COUNT || "0", 10);
    const forwardedHost = request.headers.get("x-forwarded-host");
    if (Number.isInteger(trustedProxyCount) && trustedProxyCount > 0 && forwardedHost) {
      const forwarded = forwardedHost.split(",").map(value => value.trim()).filter(Boolean);
      const candidate = forwarded.at(-1);
      if (!candidate) return false;
      const forwardedUrl = new URL(`${expected.protocol}//${candidate}`);
      if (forwardedUrl.host !== expected.host || forwardedUrl.pathname !== "/" || forwardedUrl.search || forwardedUrl.hash) return false;
    }

    const suppliedUrl = new URL(supplied);
    return supplied === suppliedUrl.origin && suppliedUrl.origin === expected.origin;
  } catch {
    return false;
  }
}

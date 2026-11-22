/**
 * Compare a browser Origin header with the public Host while ignoring
 * client-controlled forwarding headers. Next may expose an internal listen URL.
 */
export function hasSameOrigin(request: Request) {
  try {
    const supplied = request.headers.get("origin");
    if (!supplied) return false;
    const internal = new URL(request.url);
    const host = request.headers.get("host");
    const expected = host ? new URL(`${internal.protocol}//${host}`) : internal;
    if (expected.username || expected.password || (host && (expected.pathname !== "/" || expected.search || expected.hash))) return false;
    if (!["http:", "https:"].includes(expected.protocol)) return false;
    return supplied === expected.origin;
  } catch {
    return false;
  }
}

import type { Page } from "@playwright/test";

/** Install the minimal Node Buffer surface used by browser fixture bundles. */
export async function installBrowserBuffer(page: Page) {
  await page.addInitScript(() => {
    if ("Buffer" in globalThis) return;
    const bytesOf = (value: string | ArrayBuffer | ArrayLike<number>, encoding?: string) => {
      if (typeof value !== "string") return new Uint8Array(value instanceof ArrayBuffer ? value : Array.from(value));
      if (encoding === "base64url") {
        const normalized = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
        return Uint8Array.from(atob(normalized), character => character.charCodeAt(0));
      }
      return new TextEncoder().encode(value);
    };
    const makeBuffer = (bytes: Uint8Array) => ({
      bytes,
      length: bytes.length,
      subarray(start?: number, end?: number) { return makeBuffer(bytes.subarray(start, end)); },
      equals(other: { length: number }) { return other.length === bytes.length; },
      write(value: string, offset = 0, length = bytes.length - offset) { bytes.set(bytesOf(value).subarray(0, length), offset); return Math.min(length, bytes.length - offset); },
      writeUInt32BE(value: number, offset: number) { new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(offset, value); return offset + 4; },
      readUInt32BE(offset: number) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset); },
      toString(output = "utf8") {
        if (output === "base64url") {
          let binary = "";
          bytes.forEach(byte => { binary += String.fromCharCode(byte); });
          return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        }
        return new TextDecoder().decode(bytes);
      },
    });
    const shim = {
      from(value: string | ArrayBuffer | ArrayLike<number>, encoding?: string) {
        return makeBuffer(bytesOf(value, encoding));
      },
      alloc(size: number) { return makeBuffer(new Uint8Array(size)); },
      allocUnsafe(size: number) { return makeBuffer(new Uint8Array(size)); },
      byteLength(value: string | ArrayBuffer | ArrayLike<number>, encoding?: string) { return bytesOf(value, encoding).length; },
      isBuffer(value: unknown) { return Boolean(value && typeof value === "object" && "subarray" in value); },
      concat(values: Array<{ length: number; bytes?: Uint8Array }>, totalLength?: number) {
        const size = totalLength ?? values.reduce((sum, value) => sum + value.length, 0);
        const result = new Uint8Array(size);
        let offset = 0;
        for (const value of values) { if (value.bytes) result.set(value.bytes.subarray(0, size - offset), offset); offset += value.length; }
        return makeBuffer(result);
      },
    };
    Object.defineProperty(globalThis, "Buffer", { configurable: true, value: shim });
  });
}

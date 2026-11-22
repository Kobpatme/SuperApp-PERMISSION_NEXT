import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdir, readFile, symlink, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { putPrivateFile, readPrivateFile } from "./storage";

describe("duct-rental symlink-safe storage paths", () => {
  const tempDir = join(tmpdir(), `duct-symlink-test-${Date.now()}`);
  const storageDir = join(tempDir, "storage");
  const escapedDir = join(tempDir, "escaped");
  const originalStorageDir = process.env.DUCT_RENTAL_STORAGE_DIR;

  beforeAll(async () => {
    process.env.DUCT_RENTAL_STORAGE_DIR = storageDir;
    await mkdir(storageDir, { recursive: true });
    await mkdir(escapedDir, { recursive: true });
    // Create a file outside the storage root
    await writeFile(join(escapedDir, "secret.txt"), "secret data");
  });

  afterAll(async () => {
    if (originalStorageDir === undefined) delete process.env.DUCT_RENTAL_STORAGE_DIR;
    else process.env.DUCT_RENTAL_STORAGE_DIR = originalStorageDir;
    await rm(tempDir, { recursive: true, force: true });
  });

  it("rejects keys with path traversal", async () => {
    await expect(
      putPrivateFile("documents/../../../escaped/secret.txt", new Uint8Array([0]))
    ).rejects.toThrow("เส้นทางไฟล์ไม่ถูกต้อง");
  });

  it("rejects absolute paths", async () => {
    await expect(
      putPrivateFile("/etc/passwd", new Uint8Array([0]))
    ).rejects.toThrow("เส้นทางไฟล์ไม่ถูกต้อง");
  });

  it("rejects a symlinked parent that escapes the storage root", async () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    await symlink(escapedDir, join(storageDir, "documents"), "junction");

    await expect(putPrivateFile(`documents/${id}.pdf`, new Uint8Array([1, 2, 3])))
      .rejects.toThrow("เส้นทางไฟล์ไม่ถูกต้อง");
    await expect(readFile(join(escapedDir, `${id}.pdf`))).rejects.toMatchObject({ code: "ENOENT" });

    await rm(join(storageDir, "documents"), { force: true });
  });

  it("accepts valid document keys within the storage root", async () => {
    const key = `documents/${crypto.randomUUID()}.pdf`;
    await expect(
      putPrivateFile(key, new Uint8Array([1, 2, 3, 4]))
    ).resolves.toBeUndefined();
  });

  it("accepts valid signature keys within the storage root", async () => {
    const key = `signatures/${crypto.randomUUID()}.png`;
    await expect(
      putPrivateFile(key, new Uint8Array([1, 2, 3]))
    ).resolves.toBeUndefined();
  });
});

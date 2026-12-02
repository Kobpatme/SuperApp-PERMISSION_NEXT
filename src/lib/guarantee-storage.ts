import "server-only";
import { mkdir, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";

/** Result indicating whether storage is operational and why. */
export interface StorageState {
  available: boolean;
  error?: string;
  path?: string;
}

function storageRoot(): StorageState & { root?: string } {
  const configured = process.env.GUARANTEE_STORAGE_DIR?.trim();

  if (!configured) {
    if (process.env.NODE_ENV === "production") {
      return { available: false, error: "ยังไม่ได้ตั้งค่าที่เก็บหลักฐานประกัน" };
    }
    // Development: use local fallback
    const root = resolve(/* turbopackIgnore: true */ ".data/guarantee-evidence");
    return { available: true, path: root, root };
  }

  const root = resolve(configured);
  return { available: true, path: root, root };
}

function assertInsideRoot(root: string, target: string) {
  const inside = relative(root, target);
  if (!inside || inside.startsWith("..") || isAbsolute(inside))
    throw new Error("Storage path escapes configured root");
}

async function safePath(storageKey: string, createParent = false): Promise<StorageState & { target?: string }> {
  const normalizedKey = storageKey.normalize("NFC");
  if (!normalizedKey || isAbsolute(normalizedKey) || normalizedKey.includes("..") || normalizedKey.includes("\\"))
    throw new Error("Invalid storage key");

  const result = storageRoot();
  if (!result.root) {
    return { available: false, error: result.error, target: undefined };
  }

  const target = resolve(result.root, normalizedKey);
  assertInsideRoot(result.root, target);
  if (createParent) {
    await mkdir(result.root, { recursive: true });
    await mkdir(dirname(target), { recursive: true });
  }

  const realRoot = await realpath(/* turbopackIgnore: true */ result.root);
  let realTarget: string;
  try {
    realTarget = await realpath(/* turbopackIgnore: true */ target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const realParent = await realpath(dirname(target));
    realTarget = resolve(realParent, basename(target));
  }
  assertInsideRoot(realRoot, realTarget);

  return { available: true, path: realRoot, target: realTarget };
}

/** Probe storage writability by creating and removing a test file. */
export async function probeGuaranteeStorageWritability(): Promise<StorageState> {
  const result = storageRoot();
  if (!result.available || !result.root) {
    return { available: false, error: result.error };
  }

  const testPath = resolve(result.root, ".probe-" + Date.now() + "-" + Math.random().toString(36).slice(2) + ".tmp");

  try {
    await mkdir(dirname(testPath), { recursive: true });
    await writeFile(testPath, new Uint8Array([0]));
    const finalPath = testPath.replace(".tmp", ".probe");
    await rename(testPath, finalPath);
    await unlink(finalPath);
    return { available: true, path: result.root };
  } catch (error) {
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาดที่เก็บหลักฐาน";
    return { available: false, error: message };
  }
}

/** Write a file atomically: write to temp file, then rename (atomic on POSIX). */
async function atomicWriteFile(target: string, bytes: Uint8Array): Promise<void> {
  const tempPath = target + ".tmp-" + process.pid + "-" + Date.now();
  const dir = dirname(target);

  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tempPath, bytes, { flag: "wx" });

    // Fsync directory for durability (best effort in non-root environments)
    // On Windows, fsync may fail; we ignore those errors for portability.
    try {
      const fs = await import("node:fs");
      const dirFd = fs.openSync(dir, "r");
      fs.fsyncSync(dirFd);
      fs.closeSync(dirFd);
    } catch {
      // fsync failed or not supported - continue
    }

    // Atomic rename (on POSIX; on Windows this is not truly atomic but is the best we can do)
    await rename(tempPath, target);
  } catch (error) {
    // Clean up temp file on failure
    await unlink(tempPath).catch(() => {
      /* ignore cleanup errors */
    });
    throw error;
  }
}

export async function writeGuaranteeEvidence(storageKey: string, bytes: Uint8Array) {
  const result = await safePath(storageKey, true);

  if (!result.available || !result.target) {
    throw new Error(result.error ?? "ยังไม่ได้ตั้งค่าที่เก็บหลักฐานประกัน");
  }

  await atomicWriteFile(result.target, bytes);
}

export async function readGuaranteeEvidence(storageKey: string) {
  const result = await safePath(storageKey);

  if (!result.available || !result.target) {
    throw new Error(result.error ?? "ยังไม่ได้ตั้งค่าที่เก็บหลักฐานประกัน");
  }

  return readFile(/* turbopackIgnore: true */ result.target);
}

export async function removeGuaranteeEvidence(storageKey: string) {
  let result: StorageState & { target?: string };
  try {
    result = await safePath(storageKey);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }

  if (result.available && result.target) {
    await unlink(result.target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

/**
 * Multi-instance deployments with multiple application servers cannot rely on
 * local filesystem storage. Implement a shared storage adapter (S3, Azure Blob,
 * or database-backed storage) before deploying to multiple instances.
 * The .probe* files and atomic rename pattern are local-only safeguards.
 */

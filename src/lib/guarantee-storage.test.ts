import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { detectEvidenceType, isStoredEvidencePath } from "@/lib/guarantee-evidence";
import { readGuaranteeEvidence, removeGuaranteeEvidence, writeGuaranteeEvidence } from "@/lib/guarantee-storage";

describe("private guarantee evidence", () => {
  it("accepts only verified PDF, JPEG and PNG signatures", () => {
    expect(detectEvidenceType(new Uint8Array([0x25, 0x50, 0x44, 0x46]))?.mime).toBe("application/pdf");
    expect(detectEvidenceType(new Uint8Array([0xff, 0xd8, 0xff]))?.extension).toBe("jpg");
    expect(detectEvidenceType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.extension).toBe("png");
    expect(detectEvidenceType(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]))).toBeNull();
  });
  it("does not treat arbitrary external URLs as private bucket paths", () => {
    expect(isStoredEvidencePath("https://example.invalid/document.pdf")).toBe(false);
    expect(isStoredEvidencePath("guarantees/123e4567-e89b-12d3-a456-426614174000/pdf_payment/123e4567-e89b-12d3-a456-426614174001.pdf")).toBe(true);
  });
});

describe("guarantee storage path safety", () => {
  let sandbox = "";
  let root = "";
  let outside = "";

  beforeEach(async () => {
    sandbox = await mkdtemp(join(tmpdir(), "guarantee-storage-"));
    root = join(sandbox, "root");
    outside = join(sandbox, "outside");
    await mkdir(root);
    await mkdir(outside);
    vi.stubEnv("GUARANTEE_STORAGE_DIR", root);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(sandbox, { recursive: true, force: true });
  });

  it.each([
    ["read", async () => readGuaranteeEvidence("escape/evidence.pdf")],
    ["write", async () => writeGuaranteeEvidence("escape/evidence.pdf", new Uint8Array([1, 2, 3]))],
    ["remove", async () => removeGuaranteeEvidence("escape/evidence.pdf")],
  ])("rejects a symlink inside the root for %s", async (_operation, action) => {
    await writeFile(join(outside, "evidence.pdf"), "outside");
    await symlink(outside, join(root, "escape"), "junction");

    await expect(action()).rejects.toThrow("Storage path escapes configured root");
    await expect(readFile(join(outside, "evidence.pdf"), "utf8")).resolves.toBe("outside");
  });

  it("normalizes canonically equivalent Thai storage keys to NFC", async () => {
    const nfcKey = "หลักฐาน/หลักฐาน-café.pdf";
    const nfdKey = "หลักฐาน/หลักฐาน-cafe\u0301.pdf";
    expect(nfdKey.normalize("NFC")).toBe(nfcKey.normalize("NFC"));

    await writeGuaranteeEvidence(nfdKey, new Uint8Array([4, 5, 6]));

    await expect(readGuaranteeEvidence(nfcKey)).resolves.toEqual(Buffer.from([4, 5, 6]));
  });

  it("round-trips a normal nested storage key", async () => {
    const key = "guarantees/case-1/evidence.pdf";
    await writeGuaranteeEvidence(key, new Uint8Array([7, 8, 9]));
    await expect(readGuaranteeEvidence(key)).resolves.toEqual(Buffer.from([7, 8, 9]));

    await removeGuaranteeEvidence(key);
    await expect(readGuaranteeEvidence(key)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

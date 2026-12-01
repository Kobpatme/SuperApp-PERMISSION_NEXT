import { createHmac } from "node:crypto";

export type AuditHashEvent = {
  actorId: string | null;
  moduleId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  requestId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
};

export type AuditHashChainInput = AuditHashEvent & { sequence: number; prevHash: string | null };

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(Object.entries(item).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
  });
}

const MINIMUM_AUDIT_HASH_SECRET_LENGTH = 32;
let warnedAboutAuditHashSecret = false;

/** Fail closed in production; make disabled or weak audit hashing visible elsewhere. */
export function assertAuditHashSecretConfigured(
  secret = process.env.AUDIT_HASH_SECRET,
  nodeEnv = process.env.NODE_ENV,
): void {
  const valid = typeof secret === "string" && secret.trim().length >= MINIMUM_AUDIT_HASH_SECRET_LENGTH;
  if (valid) return;
  const message = `AUDIT_HASH_SECRET must be configured with at least ${MINIMUM_AUDIT_HASH_SECRET_LENGTH} characters`;
  if (nodeEnv === "production") throw new Error(message);
  if (!warnedAboutAuditHashSecret) {
    warnedAboutAuditHashSecret = true;
    console.warn(`[audit] ${message}; audit hash configuration is unsafe outside production`);
  }
}

/** Return a deterministic event HMAC, or null outside production when hashing is not configured. */
export function createAuditHash(event: AuditHashEvent | AuditHashChainInput, secret = process.env.AUDIT_HASH_SECRET): string | null {
  assertAuditHashSecretConfigured(secret);
  if (!secret) return null;
  return createHmac("sha256", secret).update(canonicalJson(event), "utf8").digest("hex");
}

export function createAuditChainHash(event: AuditHashEvent, sequence: number, prevHash: string | null, secret = process.env.AUDIT_HASH_SECRET): string | null {
  return createAuditHash({ ...event, sequence, prevHash }, secret);
}

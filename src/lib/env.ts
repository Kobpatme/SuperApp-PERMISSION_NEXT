import { z } from "zod";
import { logEvent } from "@/lib/logger";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().optional().or(z.literal("")),
  APP_ORIGIN: z.string().url().optional().or(z.literal("")),
  LONGDO_MAP_API_KEY: z.string().trim().max(256).optional().or(z.literal("")),
  SUPPORT_CONTACT_TEXT: z.string().trim().max(240).default(""),
  GUARANTEE_STORAGE_DIR: z.string().optional().or(z.literal("")),
  PERMISSION_NAS_BRIDGE_URL: z.string().url().optional().or(z.literal("")),
  PERMISSION_NAS_BRIDGE_SECRET: z.string().trim().refine((value) => value === "" || !/^replace-with-|^changeme$|^your[-_]/i.test(value), "must not be a placeholder").min(32).optional().or(z.literal("")),
  AUDIT_HASH_SECRET: z.string().trim().optional().or(z.literal("")),
  TRUSTED_PROXY_COUNT: z.preprocess((value) => {
    const parsed = Number(value ?? 0);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  }, z.number().int().min(0).default(0)),
  AUTH_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(720).default(30),
  AUTH_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().min(1).max(72).default(12),
  AUTH_SINGLE_SESSION: z.enum(["true", "false"]).default("true").transform(value => value === "true"),
  DUCT_RENTAL_READ_SOURCE: z.enum(["legacy", "main", "shadow"]).default("legacy"),
  DUCT_RENTAL_WRITE_TARGET: z.enum(["legacy", "main"]).default("legacy"),
  DUCT_RENTAL_DUAL_WRITE: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  DUCT_RENTAL_DATABASE_URL: z.string().url().optional().or(z.literal("")),
  DUCT_RENTAL_SHADOW_DATABASE_URL: z.string().url().optional().or(z.literal("")),
});

let missingAppOriginLogged = false;

export function requireDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required for database access");
  return value;
}

export function getServerEnv() {
  const result = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    APP_ORIGIN: process.env.APP_ORIGIN,
    LONGDO_MAP_API_KEY: process.env.LONGDO_MAP_API_KEY,
    SUPPORT_CONTACT_TEXT: process.env.SUPPORT_CONTACT_TEXT,
    GUARANTEE_STORAGE_DIR: process.env.GUARANTEE_STORAGE_DIR,
    PERMISSION_NAS_BRIDGE_URL: process.env.PERMISSION_NAS_BRIDGE_URL,
    PERMISSION_NAS_BRIDGE_SECRET: process.env.PERMISSION_NAS_BRIDGE_SECRET,
    AUDIT_HASH_SECRET: process.env.AUDIT_HASH_SECRET,
    TRUSTED_PROXY_COUNT: process.env.TRUSTED_PROXY_COUNT,
    AUTH_IDLE_TIMEOUT_MINUTES: process.env.AUTH_IDLE_TIMEOUT_MINUTES,
    AUTH_ABSOLUTE_TIMEOUT_HOURS: process.env.AUTH_ABSOLUTE_TIMEOUT_HOURS,
    AUTH_SINGLE_SESSION: process.env.AUTH_SINGLE_SESSION,
    DUCT_RENTAL_READ_SOURCE: process.env.DUCT_RENTAL_READ_SOURCE,
    DUCT_RENTAL_WRITE_TARGET: process.env.DUCT_RENTAL_WRITE_TARGET,
    DUCT_RENTAL_DUAL_WRITE: process.env.DUCT_RENTAL_DUAL_WRITE,
    DUCT_RENTAL_DATABASE_URL: process.env.DUCT_RENTAL_DATABASE_URL,
    DUCT_RENTAL_SHADOW_DATABASE_URL: process.env.DUCT_RENTAL_SHADOW_DATABASE_URL,
  });
  if (!result.success) throw new Error(`Invalid server environment: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  if (result.data.NODE_ENV !== "development" && !result.data.APP_ORIGIN && !missingAppOriginLogged) {
    logEvent("error", "security.app_origin_not_configured", { message: "APP_ORIGIN is missing; mutating requests fail closed outside development. Configure the deployment's canonical origin." });
    missingAppOriginLogged = true;
  }
  return result.data;
}

export function getEnvironmentReadiness() {
  const serverEnv = getServerEnv();
  const trustedProxyRaw = process.env.TRUSTED_PROXY_COUNT;
  const trustedProxyConfigured = typeof trustedProxyRaw === "string" && /^\d+$/.test(trustedProxyRaw) && Number(trustedProxyRaw) >= 1;
  const trustedProxyReason = typeof trustedProxyRaw !== "string" || trustedProxyRaw.trim() === ""
    ? "trusted_proxy_not_configured"
    : trustedProxyConfigured ? undefined : "trusted_proxy_invalid";
  const ductCredentialConfigured = serverEnv.DUCT_RENTAL_READ_SOURCE === "main" ? Boolean(serverEnv.DATABASE_URL) : Boolean(serverEnv.DUCT_RENTAL_READ_SOURCE === "shadow" ? serverEnv.DUCT_RENTAL_SHADOW_DATABASE_URL : serverEnv.DUCT_RENTAL_DATABASE_URL);
  const productionReadinessReasons = serverEnv.NODE_ENV === "production" ? [
    ...(!serverEnv.DATABASE_URL ? ["database_not_configured"] : []),
    ...(!serverEnv.GUARANTEE_STORAGE_DIR ? ["guarantee_storage_not_configured"] : []),
    ...(!serverEnv.APP_ORIGIN ? ["app_origin_not_configured"] : []),
    ...(!(serverEnv.AUDIT_HASH_SECRET && serverEnv.AUDIT_HASH_SECRET.length >= 32) ? ["audit_hash_secret_not_configured"] : []),
    ...(trustedProxyReason ? [trustedProxyReason] : []),
  ] : [];
  return {
    identity: Boolean(serverEnv.DATABASE_URL),
    database: Boolean(serverEnv.DATABASE_URL),
    sameOriginConfigured: Boolean(serverEnv.APP_ORIGIN),
    nasBridge: Boolean(serverEnv.PERMISSION_NAS_BRIDGE_URL && serverEnv.PERMISSION_NAS_BRIDGE_SECRET),
    auditHashConfigured: Boolean(serverEnv.AUDIT_HASH_SECRET && serverEnv.AUDIT_HASH_SECRET.length >= 32),
    ductRental: { readSource: serverEnv.DUCT_RENTAL_READ_SOURCE, writeTarget: serverEnv.DUCT_RENTAL_WRITE_TARGET, dualWrite: serverEnv.DUCT_RENTAL_DUAL_WRITE, credentialConfigured: ductCredentialConfigured },
    productionReadinessReasons,
    productionReady: serverEnv.NODE_ENV !== "production" || Boolean(
      serverEnv.DATABASE_URL && serverEnv.GUARANTEE_STORAGE_DIR && serverEnv.APP_ORIGIN &&
      serverEnv.AUDIT_HASH_SECRET && serverEnv.AUDIT_HASH_SECRET.length >= 32 &&
      trustedProxyConfigured &&
      (!serverEnv.PERMISSION_NAS_BRIDGE_SECRET || serverEnv.PERMISSION_NAS_BRIDGE_SECRET.length >= 32),
    ),
  };
}

export function warnAboutProductionProxy() {
  const env = getServerEnv();
  if (env.NODE_ENV === "production" && env.TRUSTED_PROXY_COUNT === 0) {
    logEvent("warn", "auth.trusted_proxy_not_configured", { trustedProxyCount: 0, message: "IP login limiting is inactive; email limiting remains enforced. Confirm proxy topology before changing TRUSTED_PROXY_COUNT." });
  }
}

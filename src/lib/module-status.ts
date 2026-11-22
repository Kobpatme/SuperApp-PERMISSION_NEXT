import { cache } from "react";
import { modules, type ModuleId } from "@/lib/module-registry";
import { readModuleSettings } from "@/lib/module-lifecycle";
import { effectiveModuleEnabled } from "@/lib/module-lifecycle-contract";

export type ModuleAvailability = "enabled" | "disabled" | "unconfigured" | "unavailable";

export interface ModuleStatus {
  moduleId: ModuleId;
  name: string;
  status: ModuleAvailability;
  databaseConfigured: boolean;
  storageConfigured: boolean;
  workerEnabled: boolean;
}

const moduleDatabaseConfig: Record<ModuleId, string | undefined> = {
  "duct-rental": process.env.DUCT_RENTAL_DATABASE_URL,
  // Other modules can be added here as needed
};

const moduleStorageConfig: Record<ModuleId, string | undefined> = {
  "duct-rental": process.env.DUCT_RENTAL_STORAGE_DIR,
  "guarantees": process.env.GUARANTEE_STORAGE_DIR,
};

const moduleWorkerFlag: Record<ModuleId, string> = {
  "duct-rental": "DUCT_RENTAL_WORKER_ENABLED",
  "work": "KPI_WORKER_ENABLED",
};

/**
 * Returns the module's configured availability status.
 * - enabled: module is active and all required resources are configured
 * - disabled: module is not enabled in settings (and not forced by admin)
 * - unconfigured: module would be enabled but required resources (DB, storage) are missing
 * - unavailable: module is enabled but runtime error (e.g., worker failed)
 */
export async function getModuleStatus(
  moduleId: ModuleId,
  isPlatformAdmin = false
): Promise<ModuleStatus> {
  const manifest = modules.find((m) => m.id === moduleId);
  if (!manifest) {
    return {
      moduleId,
      name: moduleId,
      status: "unavailable",
      databaseConfigured: false,
      storageConfigured: false,
      workerEnabled: false,
    };
  }

  const dbConfigured = Boolean(moduleDatabaseConfig[moduleId]);
  const storageConfigured = Boolean(moduleStorageConfig[moduleId]);

  let settingsEnabled: boolean | undefined;
  try {
    const settings = await readModuleSettings();
    const row = settings.rows.find((r) => r.moduleId === moduleId);
    settingsEnabled = row?.enabled;
  } catch {
    // Settings table not available - use default
  }

  const isEnabled = effectiveModuleEnabled(manifest, settingsEnabled, isPlatformAdmin);

  if (!isEnabled) {
    return {
      moduleId,
      name: manifest.name,
      status: "disabled",
      databaseConfigured: dbConfigured,
      storageConfigured: storageConfigured,
      workerEnabled: Boolean(process.env[moduleWorkerFlag[moduleId]]),
    };
  }

  // Check if required resources are configured
  const requiresDb = moduleId === "duct-rental";
  const requiresStorage = moduleId === "guarantees" || moduleId === "duct-rental";

  if (requiresDb && !dbConfigured) {
    return {
      moduleId,
      name: manifest.name,
      status: "unconfigured",
      databaseConfigured: false,
      storageConfigured: storageConfigured,
      workerEnabled: Boolean(process.env[moduleWorkerFlag[moduleId]]),
    };
  }

  if (requiresStorage && !storageConfigured) {
    return {
      moduleId,
      name: manifest.name,
      status: "unconfigured",
      databaseConfigured: dbConfigured,
      storageConfigured: false,
      workerEnabled: Boolean(process.env[moduleWorkerFlag[moduleId]]),
    };
  }

  return {
    moduleId,
    name: manifest.name,
    status: "enabled",
    databaseConfigured: dbConfigured,
    storageConfigured: storageConfigured,
    workerEnabled: Boolean(process.env[moduleWorkerFlag[moduleId]]),
  };
}

/** Get all module statuses. */
export async function getAllModuleStatuses(
  isPlatformAdmin = false
): Promise<ModuleStatus[]> {
  return Promise.all(
    modules.map((m) => getModuleStatus(m.id, isPlatformAdmin))
  );
}
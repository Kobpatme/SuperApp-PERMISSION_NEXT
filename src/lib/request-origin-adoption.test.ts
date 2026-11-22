import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("shared origin guard adoption", () => {
  it.each([
    "src/app/api/buildings/[id]/location/route.ts",
    "src/app/api/nas/[...path]/route.ts",
    "src/modules/permission-out/api.ts",
    "src/app/api/admin/car-booking/route.ts",
    "src/app/api/buildings/[id]/route.ts",
    "src/app/api/guarantees/[id]/documents/[kind]/route.ts",
    "src/lib/building-editor-api.ts",
    "src/lib/car-booking-api.ts",
    "src/modules/duct-rental/server/api.ts",
  ])("uses the shared helper in %s", path => {
    const text = source(path);
    expect(text).toContain('from "@/lib/request-origin"');
    expect(text).toContain("hasSameOrigin(request)");
  });
});

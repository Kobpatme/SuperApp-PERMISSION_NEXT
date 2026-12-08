import { describe, expect, it } from "vitest";
import { retentionDays } from "@/lib/audit-retention";

describe("audit retention configuration", () => {
  it.each([undefined, "", "0", "-1", "1.5", " 30", "30x", "9007199254740992"]) (
    "disables purge for invalid or disabled value %s",
    (value) => expect(retentionDays(value)).toBe(0),
  );
  it("accepts a positive integer number of days", () => expect(retentionDays("365")).toBe(365));
});

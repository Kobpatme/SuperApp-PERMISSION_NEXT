import { describe, expect, it } from "vitest";
import type { AuthorizationSubject } from "./authorization";
import { canBulkTransitionDepositRow, canBulkTransitionBuildingRow } from "./deposit-bulk-operations";

const subject = (grants: AuthorizationSubject["grants"]): AuthorizationSubject => ({ userId: "actor", teamIds: ["team-a"], grants });

describe("bulk row authorization", () => {
  it("requires both scoped read and update access for a building", () => {
    const row = { teamId: "team-a" };
    expect(canBulkTransitionBuildingRow(subject([
      { permission: "building.record.read", scope: "TEAM" },
      { permission: "building.record.update", scope: "TEAM" },
    ]), row)).toBe(true);
    expect(canBulkTransitionBuildingRow(subject([{ permission: "building.record.update", scope: "TEAM" }]), row)).toBe(false);
    expect(canBulkTransitionBuildingRow(subject([
      { permission: "building.record.read", scope: "TEAM" },
      { permission: "building.record.update", scope: "OWN" },
    ]), row)).toBe(false);
  });

  it("requires scoped read plus scoped update or manage access for a guarantee", () => {
    const row = { ownerId: "other", teamId: "team-a" };
    expect(canBulkTransitionDepositRow(subject([
      { permission: "guarantee.case.read", scope: "TEAM" },
      { permission: "guarantee.case.manage", scope: "TEAM" },
    ]), row)).toBe(true);
    expect(canBulkTransitionDepositRow(subject([
      { permission: "guarantee.case.read", scope: "TEAM" },
      { permission: "guarantee.case.update", scope: "OWN" },
    ]), row)).toBe(false);
    expect(canBulkTransitionDepositRow(subject([{ permission: "guarantee.case.manage", scope: "TEAM" }]), row)).toBe(false);
  });
});

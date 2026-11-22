import { describe, expect, it } from "vitest";
import { diffCapabilityGrants, diffFields, summarizeAdminFormDiff } from "./admin-form-diff";

describe("diffCapabilityGrants", () => {
  it("reports added grants only", () => {
    expect(diffCapabilityGrants(["building.read"], ["building.read", "building.update"])).toEqual({
      added: ["building.update"],
      removed: [],
    });
  });

  it("reports removed grants only", () => {
    expect(diffCapabilityGrants(["building.read", "building.update"], ["building.read"])).toEqual({
      added: [],
      removed: ["building.update"],
    });
  });

  it("reports additions and removals together", () => {
    expect(diffCapabilityGrants(["building.read", "user.read"], ["building.update", "user.read"])).toEqual({
      added: ["building.update"],
      removed: ["building.read"],
    });
  });

  it("reports no changes for identical grants", () => {
    expect(diffCapabilityGrants(["building.read"], ["building.read"])).toEqual({ added: [], removed: [] });
  });

  it("is independent of order and duplicate values", () => {
    expect(diffCapabilityGrants(
      ["user.read", "building.read", "user.read"],
      ["building.read", "user.read", "building.read"],
    )).toEqual({ added: [], removed: [] });
  });
});

describe("diffFields", () => {
  it("treats undefined, null, and an empty string as equivalent", () => {
    expect(diffFields(
      { displayName: undefined, email: null, selectedTeamId: [] },
      { displayName: "", email: "", selectedTeamId: null },
    )).toEqual([]);
  });

  it("compares arrays without order or duplicate sensitivity", () => {
    expect(diffFields(
      { selectedTeamId: ["team-b", "team-a", "team-b"] },
      { selectedTeamId: ["team-a", "team-b"] },
    )).toEqual([]);
  });

  it("ignores values that are not submitted by the current form", () => {
    expect(diffFields(
      { displayName: "เดิม", serverOnly: "ไม่ควรแสดง" },
      { displayName: "เดิม" },
    )).toEqual([]);
  });

  it("returns only real changes with Thai labels", () => {
    expect(diffFields(
      { displayName: "สมชาย", email: "same@example.com", selectedTeamId: ["ทีมเหนือ"] },
      { displayName: "สมหญิง", email: "same@example.com", selectedTeamId: ["ทีมใต้", "ทีมเหนือ"] },
      { displayName: "ชื่อที่แสดง", email: "อีเมล", selectedTeamId: "ทีมที่เข้าถึงได้" },
    )).toEqual([
      { key: "displayName", label: "ชื่อที่แสดง", before: "สมชาย", after: "สมหญิง" },
      { key: "selectedTeamId", label: "ทีมที่เข้าถึงได้", before: "ทีมเหนือ", after: "ทีมใต้, ทีมเหนือ" },
    ]);
  });
});

describe("summarizeAdminFormDiff", () => {
  it("summarizes each change category and reports whether changes exist", () => {
    expect(summarizeAdminFormDiff({
      added: ["a", "b", "c"],
      removed: ["d"],
      fields: [
        { key: "name", label: "ชื่อ", before: "เดิม", after: "ใหม่" },
        { key: "email", label: "อีเมล", before: "a@example.com", after: "b@example.com" },
      ],
    })).toEqual({
      summary: "เพิ่มสิทธิ์ 3 รายการ · นำออก 1 รายการ · แก้ไขข้อมูล 2 ช่อง",
      hasChanges: true,
    });
  });

  it("reports an unchanged diff", () => {
    expect(summarizeAdminFormDiff({ added: [], removed: [], fields: [] })).toEqual({
      summary: "ไม่มีการเปลี่ยนแปลง",
      hasChanges: false,
    });
  });
});

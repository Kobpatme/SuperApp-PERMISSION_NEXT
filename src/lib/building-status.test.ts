import { describe, expect, it } from "vitest";
import { statusLabel, statusTone } from "./building-status";

const knownStatuses = [
  ["active", "ใช้งานอยู่", "success"],
  ["Permission Confirmed", "ยืนยันแล้ว", "success"],
  ["MOU", "MOU", "neutral"],
  ["Check Permission", "รอตรวจสอบ", "warning"],
  ["อาคารปิดถาวร", "ปิดถาวร", "danger"],
] as const;

describe("building status presentation", () => {
  it.each(knownStatuses)("localises %s", (status, label, tone) => {
    expect(statusLabel(status)).toBe(label);
    expect(statusTone(status)).toBe(tone);
  });

  it.each([
    ["legacy_unknown_status"],
    [""],
    ["   "],
    [null],
    [undefined],
  ])("uses the honest fallback for unknown, empty, or whitespace input (%s)", (status) => {
    expect(statusLabel(status)).toBe("ไม่ทราบสถานะ");
    expect(statusTone(status)).toBe("neutral");
  });
});

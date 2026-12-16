import { describe, expect, it } from "vitest";
import { fullscreenClearance } from "./fullscreen-clearance";

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height });

describe("fullscreenClearance", () => {
  const map = rect(21, 295, 348, 504);
  const button = rect(33, 725, 84, 44);
  it("reserves the actual height of a multiline credit with an 8px gap", () => {
    expect(fullscreenClearance(map, button, rect(31, 745, 328, 44))).toBe(62);
    expect(fullscreenClearance(map, button, rect(31, 725, 328, 64))).toBe(82);
  });
  it("keeps the original position when credits do not reach the button", () => {
    expect(fullscreenClearance(map, button, rect(335, 765, 24, 24))).toBe(32);
    expect(fullscreenClearance(map, button, rect(250, 745, 100, 44))).toBe(32);
  });
});

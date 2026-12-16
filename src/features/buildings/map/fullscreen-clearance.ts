type Rect = Pick<DOMRect, "left" | "top" | "right" | "bottom" | "width" | "height">;

export function fullscreenClearance(map: Rect, button: Rect, attribution: Rect): number {
  const baseTop = map.bottom - 32 - button.height;
  if (button.left >= attribution.right || button.right <= attribution.left || baseTop >= attribution.bottom || map.bottom - 32 + 8 <= attribution.top) return 32;
  return Math.max(32, map.bottom - attribution.top + 8);
}

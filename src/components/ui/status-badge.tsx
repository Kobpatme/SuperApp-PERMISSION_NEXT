"use client";

import { useId, useState } from "react";
import { WorkspaceIcon } from "@/components/workspace-icon";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

const statusIcons: Record<StatusTone, string> = { neutral: "○", info: "◐", success: "✓", warning: "!", danger: "×" };

export function StatusBadge({ label, tone = "neutral", description }: { label: string; tone?: StatusTone; description?: string }) {
  const descriptionId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const showTooltip = hovered || focused;
  return <span
    className={`ui-status ui-status-${tone}`}
    aria-describedby={description ? descriptionId : undefined}
    tabIndex={description ? 0 : undefined}
    onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)}
  >
    <span aria-hidden="true">{statusIcons[tone]}</span>
    {tone === "success" && <WorkspaceIcon name="check" size={16} className="ui-status-mark"/>}
    <span className={description ? "truncated-text-wrap" : undefined}>
      <span>{label}</span>
      {description && <>
        <span id={descriptionId} className="sr-only">{description}</span>
        <span className="truncated-text-tooltip" role="tooltip" aria-hidden="true" hidden={!showTooltip}>{description}</span>
      </>}
    </span>
  </span>;
}

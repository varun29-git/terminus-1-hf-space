"use client";

import type { FC } from "react";
import { cn } from "@/lib/utils";

export type AssistantPhase =
  | "idle"
  | "searching_docs"
  | "thinking"
  | "generating"
  | "streaming";

interface ThinkingIndicatorProps {
  phase: AssistantPhase;
  isActive: boolean;
}

/**
 * Pure-CSS state-aware side indicator using alternating logo colors
 * (amber #F59E0B & steel blue #79b7f4) for Thinking / Tool states,
 * a calm breathing emblem during Streaming, and a static logo when Idle.
 */
export const ThinkingIndicator: FC<ThinkingIndicatorProps> = ({
  phase,
  isActive,
}) => {
  if (!isActive || phase === "idle") {
    return (
      <img
        src="/logo.png"
        alt="Compact Intelligence"
        className="mt-1 size-6 shrink-0 object-contain select-none"
      />
    );
  }

  if (phase === "streaming") {
    return (
      <img
        src="/logo.png"
        alt="Compact Intelligence"
        className="ci-generating-logo mt-1 size-6 shrink-0 object-contain select-none"
      />
    );
  }

  return (
    <span
      role="status"
      aria-label={
        phase === "searching_docs"
          ? "Parsing the document"
          : "Thinking"
      }
      className={cn(
        "mt-1.5 flex size-6 shrink-0 items-center justify-center gap-[3px] select-none",
      )}
    >
      <span className="ci-thinking-dot ci-thinking-dot-1" />
      <span className="ci-thinking-dot ci-thinking-dot-2" />
      <span className="ci-thinking-dot ci-thinking-dot-3" />
    </span>
  );
};

"use client";

import type { FC } from "react";
import type { ShikiHighlighterProps } from "react-shiki";
import { useAuiState } from "@assistant-ui/react";
import type { SyntaxHighlighterProps as AUIProps } from "@assistant-ui/react-markdown";
import { SyntaxHighlighter as SyntaxHighlighterBase } from "./shiki-highlighter";

export type HighlighterProps = Omit<
  ShikiHighlighterProps,
  "children" | "theme"
> & {
  theme?: ShikiHighlighterProps["theme"];
} & Pick<AUIProps, "language" | "code"> &
  Partial<Pick<AUIProps, "node" | "components">>;

export const SyntaxHighlighter: FC<HighlighterProps> = ({
  node: _node,
  components: _components,
  ...props
}) => {
  const isStreaming = useAuiState(
    (s) => s.optional.part?.status.type === "running",
  );

  return <SyntaxHighlighterBase {...props} streaming={isStreaming} />;
};

SyntaxHighlighter.displayName = "SyntaxHighlighter";


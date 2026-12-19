import type { ThreadMessage } from '@assistant-ui/react';
import { normalizeConnectorCall } from '@/lib/connectors/connectorRegistry';
export { InlineThinkSplitter } from '@/lib/reasoningStream';

export type LoopInterruptReason =
  | 'thinking_budget'
  | 'thinking_loop'
  | 'content_loop'
  | 'tool_args_loop'
  | 'stream_stall';

export interface WatchdogDecision {
  triggered: boolean;
  reason?: LoopInterruptReason;
  detail?: string;
}

const HESITATION_PIVOTS_RE =
  /\b(wait|actually|hold on|however|on second thought|let me double[- ]check|let me rethink|alternatively)\b/gi;

/** Computes normalized 5-word shingle uniqueness ratio on the trailing slice of text. */
function computeShingleUniqueness(tail: string, shingleSize = 5): { words: number; ratio: number } {
  const words = tail.toLowerCase().match(/[a-z0-9\u0900-\u097f\u0600-\u06ff]+/g) ?? [];
  if (words.length < shingleSize + 20) {
    return { words: words.length, ratio: 1 };
  }
  const total = words.length - shingleSize + 1;
  const seen = new Set<string>();
  for (let i = 0; i < total; i += 1) {
    seen.add(words.slice(i, i + shingleSize).join(' '));
  }
  return { words: words.length, ratio: seen.size / total };
}

/** Checks whether the same non-trivial clause repeats >= minRepeats times (ignoring bare markup lines when requested). */
function findRepeatedClause(
  tail: string,
  options: { minRepeats?: number; minChars?: number; stripHtmlTags?: boolean } = {},
): string | null {
  const { minRepeats = 3, minChars = 22, stripHtmlTags = false } = options;
  const source = stripHtmlTags ? tail.replace(/<[^>]+>/g, '\n') : tail;
  const segments = source
    .split(/[\n.?!;।؟。！？]+/g)
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter((s) => s.length >= minChars && !/^[{}[\]();.,:/_-]+$/.test(s));

  if (segments.length < minRepeats) return null;
  const counts = new Map<string, number>();
  for (const seg of segments) {
    const next = (counts.get(seg) ?? 0) + 1;
    if (next >= minRepeats) return seg.slice(0, 64);
    counts.set(seg, next);
  }
  return null;
}

function looksLikeCodeOrMarkup(text: string): boolean {
  return /<!doctype|<html\b|<style\b|<script\b|<div\b|```/i.test(text);
}

/**
 * Strips repeated trailing loop clauses from an interrupted response/thought
 * while preserving the non-looping opening prefix cleanly.
 */
export function trimTrailingLoopContent(text: string, maxChars = 4000): string {
  let trimmed = text.trim();
  if (!trimmed) return '';

  // Scripts without spaces (CJK, Indic conjuncts) degenerate into a repeated
  // character or short phrase run. Cut at the run start when real text precedes it.
  const runMatch = /(.{3,20})\1{4,}/.exec(trimmed);
  if (runMatch && runMatch.index > 0) {
    const prefix = trimmed.slice(0, runMatch.index).trim();
    // Never empty the answer when the repeated run starts after only whitespace.
    if (prefix.length > 0) {
      trimmed = prefix;
    }
  }

  const lines = trimmed.split(/(?<=[.?!;\n।؟。！？])\s*/);
  const seen = new Map<string, number>();
  const kept: string[] = [];

  for (const segment of lines) {
    const key = segment.trim().toLowerCase().replace(/\s+/g, ' ');
    if (key.length >= 20) {
      const next = (seen.get(key) ?? 0) + 1;
      if (next >= 2) break;
      seen.set(key, next);
    }
    if (kept.join(' ').length + segment.length > maxChars) break;
    kept.push(segment);
  }

  return (kept.length > 0 ? kept.join(' ') : trimmed.slice(0, maxChars)).trim();
}

/** Extracts a concise non-looping reasoning prefix for two-phase answer recovery. */
export function salvagePartialReasoning(reasoning: string, maxChars = 340): string {
  const cleaned = trimTrailingLoopContent(reasoning, maxChars * 2);
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars);
  const lastPeriod = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('\n'));
  return (lastPeriod > 120 ? cut.slice(0, lastPeriod + 1) : cut).trim();
}

/**
 * Streaming O(1)-window watchdog that detects runaway thinking budgets,
 * hesitation spirals, degenerate content repetition, and looping tool JSON arguments.
 */
export class StreamingLoopWatchdog {
  private readonly maxReasoningTokens: number;
  private reasoning = '';
  private content = '';
  private toolArgs = '';
  private reasoningChecks = 0;
  private contentChecks = 0;
  private toolArgChecks = 0;

  constructor(thinkingBudgetTokens: number, enforceEstimatedBudget = true) {
    this.maxReasoningTokens = enforceEstimatedBudget
      ? Math.max(64, thinkingBudgetTokens) + 96
      : Number.POSITIVE_INFINITY;
  }

  feedReasoning(chunk: string): WatchdogDecision {
    this.reasoning += chunk;
    this.reasoningChecks += 1;

    const estTokens = Math.ceil(this.reasoning.length / 3.8);
    if (estTokens > this.maxReasoningTokens) {
      return {
        triggered: true,
        reason: 'thinking_budget',
        detail: `Reasoning exceeded ~${this.maxReasoningTokens} tokens client budget`,
      };
    }

    if (this.reasoning.length < 260 || this.reasoningChecks % 6 !== 0) {
      return { triggered: false };
    }

    const tail = this.reasoning.slice(-1100);
    const dupClause = findRepeatedClause(tail);
    if (dupClause) {
      return {
        triggered: true,
        reason: 'thinking_loop',
        detail: `Repeated thought clause detected ("${dupClause}")`,
      };
    }

    const { words, ratio } = computeShingleUniqueness(tail, 5);
    if (words >= 55 && ratio < 0.58) {
      return {
        triggered: true,
        reason: 'thinking_loop',
        detail: `Low 5-gram diversity (${(ratio * 100).toFixed(0)}%) inside thinking stream`,
      };
    }

    const pivots = this.reasoning.match(HESITATION_PIVOTS_RE)?.length ?? 0;
    if (pivots >= 8 && estTokens >= 140) {
      return {
        triggered: true,
        reason: 'thinking_loop',
        detail: `Excessive self-contradiction pivots (${pivots}) inside thinking stream`,
      };
    }

    return { triggered: false };
  }

  feedContent(chunk: string): WatchdogDecision {
    this.content += chunk;
    this.contentChecks += 1;

    if (this.content.length < 260 || this.contentChecks % 6 !== 0) {
      return { triggered: false };
    }

    const tail = this.content.slice(-1000);
    const isCode = looksLikeCodeOrMarkup(this.content);

    // Catches degenerate runs in scripts the word-shingle check cannot tokenize
    // (CJK, Cyrillic, and Indic conjuncts): "刀刀刀…", "सिसा सिसा…", "الكونولول…".
    if (!isCode && (/(.)\1{30,}/.test(tail) || /(.{3,20})\1{4,}/.test(tail))) {
      return {
        triggered: true,
        reason: 'content_loop',
        detail: 'Repeated character or phrase run in output stream',
      };
    }

    const dupClause = findRepeatedClause(tail, {
      minRepeats: isCode ? 4 : 3,
      minChars: isCode ? 34 : 22,
      stripHtmlTags: isCode,
    });
    if (dupClause) {
      return {
        triggered: true,
        reason: 'content_loop',
        detail: `Repeated output clause detected ("${dupClause}")`,
      };
    }

    const { words, ratio } = computeShingleUniqueness(
      isCode ? tail.replace(/<[^>]+>/g, ' ') : tail,
      5,
    );
    if (words >= (isCode ? 90 : 65) && ratio < (isCode ? 0.34 : 0.52)) {
      return {
        triggered: true,
        reason: 'content_loop',
        detail: `Low 5-gram diversity (${(ratio * 100).toFixed(0)}%) in output stream`,
      };
    }

    return { triggered: false };
  }

  feedToolArgs(chunk: string, toolName = ''): WatchdogDecision {
    this.toolArgs += chunk;
    this.toolArgChecks += 1;

    const isWorkspaceWrite = toolName === 'workspace';
    const maxChars = isWorkspaceWrite ? 32_000 : 4_800;
    if (this.toolArgs.length > maxChars) {
      return {
        triggered: true,
        reason: 'tool_args_loop',
        detail: `Tool arguments exceeded ${maxChars.toLocaleString()}-char safety cap`,
      };
    }

    if (this.toolArgs.length < 220 || this.toolArgChecks % 6 !== 0) {
      return { triggered: false };
    }

    const tail = this.toolArgs.slice(-1100);
    const maxNewlines = isWorkspaceWrite ? 28 : 14;
    if (new RegExp(`(\\\\n|\\n){${maxNewlines},}`).test(tail)) {
      return {
        triggered: true,
        reason: 'tool_args_loop',
        detail: 'Degenerate newline repetition inside tool arguments',
      };
    }

    const normalizedTail = tail.replace(/\\n/g, '\n');
    const dupClause = findRepeatedClause(normalizedTail, {
      minRepeats: isWorkspaceWrite ? 4 : 3,
      minChars: isWorkspaceWrite ? 36 : 22,
      stripHtmlTags: isWorkspaceWrite,
    });
    if (dupClause) {
      return {
        triggered: true,
        reason: 'tool_args_loop',
        detail: `Repeated clause inside tool arguments ("${dupClause}")`,
      };
    }

    const plainWordsSource = isWorkspaceWrite
      ? tail.replace(/\\n/g, ' ').replace(/<[^>]+>/g, ' ')
      : tail.replace(/\\n/g, ' ');
    const { words, ratio } = computeShingleUniqueness(plainWordsSource, 5);
    if (words >= (isWorkspaceWrite ? 120 : 55) && ratio < (isWorkspaceWrite ? 0.3 : 0.45)) {
      return {
        triggered: true,
        reason: 'tool_args_loop',
        detail: `Low 5-gram diversity (${(ratio * 100).toFixed(0)}%) in tool arguments`,
      };
    }

    return { triggered: false };
  }
}

function stableStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** Computes a normalized canonical signature for deduplicating identical tool calls within a turn cycle. */
export function canonicalToolSignature(toolName: string, rawArgs: Record<string, unknown>): string {
  if (toolName === 'connector') {
    const healed = normalizeConnectorCall(rawArgs);
    return `connector:${healed.service}.${healed.action}:${stableStringify(healed.args)}`;
  }
  return `${toolName}:${stableStringify(rawArgs)}`;
}

/**
 * Counts completed tool rounds and collects previously executed tool signatures since the last user message
 * so identical/oscillating loops can be broken deterministically with zero extra LLM turns.
 */
export function inspectCurrentTurnToolHistory(messages: readonly ThreadMessage[]): {
  toolRoundsSinceUser: number;
  priorToolSignatures: Set<string>;
  priorToolNames: Set<string>;
} {
  const lastUserIdx = messages.findLastIndex((m) => m.role === 'user');
  const slice = lastUserIdx >= 0 ? messages.slice(lastUserIdx + 1) : messages;

  let toolRoundsSinceUser = 0;
  const priorToolSignatures = new Set<string>();
  const priorToolNames = new Set<string>();

  for (const msg of slice) {
    if (msg.role !== 'assistant') continue;
    const calls = msg.content.filter((part) => part.type === 'tool-call');
    if (calls.length === 0) continue;
    toolRoundsSinceUser += 1;
    for (const part of calls) {
      if (part.type === 'tool-call') {
        priorToolNames.add(part.toolName);
      }
      if (part.type === 'tool-call' && part.result !== undefined) {
        const args =
          part.args && typeof part.args === 'object' && !Array.isArray(part.args)
            ? (part.args as Record<string, unknown>)
            : {};
        priorToolSignatures.add(canonicalToolSignature(part.toolName, args));
      }
    }
  }

  return { toolRoundsSinceUser, priorToolSignatures, priorToolNames };
}

/**
 * Estimates prompt char usage and compacts oldest middle turns if a long conversation approaches
 * the 4,096-token phone KV limit (~10,800 chars prompt budget, preserving system + recent tail).
 */
export function fitChatMessagesToContextBudget<T extends { role: string; content: unknown }>(
  messages: readonly T[],
  maxPromptChars = 10_800,
): T[] {
  const charLen = (m: T): number =>
    typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content ?? '').length;

  const list = [...messages];
  let total = list.reduce((sum, m) => sum + charLen(m), 0);
  if (total <= maxPromptChars || list.length <= 4) return list;

  const startDropIdx = list[0]?.role === 'system' ? 1 : 0;
  while (total > maxPromptChars && list.length - startDropIdx > 4) {
    const removed = list.splice(startDropIdx, 1)[0];
    total -= removed ? charLen(removed) : 0;
  }

  return list;
}

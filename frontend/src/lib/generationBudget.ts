export interface RuntimeTokenLimits {
  contextWindow: number;
  maxGenerationTokens: number | null;
}

const configuredContext = Number(import.meta.env?.VITE_CONTEXT_WINDOW_TOKENS);
const configuredMax = Number(import.meta.env?.VITE_MAX_GENERATION_TOKENS);
export const RUNTIME_TOKEN_LIMITS: RuntimeTokenLimits = {
  contextWindow: Number.isFinite(configuredContext) && configuredContext >= 1024 ? Math.floor(configuredContext) : 4096,
  maxGenerationTokens: Number.isFinite(configuredMax) && configuredMax > 0 ? Math.floor(configuredMax) : null,
};

/** Reserve template overhead and an answer within the configured local runtime. */
export function generationBudget(
  promptTokens: number,
  requestedMaxTokens: number | null,
  thinkingBudgetTokens: number,
  directRecovery = false,
  limits: RuntimeTokenLimits = RUNTIME_TOKEN_LIMITS,
): { maxTokens: number; thinkingTokens: number } {
  const headroom = Math.floor(limits.contextWindow - 128 - promptTokens);
  if (headroom < 64) {
    throw new Error('Conversation exceeds the local context. Start a new chat or shorten the message.');
  }
  const requested = requestedMaxTokens ?? headroom;
  const configuredCap = limits.maxGenerationTokens ?? headroom;
  const recoveryCap = directRecovery ? (limits.maxGenerationTokens ?? 768) : headroom;
  const maxTokens = Math.max(1, Math.min(headroom, Math.floor(requested), configuredCap, recoveryCap));
  return {
    maxTokens,
    thinkingTokens: Math.max(0, Math.min(thinkingBudgetTokens, maxTokens - 512)),
  };
}

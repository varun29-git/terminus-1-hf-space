import {
  type ChatModelAdapter,
  type ChatModelRunResult,
  type ThreadAssistantMessagePart,
  type ThreadMessage,
  type ToolCallMessagePart,
} from '@assistant-ui/react';
import type { ReadonlyJSONObject, ReadonlyJSONValue } from 'assistant-stream/utils';
import type { AssistantPhase } from '@/components/assistant-ui/elements/thinking-indicator';
import {
  getCompactConnectorCheatSheet,
  isConnectorConfirmationRequired,
} from '@/lib/connectors/connectorRegistry';
import {
  InlineThinkSplitter,
  StreamingLoopWatchdog,
  canonicalToolSignature,
  fitChatMessagesToContextBudget,
  inspectCurrentTurnToolHistory,
  salvagePartialReasoning,
  trimTrailingLoopContent,
  type LoopInterruptReason,
} from '@/lib/loopGuard';
import { planStore } from '@/lib/planStore';
import { generationBudget, RUNTIME_TOKEN_LIMITS } from '@/lib/generationBudget';
import { ragClient, type RagMatch } from '@/lib/ragClient';
import { settingsStore, TOOL_CATALOG } from '@/lib/settingsStore';
import { getModelsEndpointUrl, telemetryStore } from '@/lib/telemetryStore';
import { executeToolByName } from '@/lib/tools/executors';
import { MAX_PARALLEL_TOOL_CALLS, selectToolsForTurn } from '@/lib/toolPolicy';
import { workspaceStore } from '@/lib/workspaceStore';
import { usageHeaders, usageTurnId } from '@/lib/usageAnalytics';

interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

type OpenAIUserContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

type OpenAIChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | OpenAIUserContentPart[] }
  | {
    role: 'assistant';
    content: string | null;
    tool_calls?: OpenAIToolCall[];
  }
  | { role: 'tool'; tool_call_id: string; content: string };

interface OpenAIStreamDeltaToolCall {
  index?: number;
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

interface OpenAIStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning?: string | null;
      reasoning_content?: string | null;
      tool_calls?: OpenAIStreamDeltaToolCall[];
    };
    finish_reason?: string | null;
  }>;
  usage?: {
    completion_tokens?: number;
  };
  error?: { message?: string } | string;
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function generateId(prefix = 'call'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatRagContext(matches: RagMatch[]): string {
  const excerpts = matches
    .map((m, idx) => `[${idx + 1}] (${m.fileName}, p. ${m.pageNumber})\n${m.text}`)
    .join('\n\n');
  return `Use the following extracted document excerpts to answer the user's question and cite them inline as [1], [2], [3] where relevant.\n\n${excerpts}`;
}

type ToolSchemaInput = Record<
  string,
  { disabled?: boolean; description?: string; parameters?: unknown }
>;

const UI_STREAM_FLUSH_MS = 35;
let activeWarmupController: AbortController | null = null;
let lastWarmedPrefixKey: string | null = null;

export function abortActivePrefixWarmup(): void {
  if (activeWarmupController) {
    activeWarmupController.abort();
    activeWarmupController = null;
  }
}

export type TerminusProfile = 'advanced' | 'simple';

export const SIMPLE_SYSTEM_PROMPT =
  'You are Compact, a concise and helpful assistant. Reply in the same language the user used. Answer directly in plain text by default; most messages need no tool. Never call a tool unless the user explicitly asks for that action, and never save files unless asked. When an action is requested, use run_python to execute code, web_lookup for web searches and URLs, calculate for exact math, and connector for WhatsApp and other services. For WhatsApp, use connector with service "whatsapp", action "draft", and args {"message": "your message"}.';

/**
 * Always-appended behaviour contract. Kept separate from the editable system
 * prompt so the hosted demo keeps correct language and tool discipline even
 * when a visitor has an older saved prompt in localStorage.
 */
export const BEHAVIOUR_POLICY =
  'Reply in the language of the user\'s latest message, even if earlier messages used a different language. '
  + 'Do not switch to English unless the latest message is in English. '
  + 'Answer directly in plain text by default. Most messages need no tool. '
  + 'Never call a tool unless the user explicitly asks for that action. '
  + 'Never save files or create workspace artifacts unless the user asks.';

export function buildOpenAITools(
  tools?: ToolSchemaInput,
  profile: TerminusProfile = 'advanced',
) {
  const sourceEntries: Array<[string, { disabled?: boolean; description?: string; parameters?: unknown }]> =
    tools
      ? Object.entries(tools)
      : TOOL_CATALOG.map((entry) => [
        entry.name,
        { description: entry.defaultDescription, parameters: entry.parametersSchema },
      ]);

  const hasDocs = ragClient.getState().indexedFiles.length > 0;
  const isOffline = telemetryStore.getState().isOffline;
  const { toolConfigs } = settingsStore.getState();

  return sourceEntries
    .filter(([name, tool]) => {
      if (tool.disabled || tool.parameters === undefined) return false;
      if (profile === 'advanced' && !settingsStore.isToolEnabled(name)) return false;
      if (name === 'search_docs' && !hasDocs) return false;
      if (name === 'web_lookup' && isOffline) return false;
      return true;
    })
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, tool]) => {
      const overrideDescription = profile === 'advanced'
        ? toolConfigs[name as keyof typeof toolConfigs]?.description?.trim()
        : '';
      const description = overrideDescription || tool.description;
      const rawParams = tool.parameters as Record<string, unknown> | undefined;
      const cleanParams =
        rawParams && typeof rawParams === 'object' && !Array.isArray(rawParams)
          ? (() => {
            const { additionalProperties: _, ...rest } = rawParams;
            return rest;
          })()
          : tool.parameters;
      return {
        type: 'function' as const,
        function: {
          name,
          ...(description ? { description } : {}),
          parameters: cleanParams,
        },
      };
    });
}

export function getEffectiveSystemPrompt(profile: TerminusProfile = 'advanced'): string {
  const raw = profile === 'simple'
    ? SIMPLE_SYSTEM_PROMPT
    : settingsStore.getState().systemPrompt.trim();
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateContext = tz ? `Today: ${dateLabel} (${tz}).` : `Today: ${dateLabel}.`;
  const connectorCheatSheet = profile === 'simple' || settingsStore.isToolEnabled('connector')
    ? getCompactConnectorCheatSheet()
    : '';
  const workspaceBlock = profile === 'advanced'
    ? workspaceStore.getPinnedContextBlock(1400)
    : '';
  return [raw, BEHAVIOUR_POLICY, dateContext, connectorCheatSheet, workspaceBlock]
    .filter(Boolean)
    .join('\n');
}

/**
 * Evaluates the static [systemPrompt + enabled tools] prefix once on idle so the first user
 * prompt reuses cached KV entries instead of paying a cold multi-second prefill delay.
 */
export async function warmLocalPrefixCache(): Promise<void> {
  if (telemetryStore.getState().status !== 'idle') return;
  const { modelId: preferredModelId, baseUrl } = telemetryStore.getState();
  if (!baseUrl) return;

  const systemPrompt = getEffectiveSystemPrompt();
  const openAiTools = buildOpenAITools(undefined);
  if (!systemPrompt && openAiTools.length === 0) return;

  const cacheKey = JSON.stringify({ baseUrl, preferredModelId, systemPrompt, openAiTools });
  if (cacheKey === lastWarmedPrefixKey) return;

  abortActivePrefixWarmup();
  const controller = new AbortController();
  activeWarmupController = controller;

  try {
    const modelId = await resolveActiveModelId(preferredModelId, baseUrl, controller.signal);
    const activeBaseUrl = telemetryStore.getState().baseUrl;
    if (controller.signal.aborted || telemetryStore.getState().status !== 'idle') return;

    const messages: OpenAIChatMessage[] = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: '.' });

    const res = await fetch(activeBaseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...usageHeaders(activeBaseUrl, 'warmup') },
      body: JSON.stringify({
        model: modelId,
        messages,
        ...(openAiTools.length > 0 ? { tools: openAiTools } : {}),
        max_tokens: 1,
        temperature: 0,
        reasoning_effort: 'none',
        chat_template_kwargs: { enable_thinking: false },
        stream: false,
      }),
      signal: controller.signal,
    });
    if (res.ok) {
      lastWarmedPrefixKey = cacheKey;
    }
  } catch {
    // Non-fatal background optimization; live requests populate the cache cleanly if aborted.
  } finally {
    if (activeWarmupController === controller) {
      activeWarmupController = null;
    }
  }
}

function collectUserMessageParts(msg: Extract<ThreadMessage, { role: 'user' }>): OpenAIUserContentPart[] {
  const parts: OpenAIUserContentPart[] = [];

  for (const part of msg.content) {
    if (part.type === 'text' && 'text' in part && part.text.length > 0) {
      parts.push({ type: 'text', text: part.text });
    } else if (part.type === 'image' && 'image' in part && typeof part.image === 'string') {
      parts.push({ type: 'image_url', image_url: { url: part.image } });
    }
  }

  for (const att of msg.attachments ?? []) {
    if (!('content' in att) || !Array.isArray(att.content)) continue;
    for (const part of att.content) {
      if (part.type === 'text' && 'text' in part && part.text.length > 0) {
        parts.push({ type: 'text', text: part.text });
      } else if (part.type === 'image' && 'image' in part && typeof part.image === 'string') {
        parts.push({ type: 'image_url', image_url: { url: part.image } });
      }
    }
  }

  return parts;
}

type ScriptKind = 'latin' | 'indic' | 'arabic' | 'cyrillic' | 'cjk' | 'other';

/** Coarse script detection used only to detect a mid-conversation language switch. */
function dominantScript(text: string): ScriptKind {
  let latin = 0;
  let indic = 0;
  let arabic = 0;
  let cyrillic = 0;
  let cjk = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) {
      latin += 1;
    } else if (cp >= 0x0900 && cp <= 0x0d7f) {
      indic += 1;
    } else if (cp >= 0x0600 && cp <= 0x06ff) {
      arabic += 1;
    } else if (cp >= 0x0400 && cp <= 0x04ff) {
      cyrillic += 1;
    } else if (
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0x3040 && cp <= 0x30ff) ||
      (cp >= 0xac00 && cp <= 0xd7af)
    ) {
      cjk += 1;
    }
  }
  const max = Math.max(latin, indic, arabic, cyrillic, cjk);
  if (max === 0) return 'other';
  if (max === latin) return 'latin';
  if (max === indic) return 'indic';
  if (max === arabic) return 'arabic';
  if (max === cyrillic) return 'cyrillic';
  return 'cjk';
}

function toOpenAIMessages(
  messages: readonly ThreadMessage[],
  ragMatches: RagMatch[],
  profile: TerminusProfile,
): OpenAIChatMessage[] {
  const out: OpenAIChatMessage[] = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      const text = msg.content
        .map((part) => (part.type === 'text' && 'text' in part ? part.text : ''))
        .join('');
      if (text.length > 0) {
        out.push({ role: 'system', content: text });
      }
      continue;
    }

    if (msg.role === 'user') {
      const userParts = collectUserMessageParts(msg);
      if (userParts.length === 0) continue;

      const hasImages = userParts.some((p) => p.type === 'image_url');
      if (hasImages) {
        out.push({ role: 'user', content: userParts });
      } else {
        out.push({
          role: 'user',
          content: userParts
            .map((p) => (p.type === 'text' ? p.text : ''))
            .join('\n'),
        });
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const text = msg.content
        .map((part) => (part.type === 'text' && 'text' in part ? part.text : ''))
        .join('');
      const toolCalls = msg.content.filter(
        (part): part is ToolCallMessagePart => part.type === 'tool-call',
      );

      if (text.length > 0 || toolCalls.length > 0) {
        out.push({
          role: 'assistant',
          content: text.length > 0 ? text : null,
          ...(toolCalls.length > 0
            ? {
              tool_calls: toolCalls.map((tc) => ({
                id: tc.toolCallId,
                type: 'function',
                function: {
                  name: tc.toolName,
                  arguments: tc.argsText || JSON.stringify(tc.args ?? {}),
                },
              })),
            }
            : {}),
        });
      }

      for (const tc of toolCalls) {
        if (tc.result !== undefined) {
          out.push({
            role: 'tool',
            tool_call_id: tc.toolCallId,
            content:
              typeof tc.result === 'string' ? tc.result : JSON.stringify(tc.result),
          });
        }
      }
    }
  }

  if (ragMatches.length > 0) {
    const ragContext = formatRagContext(ragMatches);
    const lastUserIdx = out.findLastIndex((m) => m.role === 'user');
    if (lastUserIdx >= 0) {
      const target = out[lastUserIdx] as { role: 'user'; content: string | OpenAIUserContentPart[] };
      if (typeof target.content === 'string') {
        out[lastUserIdx] = {
          role: 'user',
          content: `${ragContext}\n\nQuestion: ${target.content}`,
        };
      } else {
        out[lastUserIdx] = {
          role: 'user',
          content: [{ type: 'text', text: ragContext }, ...target.content],
        };
      }
    }
  }

  const systemPrompt = getEffectiveSystemPrompt(profile);
  if (systemPrompt && !out.some((m) => m.role === 'system')) {
    out.unshift({ role: 'system', content: systemPrompt });
  }

  // This model keeps the previous assistant language even when the user
  // switches. When an English follow-up arrives after a non-Latin turn, insert
  // a short switch exchange so the answer comes back in English. After a tool
  // result the switch exchange alone is not enough, so add a final directive.
  const lastUserIdx = out.findLastIndex((m) => m.role === 'user');
  if (lastUserIdx >= 0) {
    const lastUser = out[lastUserIdx];
    const userText = typeof lastUser?.content === 'string' ? lastUser.content : '';
    const userScript = dominantScript(userText);
    // Any earlier non-Latin assistant turn keeps pulling the model back to that
    // language, even after an English turn in between, so check the whole prefix.
    const hasPriorNonLatinAssistant = out.slice(0, lastUserIdx).some((m) => {
      if (m.role !== 'assistant' || typeof m.content !== 'string') return false;
      const script = dominantScript(m.content);
      return script !== 'latin' && script !== 'other';
    });
    if (userText && userScript === 'latin' && hasPriorNonLatinAssistant) {
      out.splice(
        lastUserIdx,
        0,
        { role: 'user', content: 'Switch to English.' },
        { role: 'assistant', content: 'Understood. I will reply in English from now on.' },
      );
      if (out.at(-1)?.role === 'tool') {
        // A trailing system message is ignored after a tool result; a user
        // turn is what actually resets the answer language.
        out.push({ role: 'user', content: 'Reply in English.' });
      }
    }
  }

  return out;
}

async function resolveActiveModelId(
  preferredModelId: string,
  baseUrl: string,
  signal: AbortSignal,
): Promise<string> {
  if (import.meta.env.VITE_HOSTED_DEMO === 'true') return 'Terminus-1';
  const state = telemetryStore.getState();
  const modelsUrl = getModelsEndpointUrl(baseUrl);
  if (modelsUrl && state.availableModels.length <= 1) {
    const discovered = await telemetryStore.refreshModels(signal);
    if (discovered.includes(preferredModelId)) return preferredModelId;
    if (discovered[0]) return discovered[0];
  }
  return preferredModelId || 'terminus-opd-v16:q4_0';
}

function safeParseJsonObject(raw: string): ReadonlyJSONObject {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ReadonlyJSONObject;
    }
    return { value: parsed as ReadonlyJSONObject[string] };
  } catch {
    if (trimmed.startsWith('{')) {
      const strippedBackslash = trimmed.replace(/\\+$/, '');
      for (const base of [trimmed, strippedBackslash]) {
        for (const suffix of ['"}', '}']) {
          try {
            const repaired = JSON.parse(`${base}${suffix}`) as unknown;
            if (repaired && typeof repaired === 'object' && !Array.isArray(repaired)) {
              return repaired as ReadonlyJSONObject;
            }
          } catch {
            // continue trying repair suffixes
          }
        }
      }
    }
    return { raw: trimmed };
  }
}

type RuntimeToolEntry = {
  disabled?: boolean;
  description?: string;
  parameters?: unknown;
  execute?: (
    args: ReadonlyJSONObject,
    context: {
      toolCallId: string;
      abortSignal: AbortSignal;
      human: (payload: unknown) => Promise<unknown>;
    },
  ) => Promise<ReadonlyJSONValue> | ReadonlyJSONValue;
};

type RuntimeToolRegistry = Record<string, RuntimeToolEntry>;

/**
 * Emits pending tool calls, executes any non-human frontend `execute` handlers,
 * and yields `requires-action` so LocalRuntime either loops with the result or
 * pauses for human confirmation.
 */
async function* emitAndExecuteToolCalls(
  prefixParts: readonly ThreadAssistantMessagePart[],
  toolParts: readonly ToolCallMessagePart[],
  toolsRegistry: RuntimeToolRegistry | undefined,
  abortSignal: AbortSignal,
  ragMatches: RagMatch[],
  profile: TerminusProfile,
): AsyncGenerator<ChatModelRunResult, void> {
  const customMeta =
    ragMatches.length > 0 ? { custom: { ragSources: ragMatches } } : {};
  const registry = toolsRegistry ?? {};
  const hasRegisteredTools = Object.keys(registry).length > 0;

  const needsApproval = (part: ToolCallMessagePart) => {
    if (profile === 'simple') {
      return part.toolName === 'connector' && isConnectorConfirmationRequired(part.args);
    }
    if (!settingsStore.isToolConfirmationRequired(part.toolName)) return false;
    if (part.toolName === 'connector') {
      return isConnectorConfirmationRequired(part.args);
    }
    return true;
  };

  const isAutoTool = (part: ToolCallMessagePart) =>
    (typeof registry[part.toolName]?.execute === 'function' || part.toolName === 'connector') &&
    !needsApproval(part);

  const working: ToolCallMessagePart[] = [...toolParts];
  const hasAutoTools = working.some((part) => isAutoTool(part));

  if (hasAutoTools) {
    telemetryStore.patch({ status: 'tool_executing' });
    planStore.syncToolRun(
      'Active Workflow',
      working.map((part) => ({
        id: part.toolCallId,
        toolName: part.toolName,
        args: part.args,
        status: isAutoTool(part) ? 'active' : 'todo',
      })),
    );
    yield {
      content: [...prefixParts, ...working],
      status: { type: 'running' },
      ...(ragMatches.length > 0 ? { metadata: customMeta } : {}),
    };

    for (let i = 0; i < working.length; i += 1) {
      const part = working[i];
      if (!part || !isAutoTool(part)) continue;
      const execFn = registry[part.toolName]?.execute;

      if (abortSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      let result: ReadonlyJSONValue;
      let isError = false;
      try {
        result =
          typeof execFn === 'function'
            ? await execFn(part.args, {
              toolCallId: part.toolCallId,
              abortSignal,
              human: () =>
                Promise.reject(
                  new Error(`Tool "${part.toolName}" does not accept inline human input`),
                ),
            })
            : ((await executeToolByName(part.toolName, part.args, {
              abortSignal,
            })) as ReadonlyJSONValue);
        if (
          result &&
          typeof result === 'object' &&
          !Array.isArray(result) &&
          (result as { ok?: unknown }).ok === false
        ) {
          isError = true;
        }
      } catch (err) {
        if (isAbortError(err)) throw err;
        isError = true;
        result = {
          ok: false,
          status: 'Tool execution failed',
          error: err instanceof Error ? err.message : String(err),
        };
      }

      if (abortSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      working[i] = { ...part, result, isError };
      planStore.syncToolRun('Active Workflow', [
        {
          id: part.toolCallId,
          toolName: part.toolName,
          args: part.args,
          status: 'done',
        },
      ]);
    }
  } else if (hasRegisteredTools) {
    planStore.syncToolRun(
      'Awaiting Confirmation',
      working.map((part) => ({
        id: part.toolCallId,
        toolName: part.toolName,
        args: part.args,
        status: part.result !== undefined ? 'done' : 'active',
      })),
    );
    for (let i = 0; i < working.length; i += 1) {
      const part = working[i];
      if (!part) continue;
      if (
        part.result === undefined &&
        !needsApproval(part) &&
        typeof registry[part.toolName]?.execute !== 'function' &&
        part.toolName !== 'connector'
      ) {
        working[i] = {
          ...part,
          result: {
            ok: false,
            status: 'Unsupported tool',
            error: `Tool "${part.toolName}" is not registered with a local executor.`,
          },
          isError: true,
        };
      }
    }
  } else {
    telemetryStore.patch({ status: 'tool_executing' });
  }

  yield {
    content: [...prefixParts, ...working],
    status: { type: 'requires-action', reason: 'tool-calls' },
    metadata: {
      steps: [{ usage: undefined }],
      ...customMeta,
    },
  };
}

const TOOL_STREAM_FLUSH_MS = 200;
const STREAM_IDLE_STALL_MS = 20_000;
const REASONING_BUDGET_SENTINEL = 'Stopping thought here to answer directly.';

/**
 * Removes raw tool-call markup that the chat template can leak into the text
 * channel when the model decides to call a tool but the server does not parse
 * it (for example when `tool_choice` is set). Visitors should never see
 * `<tool_call>` / `<arg_key>` fragments in the answer.
 */
function stripRawToolMarkup(text: string): string {
  return text
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
    .replace(/<\|tool_call\|>[\s\S]*?(?:<\|end_tool_call\|>|$)/gi, '')
    .replace(/<\/?(?:tool_call|arg_key|arg_value|tool_sep)>/gi, '')
    .replace(/<\|[^>]*\|>/g, '');
}

function cleanVisibleText(text: string, trimPartialTail = false): string {
  return stripRawToolMarkup(stripBudgetSentinel(text, trimPartialTail));
}

function stripBudgetSentinel(text: string, trimPartialTail = false): string {
  let clean = text.replace(/\r?\n?Stopping thought here to answer directly\.?/g, '');
  if (trimPartialTail) {
    const lowerClean = clean.toLowerCase();
    const lowerSentinel = REASONING_BUDGET_SENTINEL.toLowerCase();
    for (let len = Math.min(clean.length, lowerSentinel.length - 1); len >= 8; len -= 1) {
      if (lowerSentinel.startsWith(lowerClean.slice(-len))) {
        clean = clean.slice(0, clean.length - len).replace(/\r?\n$/, '');
        break;
      }
    }
  }
  return clean;
}

interface StreamAttemptParams {
  usageTurn?: string;
  baseUrl: string;
  modelId: string;
  messages: OpenAIChatMessage[];
  openAiTools: ReturnType<typeof buildOpenAITools>;
  thinkingEnabled: boolean;
  thinkingBudgetOverride?: number;
  forceDirectAnswer: boolean;
  ragMatches: RagMatch[];
  abortSignal: AbortSignal;
  initialReasoning?: string;
  markToken: (completionTokens?: number) => void;
  onPhaseChange: (phase: AssistantPhase) => void;
}

interface StreamAttemptResult {
  abortedByHttpFailure: boolean;
  accumulatedText: string;
  accumulatedReasoning: string;
  bufferedTools: ToolCallMessagePart[];
  finishReason: string | null;
  interruptedReason?: LoopInterruptReason;
  interruptedDetail?: string;
}

async function* streamCompletionAttempt(
  params: StreamAttemptParams,
): AsyncGenerator<ChatModelRunResult, StreamAttemptResult> {
  const {
    baseUrl,
    modelId,
    messages,
    openAiTools,
    thinkingEnabled,
    thinkingBudgetOverride,
    forceDirectAnswer,
    ragMatches,
    abortSignal,
    initialReasoning = '',
    markToken,
    onPhaseChange,
  } = params;

  const liveSettings = settingsStore.getState();
  const requestedThinkingBudget = Math.max(64, thinkingBudgetOverride ?? liveSettings.thinkingBudgetTokens);
  const promptCharBudget = RUNTIME_TOKEN_LIMITS.maxGenerationTokens === null ? undefined : Math.max(
    2048,
    (RUNTIME_TOKEN_LIMITS.contextWindow - RUNTIME_TOKEN_LIMITS.maxGenerationTokens - 128) * 3.4
      - JSON.stringify(openAiTools).length,
  );
  const fittedMessages = fitChatMessagesToContextBudget(messages, promptCharBudget);
  const estPromptChars =
    fittedMessages.reduce(
      (sum, m) => sum + (typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content).length),
      0,
    ) + JSON.stringify(openAiTools).length;
  const estPromptTokens = Math.ceil(estPromptChars / 3.4);
  const { maxTokens: maxTokensCap, thinkingTokens: effectiveBudget } = generationBudget(
    estPromptTokens, liveSettings.maxTokens, requestedThinkingBudget, forceDirectAnswer,
  );
  const useReasoning = thinkingEnabled && !forceDirectAnswer && effectiveBudget >= 64;

  const requestBody: Record<string, unknown> = {
    model: modelId,
    messages: fittedMessages,
    temperature: liveSettings.temperature,
    top_p: liveSettings.topP,
    max_tokens: maxTokensCap,
    reasoning_format: 'deepseek',
    chat_template_kwargs: { enable_thinking: useReasoning, reasoning_effort: useReasoning ? (effectiveBudget <= 512 ? 'low' : 'high') : 'none' },
    ...(openAiTools.length > 0 ? { tools: openAiTools } : {}),
    ...(useReasoning
      ? {
        reasoning_effort: effectiveBudget <= 512 ? 'low' : 'high',
        reasoning_budget: effectiveBudget,
        thinking_budget_tokens: effectiveBudget,
        reasoning_budget_message: `\n${REASONING_BUDGET_SENTINEL}`,
      }
      : { reasoning_effort: 'none' }),
    stream: true,
    stream_options: { include_usage: true },
  };

  settingsStore.setLastDebug({
    timestamp: new Date().toISOString(),
    url: baseUrl,
    modelId,
    thinkingEnabled: useReasoning,
    toolNamesSent: openAiTools.map((t) => t.function.name),
    payload: requestBody,
  });

  const streamController = new AbortController();
  const forwardCallerAbort = () => streamController.abort();
  abortSignal.addEventListener('abort', forwardCallerAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...usageHeaders(baseUrl, 'chat', params.usageTurn) },
      body: JSON.stringify(requestBody),
      signal: streamController.signal,
    });
  } catch (err) {
    abortSignal.removeEventListener('abort', forwardCallerAbort);
    if (isAbortError(err)) throw err;
    const unreachableMsg = `Local model "${modelId}" is not reachable at ${baseUrl}. Ensure Ollama or your local OpenAI-compatible runtime is running.`;
    telemetryStore.patch({ status: 'error', lastError: unreachableMsg });
    yield {
      content: [{ type: 'text', text: unreachableMsg }],
      status: { type: 'complete', reason: 'stop' },
    };
    return {
      abortedByHttpFailure: true,
      accumulatedText: unreachableMsg,
      accumulatedReasoning: initialReasoning,
      bufferedTools: [],
      finishReason: 'error',
    };
  }

  if (!response.ok) {
    abortSignal.removeEventListener('abort', forwardCallerAbort);
    let detail = `HTTP ${response.status}`;
    try {
      const txt = await response.text();
      if (txt) detail = txt.slice(0, 240);
    } catch {
      // ignore body read error
    }
    const httpError = `Local model "${modelId}" at ${baseUrl} returned an error (${detail}).`;
    telemetryStore.patch({ status: 'error', lastError: httpError });
    yield {
      content: [{ type: 'text', text: httpError }],
      status: { type: 'complete', reason: 'stop' },
    };
    return {
      abortedByHttpFailure: true,
      accumulatedText: httpError,
      accumulatedReasoning: initialReasoning,
      bufferedTools: [],
      finishReason: 'error',
    };
  }

  if (!response.body) {
    abortSignal.removeEventListener('abort', forwardCallerAbort);
    const emptyBodyMsg = `Local model "${modelId}" at ${baseUrl} did not return a response stream.`;
    telemetryStore.patch({ status: 'error', lastError: emptyBodyMsg });
    yield {
      content: [{ type: 'text', text: emptyBodyMsg }],
      status: { type: 'complete', reason: 'stop' },
    };
    return {
      abortedByHttpFailure: true,
      accumulatedText: emptyBodyMsg,
      accumulatedReasoning: initialReasoning,
      bufferedTools: [],
      finishReason: 'error',
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  // The backend counts actual tokens and closes thinking before generating the answer.
  // A second character-based budget here used to abort that transition prematurely.
  const watchdog = new StreamingLoopWatchdog(effectiveBudget, false);
  // With structured server extraction, a first content delta can be an immediate
  // final answer with no reasoning at all. Assume a prefilled thought only for raw output.
  const thinkSplitter = new InlineThinkSplitter(useReasoning && requestBody.reasoning_format === 'none');
  let hasStructuredReasoning = false;

  let buffer = '';
  let accumulatedText = '';
  let accumulatedReasoning = initialReasoning;
  let finishReason: string | null = null;
  let doneReceived = false;
  let interruptedReason: LoopInterruptReason | undefined;
  let interruptedDetail: string | undefined;

  const toolBuffers = new Map<
    number,
    { id: string; name: string; argumentsText: string }
  >();

  const buildTextParts = (): ThreadAssistantMessagePart[] => {
    const parts: ThreadAssistantMessagePart[] = [];
    const cleanReasoning = stripBudgetSentinel(accumulatedReasoning, true).trimEnd();
    const cleanText = cleanVisibleText(accumulatedText, true);
    if (thinkingEnabled && cleanReasoning.length > 0) {
      parts.push({ type: 'reasoning', text: cleanReasoning });
    }
    if (cleanText.length > 0) {
      parts.push({ type: 'text', text: cleanText });
    }
    if (!interruptedReason && toolBuffers.size > 0) {
      const ordered = [...toolBuffers.entries()].sort(([a], [b]) => a - b);
      for (const [, buf] of ordered) {
        if (!buf.name) continue;
        parts.push({
          type: 'tool-call',
          toolCallId: buf.id,
          toolName: buf.name,
          args: {},
          argsText: buf.argumentsText || '{}',
        });
      }
    }
    return parts;
  };

  let lastYieldAt = 0;
  let pendingYield = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;

  const readChunkWithStallGuard = () =>
    new Promise<Awaited<ReturnType<typeof reader.read>> | { stall: true }>((resolve, reject) => {
      stallTimer = setTimeout(() => resolve({ stall: true }), STREAM_IDLE_STALL_MS);
      reader.read().then(
        (chunk) => {
          if (stallTimer !== undefined) clearTimeout(stallTimer);
          resolve(chunk);
        },
        (err) => {
          if (stallTimer !== undefined) clearTimeout(stallTimer);
          reject(err);
        },
      );
    });

  try {
    while (!doneReceived && !interruptedReason) {
      if (abortSignal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw new DOMException('Aborted', 'AbortError');
      }

      const chunkOrStall = await readChunkWithStallGuard();
      if ('stall' in chunkOrStall) {
        interruptedReason = 'stream_stall';
        interruptedDetail = `No tokens received for ${Math.round(STREAM_IDLE_STALL_MS / 1000)}s`;
        streamController.abort();
        await reader.cancel().catch(() => undefined);
        break;
      }
      const { value, done } = chunkOrStall;
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '').trim();
        if (!line || line.startsWith(':') || !line.startsWith('data:')) {
          continue;
        }

        const payloadStr = line.slice(5).trim();
        if (payloadStr === '[DONE]') {
          doneReceived = true;
          break;
        }

        let parsed: OpenAIStreamChunk;
        try {
          parsed = JSON.parse(payloadStr) as OpenAIStreamChunk;
        } catch {
          continue;
        }

        if (parsed.error) {
          const msg =
            typeof parsed.error === 'string'
              ? parsed.error
              : parsed.error.message ?? 'Stream error';
          throw new Error(msg);
        }

        const completionTokens =
          typeof parsed.usage?.completion_tokens === 'number' && parsed.usage.completion_tokens > 0
            ? parsed.usage.completion_tokens
            : undefined;

        const choice = parsed.choices?.[0];
        if (!choice) {
          if (completionTokens !== undefined) markToken(completionTokens);
          continue;
        }

        if (choice.finish_reason) {
          finishReason = choice.finish_reason;
        }

        const delta = choice.delta;
        if (!delta) {
          if (completionTokens !== undefined) markToken(completionTokens);
          continue;
        }

        let updated = false;
        let immediateYield = false;
        let toolArgsStreaming = false;

        const deltaReasoning =
          typeof delta.reasoning === 'string' && delta.reasoning.length > 0
            ? delta.reasoning
            : typeof delta.reasoning_content === 'string'
              ? delta.reasoning_content
              : '';
        if (deltaReasoning.length > 0 && !hasStructuredReasoning) {
          hasStructuredReasoning = true;
          thinkSplitter.useStructuredReasoning();
        }
        const split =
          typeof delta.content === 'string' && delta.content.length > 0
            ? thinkSplitter.push(delta.content)
            : { reasoning: '', content: '' };

        const reasoningChunk = deltaReasoning + split.reasoning;
        if (reasoningChunk.length > 0) {
          const decision = watchdog.feedReasoning(reasoningChunk);
          if (thinkingEnabled) {
            accumulatedReasoning += reasoningChunk;
            markToken(completionTokens);
            updated = true;
          }
          if (decision.triggered) {
            interruptedReason = decision.reason;
            interruptedDetail = decision.detail;
            streamController.abort();
            await reader.cancel().catch(() => undefined);
            break;
          }
        }

        if (split.content.length > 0) {
          const decision = watchdog.feedContent(split.content);
          if (decision.triggered) {
            interruptedReason = decision.reason;
            interruptedDetail = decision.detail;
            streamController.abort();
            await reader.cancel().catch(() => undefined);
            break;
          }
          if (accumulatedText.length === 0) {
            immediateYield = true;
          }
          accumulatedText += split.content;
          onPhaseChange('streaming');
          markToken(completionTokens);
          updated = true;
        }

        if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) {
          for (const tcDelta of delta.tool_calls) {
            const idx = typeof tcDelta.index === 'number' ? tcDelta.index : 0;
            const existing = toolBuffers.get(idx) ?? {
              id: tcDelta.id ?? generateId('call'),
              name: '',
              argumentsText: '',
            };
            if (tcDelta.id) existing.id = tcDelta.id;
            if (tcDelta.function?.name) existing.name += tcDelta.function.name;
            if (tcDelta.function?.arguments) {
              existing.argumentsText += tcDelta.function.arguments;
              const argDecision = watchdog.feedToolArgs(tcDelta.function.arguments, existing.name);
              if (argDecision.triggered) {
                interruptedReason = argDecision.reason;
                interruptedDetail = argDecision.detail;
                streamController.abort();
                await reader.cancel().catch(() => undefined);
                break;
              }
            }
            toolBuffers.set(idx, existing);
            toolArgsStreaming = true;
            if (existing.argumentsText.length <= 24) {
              immediateYield = true;
            }
          }
          if (interruptedReason) break;
          onPhaseChange('generating');
          markToken(completionTokens);
          updated = true;
        }

        if (updated) {
          const now = performance.now();
          const flushInterval = toolArgsStreaming ? TOOL_STREAM_FLUSH_MS : UI_STREAM_FLUSH_MS;
          if (lastYieldAt === 0 || immediateYield || now - lastYieldAt >= flushInterval) {
            const parts = buildTextParts();
            if (parts.length > 0) {
              yield {
                content: parts,
                ...(ragMatches.length > 0
                  ? { metadata: { custom: { ragSources: ragMatches } } }
                  : {}),
              };
              lastYieldAt = now;
              pendingYield = false;
            }
          } else {
            pendingYield = true;
          }
        }
      }
    }

    const flushed = thinkSplitter.flush();
    if (!interruptedReason && flushed.reasoning && thinkingEnabled) {
      accumulatedReasoning += flushed.reasoning;
      pendingYield = true;
    }
    if (!interruptedReason && flushed.content) {
      accumulatedText += flushed.content;
      pendingYield = true;
    }

    if (pendingYield) {
      const parts = buildTextParts();
      if (parts.length > 0) {
        yield {
          content: parts,
          ...(ragMatches.length > 0
            ? { metadata: { custom: { ragSources: ragMatches } } }
            : {}),
        };
      }
    }
  } catch (err) {
    if (abortSignal.aborted) throw err;
    if (!interruptedReason || !isAbortError(err)) throw err;
  } finally {
    if (stallTimer !== undefined) clearTimeout(stallTimer);
    abortSignal.removeEventListener('abort', forwardCallerAbort);
    reader.releaseLock();
  }

  const bufferedTools: ToolCallMessagePart[] = [];
  if (!interruptedReason && toolBuffers.size > 0) {
    const ordered = [...toolBuffers.entries()].sort(([a], [b]) => a - b);
    const seenSignatures = new Set<string>();
    for (const [, buf] of ordered) {
      if (!buf.name) continue;
      const args = safeParseJsonObject(buf.argumentsText);
      const signature = canonicalToolSignature(buf.name, args as Record<string, unknown>);
      if (seenSignatures.has(signature)) continue;
      seenSignatures.add(signature);
      bufferedTools.push({
        type: 'tool-call',
        toolCallId: buf.id || generateId('call'),
        toolName: buf.name,
        args,
        argsText: buf.argumentsText || '{}',
      });
      if (bufferedTools.length >= MAX_PARALLEL_TOOL_CALLS) break;
    }
  }

  return {
    abortedByHttpFailure: false,
    accumulatedText: cleanVisibleText(accumulatedText).trimEnd(),
    accumulatedReasoning: stripBudgetSentinel(accumulatedReasoning).trimEnd(),
    bufferedTools,
    finishReason,
    ...(interruptedReason ? { interruptedReason } : {}),
    ...(interruptedDetail ? { interruptedDetail } : {}),
  };
}

export interface TerminusAdapterOptions {
  profile?: TerminusProfile;
  getThinkingEnabled: () => boolean;
  onPhaseChange: (phase: AssistantPhase) => void;
  onError: (error: string | null) => void;
}

export function createTerminusAdapter(options: TerminusAdapterOptions): ChatModelAdapter {
  const profile = options.profile ?? 'advanced';
  return {
    async *run({ messages, abortSignal, context, unstable_getMessage }) {
      abortActivePrefixWarmup();
      const startTime = performance.now();
      let firstTokenAt: number | null = null;
      let chunkCounter = 0;
      let reportedCompletionTokens: number | null = null;

      const markToken = (completionTokens?: number) => {
        if (typeof completionTokens === 'number' && completionTokens > 0) {
          reportedCompletionTokens = completionTokens;
        }
        const now = performance.now();
        if (firstTokenAt === null) {
          firstTokenAt = now;
          telemetryStore.patch({
            ttftMs: Math.max(1, Math.round(now - startTime)),
            status: 'streaming',
          });
        }
        chunkCounter += 1;
        if (chunkCounter >= 2 && firstTokenAt !== null) {
          const elapsedSec = Math.max((now - firstTokenAt) / 1000, 0.005);
          const count = reportedCompletionTokens ?? chunkCounter - 1;
          const tps = Number((count / elapsedSec).toFixed(1));
          telemetryStore.patch({ tokensPerSec: tps });
        }
      };

      const initialThinkingEnabled = options.getThinkingEnabled();
      options.onError(null);
      options.onPhaseChange(initialThinkingEnabled ? 'thinking' : 'generating');
      telemetryStore.patch({
        status: 'prefill',
        ttftMs: null,
        tokensPerSec: 0,
        lastError: null,
      });

      let hadError = false;

      try {
        const currentAssistantMsg =
          typeof unstable_getMessage === 'function' ? unstable_getMessage() : undefined;
        const lastMsg = messages.at(-1);

        const settledFromCurrent =
          currentAssistantMsg?.role === 'assistant'
            ? currentAssistantMsg.content.filter(
              (p): p is ToolCallMessagePart =>
                p.type === 'tool-call' && p.result !== undefined,
            )
            : [];
        const settledFromHistory =
          lastMsg?.role === 'assistant'
            ? lastMsg.content.filter(
              (p): p is ToolCallMessagePart =>
                p.type === 'tool-call' && p.result !== undefined,
            )
            : [];

        const isToolFollowup =
          settledFromCurrent.length > 0 || settledFromHistory.length > 0;
        if (!isToolFollowup) {
          planStore.clear();
        }
        const conversationMessages =
          currentAssistantMsg?.role === 'assistant' &&
            settledFromCurrent.length > 0 &&
            lastMsg?.id !== currentAssistantMsg.id
            ? [...messages, currentAssistantMsg]
            : messages;

        const usageTurn = usageTurnId([...conversationMessages].reverse().find((m) => m.role === 'user')?.id);

        // The latest user message drives both document retrieval and tool gating.
        // It stays the same across tool-result follow-ups, so the gated tool set
        // is stable for the whole turn.
        const lastUserText = [...conversationMessages]
          .reverse()
          .find((m) => m.role === 'user')
          ?.content.filter((part): part is { type: 'text'; text: string } => part.type === 'text')
          .map((part) => part.text)
          .join(' ')
          .trim() ?? '';

        let ragMatches: RagMatch[] = [];
        const currentRagState = ragClient.getState();
        if (
          profile === 'advanced' &&
          !isToolFollowup &&
          currentRagState.status === 'ready' &&
          currentRagState.indexedFiles.length > 0
        ) {
          if (lastUserText) {
            options.onPhaseChange('searching_docs');
            ragMatches = await ragClient.search(lastUserText);
            if (ragMatches.length === 0) {
              options.onPhaseChange(
                options.getThinkingEnabled() ? 'thinking' : 'generating',
              );
            }
          }
        }

        const { modelId: preferredModelId, baseUrl: initialBaseUrl } = telemetryStore.getState();
        const modelId = await resolveActiveModelId(
          preferredModelId,
          initialBaseUrl,
          abortSignal,
        );
        const baseUrl = telemetryStore.getState().baseUrl;
        const openAiMessages = toOpenAIMessages(
          conversationMessages,
          ragMatches,
          profile,
        );
        const availableTools = buildOpenAITools(
          context.tools as Record<
            string,
            { disabled?: boolean; description?: string; parameters?: unknown }
          >,
          profile,
        );

        // Send only the tools the latest user message actually needs. With no
        // match we send no tools at all, which is the only reliable way to stop
        // this model from calling run_python / web_lookup / workspace for
        // ordinary chat, poems, summaries, and general knowledge.
        const gatedToolNames = selectToolsForTurn(
          lastUserText,
          availableTools.map((tool) => tool.function.name),
          {
            hasDocs: ragClient.getState().indexedFiles.length > 0,
            isOffline: telemetryStore.getState().isOffline,
          },
        );
        const rawTools = availableTools.filter((tool) =>
          gatedToolNames.includes(tool.function.name as (typeof gatedToolNames)[number]),
        );

        const liveSettings = settingsStore.getState();
        const thinkingEnabled = options.getThinkingEnabled();
        const { toolRoundsSinceUser, priorToolSignatures, priorToolNames } =
          inspectCurrentTurnToolHistory(conversationMessages);

        // Decay thinking budget cleanly across tool hops so multi-step cowork flows stay responsive on mobile.
        // Hard-cap the loop at three tool rounds regardless of the saved maxSteps setting.
        // A web search is one-shot: after the first result the model must answer
        // from it instead of re-searching with slightly different queries.
        const alreadySearched = priorToolNames.has('web_lookup');
        const approachingStepLimit =
          alreadySearched ||
          toolRoundsSinceUser >= Math.min(3, Math.max(2, liveSettings.maxSteps - 1));
        const hopThinkingBudget =
          toolRoundsSinceUser === 0
            ? liveSettings.thinkingBudgetTokens
            : Math.min(liveSettings.thinkingBudgetTokens, 160);
        const forceNoThinkOnHop = approachingStepLimit || toolRoundsSinceUser >= 2;
        const pass1Messages: OpenAIChatMessage[] = approachingStepLimit
          ? [
            ...openAiMessages,
            {
              role: 'user',
              content:
                'Summarize the tool results gathered above directly and concisely. Do not call additional tools.',
            },
          ]
          : openAiMessages;
        const pass1Tools = approachingStepLimit ? [] : rawTools;

        let attempt = yield* streamCompletionAttempt({
          usageTurn,
          baseUrl,
          modelId,
          messages: pass1Messages,
          openAiTools: pass1Tools,
          thinkingEnabled,
          thinkingBudgetOverride: hopThinkingBudget,
          forceDirectAnswer: forceNoThinkOnHop,
          ragMatches,
          abortSignal,
          markToken,
          onPhaseChange: options.onPhaseChange,
        });


        if (attempt.abortedByHttpFailure) {
          hadError = true;
          options.onError(attempt.accumulatedText);
          return;
        }

        // Two-Phase Recovery: if thinking looped/capped, tool args looped, or stream stalled before visible answer,
        // salvage partial reasoning and re-run directly with `reasoning_effort: 'none'`.
        const needsRecovery =
          attempt.interruptedReason === 'thinking_budget' ||
          attempt.interruptedReason === 'thinking_loop' ||
          attempt.interruptedReason === 'tool_args_loop' ||
          attempt.interruptedReason === 'stream_stall' ||
          attempt.finishReason === 'length';
        if (
          needsRecovery &&
          attempt.accumulatedText.trim().length === 0 &&
          attempt.bufferedTools.length === 0
        ) {
          const isToolArgsLoop = attempt.interruptedReason === 'tool_args_loop';
          const salvaged = salvagePartialReasoning(attempt.accumulatedReasoning);
          const guardNote = `[Loop Guard: ${attempt.interruptedDetail ?? 'stream interrupted'} — switched to direct completion]`;
          const recoveredReasoning = [salvaged, guardNote].filter(Boolean).join('\n\n');
          options.onPhaseChange('generating');

          const steeringText = isToolArgsLoop
            ? 'Previous tool argument JSON looped and was cancelled. Answer the user concisely in plain text or ask briefly for shorter parameters.'
            : salvaged
              ? `Draft analysis so far:\n${salvaged}\n\nProvide only the direct, accurate final answer or required tool call now without further internal debate.`
              : 'Provide only the direct, accurate final answer or required tool call now without further internal debate.';

          const recoveryMessages: OpenAIChatMessage[] = [
            ...pass1Messages,
            { role: 'user', content: steeringText },
          ];

          attempt = yield* streamCompletionAttempt({
            usageTurn,
            baseUrl,
            modelId,
            messages: recoveryMessages,
            openAiTools: isToolArgsLoop ? [] : pass1Tools,
            thinkingEnabled,
            forceDirectAnswer: true,
            ragMatches,
            abortSignal,
            initialReasoning: recoveredReasoning,
            markToken,
            onPhaseChange: options.onPhaseChange,
          });

          if (attempt.abortedByHttpFailure) {
            hadError = true;
            options.onError(attempt.accumulatedText);
            return;
          }

          // Last resort: the direct recovery can still stall or return only a
          // tool call. Retry once with no thinking and no tools so the visitor
          // gets an answer instead of an empty bubble.
          if (attempt.accumulatedText.trim().length === 0 && attempt.bufferedTools.length === 0) {
            attempt = yield* streamCompletionAttempt({
              usageTurn,
              baseUrl,
              modelId,
              messages: [
                ...pass1Messages,
                {
                  role: 'user',
                  content: 'Answer the user directly in plain text now. Do not think and do not call tools.',
                },
              ],
              openAiTools: [],
              thinkingEnabled: false,
              forceDirectAnswer: true,
              ragMatches,
              abortSignal,
              markToken,
              onPhaseChange: options.onPhaseChange,
            });
            if (attempt.abortedByHttpFailure) {
              hadError = true;
              options.onError(attempt.accumulatedText);
              return;
            }
          }
        }

        // If degenerate repetition occurred inside response text itself, trim repeated tail cleanly.
        if (attempt.interruptedReason === 'content_loop') {
          const cleanText =
            trimTrailingLoopContent(attempt.accumulatedText) || attempt.accumulatedText;
          const parts: ThreadAssistantMessagePart[] = [];
          if (thinkingEnabled && attempt.accumulatedReasoning.length > 0) {
            parts.push({ type: 'reasoning', text: attempt.accumulatedReasoning });
          }
          if (cleanText) {
            parts.push({ type: 'text', text: cleanText });
          }
          if (parts.length > 0) {
            yield {
              content: parts,
              status: { type: 'complete', reason: 'stop' },
            };
          }
          settingsStore.patchLastDebugSummary(
            `content_loop_trimmed · ${attempt.interruptedDetail ?? ''}`,
          );
          return;
        }

        // Duplicate Tool-Loop Breaker: if model keeps invoking identical already-executed tools, synthesize directly.
        if (attempt.bufferedTools.length > 0) {
          const allRepeated = attempt.bufferedTools.every((part) => {
            const args =
              part.args && typeof part.args === 'object' && !Array.isArray(part.args)
                ? (part.args as Record<string, unknown>)
                : {};
            return priorToolSignatures.has(canonicalToolSignature(part.toolName, args));
          });

          if (allRepeated) {
            options.onPhaseChange('generating');
            const synthesisAttempt = yield* streamCompletionAttempt({
              usageTurn,
              baseUrl,
              modelId,
              messages: [
                ...openAiMessages,
                {
                  role: 'user',
                  content:
                    'Those exact tool calls already ran above. Do not repeat them — summarize the final answer from the existing results now.',
                },
              ],
              openAiTools: [],
              thinkingEnabled,
              forceDirectAnswer: true,
              ragMatches,
              abortSignal,
              initialReasoning: attempt.accumulatedReasoning,
              markToken,
              onPhaseChange: options.onPhaseChange,
            });
            settingsStore.patchLastDebugSummary(
              `tool_loop_broken (${attempt.bufferedTools.map((t) => t.toolName).join(', ')}) · ${synthesisAttempt.finishReason ?? 'complete'}`,
            );
            return;
          }
        }

        const finalParts: ThreadAssistantMessagePart[] = [];
        if (thinkingEnabled && attempt.accumulatedReasoning.length > 0) {
          finalParts.push({ type: 'reasoning', text: attempt.accumulatedReasoning });
        }
        if (attempt.accumulatedText.length > 0) {
          finalParts.push({ type: 'text', text: attempt.accumulatedText });
        }

        if (
          attempt.bufferedTools.length > 0 &&
          (attempt.finishReason === 'tool_calls' || attempt.bufferedTools.length > 0)
        ) {
          settingsStore.patchLastDebugSummary(
            `tool_calls (${attempt.bufferedTools.map((t) => t.toolName).join(', ')})`,
          );
          yield* emitAndExecuteToolCalls(
            finalParts,
            attempt.bufferedTools,
            context.tools as RuntimeToolRegistry | undefined,
            abortSignal,
            ragMatches,
            profile,
          );
        } else {
          if (finalParts.length === 0) {
            finalParts.push({
              type: 'text',
              text: 'The model did not return an answer. Please try again.',
            });
          }
          const snap = telemetryStore.getState();
          settingsStore.patchLastDebugSummary(
            `${attempt.finishReason ?? 'complete'} · TTFT ${snap.ttftMs ?? '--'}ms · ${snap.tokensPerSec} tok/s`,
          );
          yield {
            content: finalParts,
            status: attempt.finishReason === 'length'
              ? { type: 'incomplete', reason: 'length' }
              : { type: 'complete', reason: 'stop' },
          };
        }
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        hadError = true;
        const messageText =
          err instanceof Error ? err.message : 'Unexpected inference error.';
        settingsStore.patchLastDebugSummary(`error: ${messageText}`);
        telemetryStore.patch({ status: 'error', lastError: messageText });
        options.onError(messageText);
        yield {
          status: {
            type: 'incomplete',
            reason: 'error',
            error: { code: 'unknown', message: messageText },
          },
        };
      } finally {
        options.onPhaseChange('idle');
        if (!hadError) {
          telemetryStore.patch({ status: 'idle' });
        }
      }
    },
  };
}

import { compactExternalPayload } from '@/lib/connectors/projections';

export interface McpToolSchemaSummary {
  name: string;
  description: string;
  requiredArgs: string[];
  argHints: Record<string, string>;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  bearerToken?: string;
  enabled: boolean;
  tools: McpToolSchemaSummary[];
  lastSyncedAt?: string;
  lastError?: string;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: unknown;
  error?: { code?: number; message?: string };
}

const sessionIdByUrl = new Map<string, string>();
let rpcSeq = 1;

function parseSseJsonRpc(rawText: string): JsonRpcResponse | null {
  let latest: JsonRpcResponse | null = null;
  for (const line of rawText.split('\n')) {
    const trimmed = line.replace(/\r$/, '').trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload) as JsonRpcResponse;
      if (parsed.result !== undefined || parsed.error !== undefined) {
        latest = parsed;
      }
    } catch {
      // Ignore partial SSE lines.
    }
  }
  return latest;
}

async function sendMcpRpc(
  serverUrl: string,
  bearerToken: string | undefined,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<unknown> {
  const url = serverUrl.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (bearerToken?.trim()) {
    headers.Authorization = `Bearer ${bearerToken.trim()}`;
  }
  const existingSession = sessionIdByUrl.get(url);
  if (existingSession) {
    headers['Mcp-Session-Id'] = existingSession;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: rpcSeq++,
      method,
      params,
    }),
    signal,
  });

  const nextSession = res.headers.get('Mcp-Session-Id') ?? res.headers.get('mcp-session-id');
  if (nextSession) {
    sessionIdByUrl.set(url, nextSession);
  }

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`MCP HTTP ${res.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`);
  }

  const contentType = res.headers.get('Content-Type')?.toLowerCase() ?? '';
  let rpc: JsonRpcResponse | null = null;
  if (contentType.includes('text/event-stream')) {
    rpc = parseSseJsonRpc(await res.text());
  } else {
    const bodyText = await res.text();
    rpc = bodyText.trimStart().startsWith('data:')
      ? parseSseJsonRpc(bodyText)
      : (JSON.parse(bodyText) as JsonRpcResponse);
  }

  if (!rpc) {
    throw new Error(`Empty MCP response for ${method}`);
  }
  if (rpc.error) {
    throw new Error(rpc.error.message || `MCP error ${rpc.error.code ?? ''}`.trim());
  }
  return rpc.result;
}

async function ensureMcpInitialized(
  server: Pick<McpServerConfig, 'url' | 'bearerToken'>,
  signal?: AbortSignal,
): Promise<void> {
  const cleanUrl = server.url.trim();
  if (sessionIdByUrl.has(cleanUrl)) return;

  await sendMcpRpc(
    cleanUrl,
    server.bearerToken,
    'initialize',
    {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'terminus-1-cowork', version: '1.0.0' },
    },
    signal,
  );
}

/** Connects to a CORS-enabled Streamable HTTP MCP server and caches its compact tool catalog. */
export async function syncMcpServerTools(
  server: Pick<McpServerConfig, 'url' | 'bearerToken'>,
  signal?: AbortSignal,
): Promise<McpToolSchemaSummary[]> {
  sessionIdByUrl.delete(server.url.trim());
  await ensureMcpInitialized(server, signal);
  const result = (await sendMcpRpc(server.url, server.bearerToken, 'tools/list', {}, signal)) as {
    tools?: Array<{
      name?: string;
      description?: string;
      inputSchema?: {
        properties?: Record<string, { type?: string; description?: string }>;
        required?: string[];
      };
    }>;
  };

  const summaries: McpToolSchemaSummary[] = [];
  for (const tool of result?.tools ?? []) {
    if (!tool.name) continue;
    const argHints: Record<string, string> = {};
    for (const [key, prop] of Object.entries(tool.inputSchema?.properties ?? {})) {
      argHints[key] = (prop.description ?? prop.type ?? 'value').slice(0, 60);
    }
    summaries.push({
      name: tool.name,
      description: (tool.description ?? tool.name).replace(/\s+/g, ' ').slice(0, 140),
      requiredArgs: Array.isArray(tool.inputSchema?.required) ? tool.inputSchema.required : [],
      argHints,
    });
  }
  return summaries;
}

/** Executes a single MCP tool call and compacts large outputs cleanly to protect the 4K KV cache. */
export async function invokeMcpServerTool(
  server: Pick<McpServerConfig, 'id' | 'url' | 'bearerToken'>,
  toolName: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{
  ok: boolean;
  status: string;
  content: string;
  archivedPath?: string;
  isError?: boolean;
}> {
  await ensureMcpInitialized(server, signal);
  let result: {
    content?: Array<{ type?: string; text?: string }>;
    structuredContent?: unknown;
    isError?: boolean;
  };

  try {
    result = (await sendMcpRpc(
      server.url,
      server.bearerToken,
      'tools/call',
      { name: toolName, arguments: args },
      signal,
    )) as typeof result;
  } catch (err) {
    // Retry once cleanly if the server recycled our session ID.
    if (err instanceof Error && /session|404/i.test(err.message)) {
      sessionIdByUrl.delete(server.url.trim());
      await ensureMcpInitialized(server, signal);
      result = (await sendMcpRpc(
        server.url,
        server.bearerToken,
        'tools/call',
        { name: toolName, arguments: args },
        signal,
      )) as typeof result;
    } else {
      throw err;
    }
  }

  const rawTextParts = (result?.content ?? [])
    .map((part) => (typeof part.text === 'string' ? part.text : JSON.stringify(part)))
    .filter(Boolean);
  const rawCombined =
    rawTextParts.join('\n') ||
    (result?.structuredContent ? JSON.stringify(result.structuredContent) : '(empty MCP result)');

  const compacted = compactExternalPayload(`${server.id}-${toolName}`, rawCombined, 1400);
  return {
    ok: !result?.isError,
    status: result?.isError ? `${toolName} returned an error` : `${toolName} complete`,
    content: compacted.content,
    ...(compacted.archivedPath ? { archivedPath: compacted.archivedPath } : {}),
    ...(result?.isError ? { isError: true } : {}),
  };
}

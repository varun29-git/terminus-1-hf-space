import { discoverCapabilities, executeConnectorAction } from '@/lib/connectors/connectorRegistry';
import { pythonClient } from '@/lib/pythonClient';
import { ragClient } from '@/lib/ragClient';
import { settingsStore } from '@/lib/settingsStore';
import { telemetryStore } from '@/lib/telemetryStore';
import { evaluateCalculation } from '@/lib/tools/calculator';
import { workspaceStore } from '@/lib/workspaceStore';

export interface ToolExecuteOptions {
  abortSignal?: AbortSignal;
}

/** Runs an async operation with a hard timeout so hung calls never stall the chat loop. */
export async function executeWithTimeout<T>(
  fn: () => Promise<T>,
  toolName: string,
  timeoutMs = settingsStore.getState().toolTimeoutMs,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${toolName} timed out after ${timeoutMs}ms`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function failureResult(
  status: string,
  error: unknown,
  startMs: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ok: false,
    status,
    error: error instanceof Error ? error.message : String(error),
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    ...extra,
  };
}

function trimAtBoundary(raw: string, maxChars: number): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
  );
  if (sentenceEnd >= Math.floor(maxChars * 0.5)) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }
  const spaceEnd = slice.lastIndexOf(' ');
  return `${(spaceEnd > 24 ? slice.slice(0, spaceEnd) : slice).trim()}…`;
}

function handleWorkspaceTool(
  rawArgs: Record<string, unknown>,
  startMs: number,
): Record<string, unknown> {
  const rawAction = typeof rawArgs.action === 'string' ? rawArgs.action.trim().toLowerCase() : '';
  const rawPath = typeof rawArgs.path === 'string' ? rawArgs.path.trim() : '';
  const content = typeof rawArgs.content === 'string' ? rawArgs.content : '';
  const action = rawAction || (content ? 'save' : rawPath ? 'read' : 'list');

  if (action === 'save' || action === 'write' || action === 'create') {
    if (!content.trim()) {
      return failureResult('Missing content', 'Provide file content to save.', startMs);
    }
    const targetPath = rawPath || 'brief.md';
    const saved = workspaceStore.saveFile(targetPath, content);
    return {
      ok: true,
      action: 'save',
      path: saved.path,
      kind: saved.kind,
      chars: saved.content.length,
      status: `Saved ${saved.path}`,
      durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    };
  }

  if (action === 'append' || action === 'update') {
    if (!content.trim()) {
      return failureResult('Missing content', 'Provide content to append.', startMs);
    }
    const targetPath = rawPath || 'notes.md';
    const updated = workspaceStore.appendToFile(targetPath, content);
    return {
      ok: true,
      action: 'append',
      path: updated.path,
      kind: updated.kind,
      chars: updated.content.length,
      status: `Updated ${updated.path}`,
      durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    };
  }

  if (action === 'read' || action === 'open') {
    if (!rawPath) {
      return failureResult('Missing path', 'Provide the workspace file path to read.', startMs);
    }
    const file = workspaceStore.getFile(rawPath);
    if (!file) {
      return failureResult('File not found', `"${rawPath}" does not exist in workspace.`, startMs);
    }
    const maxRead = 1800;
    const truncated = file.content.length > maxRead;
    return {
      ok: true,
      action: 'read',
      path: file.path,
      kind: file.kind,
      content: truncated ? `${file.content.slice(0, maxRead)}\n…(truncated)` : file.content,
      truncated,
      totalChars: file.content.length,
      status: `Read ${file.path}`,
      durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    };
  }

  if (action === 'delete' || action === 'remove') {
    if (!rawPath) {
      return failureResult('Missing path', 'Provide the workspace file path to delete.', startMs);
    }
    const deleted = workspaceStore.deleteFile(rawPath);
    return {
      ok: true,
      action: 'delete',
      path: rawPath,
      deleted,
      status: deleted ? `Deleted ${rawPath}` : `"${rawPath}" not found`,
      durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    };
  }

  const files = workspaceStore
    .getState()
    .files.slice(0, 20)
    .map((f) => ({
      path: f.path,
      kind: f.kind,
      pinned: f.pinned,
      chars: f.content.length,
    }));
  return {
    ok: true,
    action: 'list',
    count: files.length,
    files,
    status: files.length === 0 ? 'Workspace empty' : `${files.length} workspace file(s)`,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
  };
}

function isPublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function runUrlReader(
  targetUrl: URL,
  signal: AbortSignal | undefined,
  startMs: number,
): Promise<Record<string, unknown>> {
  const readerUrl = `https://r.jina.ai/${targetUrl.toString()}`;
  const res = await fetch(readerUrl, {
    headers: { Accept: 'text/plain' },
    signal,
  });
  if (!res.ok) throw new Error(`URL reader HTTP ${res.status}`);
  const raw = await res.text();
  const titleMatch = raw.match(/^Title:\s*(.+)$/m);
  const title = titleMatch?.[1]?.trim() || targetUrl.hostname;
  const bodyIdx = raw.indexOf('Markdown Content:');
  const bodyRaw = bodyIdx !== -1 ? raw.slice(bodyIdx + 'Markdown Content:'.length) : raw;
  const content = trimAtBoundary(bodyRaw, 850);

  return {
    ok: true,
    source: 'url_reader',
    url: targetUrl.toString(),
    title,
    content,
    status: title,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
  };
}

async function runConfiguredWebSearch(
  query: string,
  signal: AbortSignal | undefined,
  startMs: number,
): Promise<Record<string, unknown>> {
  const { provider, apiKey, customUrl } = settingsStore.getState().webSearch;
  const trimmedKey = apiKey.trim();
  const trimmedCustom = customUrl.trim();
  let answer: string | undefined;
  let results: Array<{ title: string; url: string; snippet: string }> = [];

  if (provider === 'tavily') {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: trimmedKey,
        query,
        search_depth: 'basic',
        include_answer: true,
        max_results: 3,
      }),
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Tavily HTTP ${res.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`);
    }
    const data = (await res.json()) as {
      answer?: string;
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    answer = data.answer ? trimAtBoundary(data.answer, 320) : undefined;
    results = (data.results ?? []).slice(0, 3).map((r) => ({
      title: r.title ?? r.url ?? 'Result',
      url: r.url ?? '',
      snippet: trimAtBoundary(r.content ?? '', 240),
    }));
  } else if (provider === 'serper') {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': trimmedKey,
      },
      body: JSON.stringify({ q: query, num: 3 }),
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Serper HTTP ${res.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`);
    }
    const data = (await res.json()) as {
      answerBox?: { answer?: string; snippet?: string };
      organic?: Array<{ title?: string; link?: string; snippet?: string }>;
    };
    const rawAns = data.answerBox?.answer ?? data.answerBox?.snippet;
    answer = rawAns ? trimAtBoundary(rawAns, 320) : undefined;
    results = (data.organic ?? []).slice(0, 3).map((r) => ({
      title: r.title ?? r.link ?? 'Result',
      url: r.link ?? '',
      snippet: trimAtBoundary(r.snippet ?? '', 240),
    }));
  } else if (provider === 'brave') {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=3`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': trimmedKey,
      },
      signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Brave Search HTTP ${res.status}${txt ? `: ${txt.slice(0, 120)}` : ''}`);
    }
    const data = (await res.json()) as {
      web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
    };
    results = (data.web?.results ?? []).slice(0, 3).map((r) => ({
      title: r.title ?? r.url ?? 'Result',
      url: r.url ?? '',
      snippet: trimAtBoundary(r.description ?? '', 240),
    }));
  } else {
    const sep = trimmedCustom.includes('?') ? '&' : '?';
    const targetUrl = `${trimmedCustom}${sep}q=${encodeURIComponent(query)}&format=json`;
    const res = await fetch(targetUrl, {
      headers: trimmedKey ? { Authorization: `Bearer ${trimmedKey}` } : undefined,
      signal,
    });
    if (!res.ok) throw new Error(`Search endpoint HTTP ${res.status}`);
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string; snippet?: string }>;
    };
    results = (data.results ?? []).slice(0, 3).map((r) => ({
      title: r.title ?? r.url ?? 'Result',
      url: r.url ?? '',
      snippet: trimAtBoundary(r.content ?? r.snippet ?? '', 240),
    }));
  }

  return {
    ok: true,
    source: provider,
    status: `${provider} (${results.length} results)`,
    ...(answer ? { answer } : {}),
    results,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
  };
}

/**
 * Real web search through the same-origin gateway. The gateway uses a
 * configured provider key (Tavily/Serper/Brave) when present and otherwise
 * queries DuckDuckGo Lite, so the hosted demo never falls back to Wikipedia.
 */
async function runHostedWebSearch(
  query: string,
  signal: AbortSignal | undefined,
  startMs: number,
): Promise<Record<string, unknown>> {
  const res = await fetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Search HTTP ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`);
  }
  const data = (await res.json()) as {
    ok?: boolean;
    source?: string;
    answer?: string;
    results?: Array<{ title?: string; url?: string; snippet?: string }>;
  };
  if (!data.ok) throw new Error('Search failed');
  const results = (data.results ?? []).slice(0, 5).map((r) => ({
    title: r.title ?? r.url ?? 'Result',
    url: r.url ?? '',
    snippet: r.snippet ?? '',
  }));
  return {
    ok: true,
    source: data.source ?? 'web',
    status: `${data.source ?? 'web'} (${results.length} results)`,
    ...(data.answer ? { answer: data.answer } : {}),
    results,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
  };
}

/** Executes the core Cowork tools, connectors, and Tool RAG discovery cleanly. */
export async function executeToolByName(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx?: ToolExecuteOptions,
): Promise<Record<string, unknown>> {
  const start = performance.now();
  telemetryStore.patch({ status: 'tool_executing' });

  switch (toolName) {
    case 'run_python': {
      const code = typeof rawArgs.code === 'string' ? rawArgs.code.trim() : '';
      if (!code) {
        return failureResult('Missing code', 'Provide Python code to execute.', start);
      }
      try {
        return { ...await pythonClient.execute(code, ctx?.abortSignal) };
      } catch (err) {
        if (isAbortError(err)) throw err;
        return failureResult('Python execution failed', err, start);
      }
    }

    case 'workspace': {
      try {
        return handleWorkspaceTool(rawArgs, start);
      } catch (err) {
        return failureResult('Workspace error', err, start);
      }
    }

    case 'calculate': {
      const expr = typeof rawArgs.expression === 'string' ? rawArgs.expression.trim() : '';
      try {
        const res = evaluateCalculation(expr);
        return {
          ok: true,
          status: res.formatted,
          expression: expr,
          result: res.result,
          formatted: res.formatted,
          ...(res.unit ? { unit: res.unit } : {}),
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch (err) {
        return failureResult('Calculation failed', err, start, { expression: expr });
      }
    }

    case 'web_lookup':
    case 'quick_search': {
      const query = String(rawArgs.query ?? '').trim();
      if (!query) {
        return failureResult('Missing query', 'No search query or URL provided.', start);
      }
      if (telemetryStore.getState().isOffline) {
        return failureResult('Offline', 'Cannot search online while offline.', start);
      }

      try {
        const timeoutMs = Math.max(settingsStore.getState().toolTimeoutMs, 8000);
        const directUrl = /^https?:\/\/\S+$/i.test(query) ? isPublicHttpUrl(query) : null;
        return await executeWithTimeout(
          () =>
            directUrl
              ? runUrlReader(directUrl, ctx?.abortSignal, start)
              : settingsStore.isWebSearchConfigured()
                ? runConfiguredWebSearch(query, ctx?.abortSignal, start)
                : runHostedWebSearch(query, ctx?.abortSignal, start),
          'web_lookup',
          timeoutMs,
        );
      } catch (err) {
        if (isAbortError(err)) throw err;
        return failureResult('Web lookup failed', err, start);
      }
    }

    case 'connector': {
      try {
        const timeoutMs = Math.max(settingsStore.getState().toolTimeoutMs, 10_000);
        const res = await executeWithTimeout(
          () => executeConnectorAction(rawArgs, ctx?.abortSignal),
          'connector',
          timeoutMs,
        );
        return {
          ...res,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch (err) {
        if (isAbortError(err)) throw err;
        return failureResult('Connector error', err, start);
      }
    }

    case 'discover_tools': {
      const query = String(rawArgs.query ?? '').trim();
      const capabilities = discoverCapabilities(query, 4).map((entry) => ({
        service: entry.service,
        action: entry.action,
        argsSpec: entry.argsSpec,
        summary: entry.summary,
        confirmRequired: entry.confirmRequired,
      }));
      return {
        ok: true,
        status: `${capabilities.length} capabilit${capabilities.length === 1 ? 'y' : 'ies'} found`,
        capabilities,
        durationMs: Math.max(1, Math.round(performance.now() - start)),
      };
    }

    case 'search_docs': {
      try {
        const ragState = ragClient.getState();
        if (ragState.indexedFiles.length === 0) {
          return failureResult(
            'No PDF documents attached',
            'No indexed PDF documents are currently attached.',
            start,
            { matches: [] },
          );
        }
        const rawMatches = await executeWithTimeout(
          () => ragClient.search(String(rawArgs.query ?? '').trim() || 'summary'),
          'search_docs',
        );
        const matches = rawMatches.slice(0, 3).map((m) => ({
          fileName: m.fileName,
          pageNumber: m.pageNumber,
          score: Number(m.score.toFixed(2)),
          text: trimAtBoundary(m.text, 420),
        }));
        return {
          ok: true,
          status: `${matches.length} excerpt${matches.length === 1 ? '' : 's'} found`,
          matches,
          durationMs: Math.max(1, Math.round(performance.now() - start)),
        };
      } catch (err) {
        return failureResult('Document search failed', err, start);
      }
    }

    default:
      return failureResult(
        'Unsupported tool',
        `Tool "${toolName}" has no registered handler.`,
        start,
      );
  }
}

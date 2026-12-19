import { useSyncExternalStore } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

export type ThemePreference = 'light' | 'dark' | 'system';
export type WebSearchProvider = 'tavily' | 'serper' | 'brave' | 'custom';

export interface WebSearchConfig {
  provider: WebSearchProvider;
  apiKey: string;
  customUrl: string;
}

export type ToolName =
  | 'workspace'
  | 'calculate'
  | 'web_lookup'
  | 'connector'
  | 'discover_tools'
  | 'search_docs';

export interface ToolCatalogEntry {
  name: ToolName;
  label: string;
  category: 'Workspace' | 'Compute' | 'Documents' | 'Knowledge' | 'Connectors';
  summary: string;
  whenTriggered: string;
  runtimeTarget: string;
  conditionalNote?: string;
  defaultRequireConfirmation: boolean;
  defaultDescription: string;
  parametersSchema: {
    type: 'object';
    properties: Record<
      string,
      { type: 'string' | 'number' | 'object'; description: string; enum?: string[] }
    >;
    required: string[];
    additionalProperties: false;
  };
}

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = [
  {
    name: 'workspace',
    label: 'Workspace Files & Artifacts',
    category: 'Workspace',
    summary:
      'Saves, reads, appends, lists, or deletes `.md` briefs, `.csv` sheets, `.html` widgets, checklists, and archived emails in the synced Workspace Drawer.',
    whenTriggered:
      'Triggered to save structured deliverables, tables, checklists, or read pinned/local files.',
    runtimeTarget: 'Local Workspace + Mac Folder / Phone Share Export (<1ms)',
    defaultRequireConfirmation: false,
    defaultDescription:
      'Save, read, append, list, or delete files (.html renders live, .md, .csv).',
    parametersSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['save', 'read', 'append', 'list', 'delete'],
          description: 'Action',
        },
        path: {
          type: 'string',
          description: 'File name',
        },
        content: {
          type: 'string',
          description: 'Text',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'calculate',
    label: 'Instant Calculator',
    category: 'Compute',
    summary:
      'Evaluates arithmetic, percentages, GST/discounts, `emi()`, `compound()`, and unit conversions locally in <1ms with zero WASM overhead.',
    whenTriggered:
      'Triggered for exact arithmetic, %/bills/GST, EMI/compound interest, or unit conversions.',
    runtimeTarget: 'Safe pure-JS expression parser (<1ms, offline)',
    defaultRequireConfirmation: false,
    defaultDescription: 'Compute math, %, or units.',
    parametersSchema: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'Math expr',
        },
      },
      required: ['expression'],
      additionalProperties: false,
    },
  },
  {
    name: 'web_lookup',
    label: 'Public Web & URL Lookup',
    category: 'Knowledge',
    summary:
      'Queries your configured Search API, fetches single-hop Wikipedia summaries, or reads `https://` article URLs.',
    whenTriggered:
      'Triggered only for public web/Wikipedia knowledge or reading shared URLs (never personal Calendar/Gmail).',
    runtimeTarget: 'BYO Search API, 1-hop MediaWiki, or URL Reader (online)',
    conditionalNote: 'Sent to model only while Online',
    defaultRequireConfirmation: false,
    defaultDescription: 'Search web only for current events/facts or read https:// URLs.',
    parametersSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Query or URL',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'connector',
    label: 'Connected Services & Device Bus',
    category: 'Connectors',
    summary:
      'Unified Hierarchical Capability Bus executing Google Calendar CRUD, Gmail search/read/draft, Tasks, Drive, Contacts, Weather, Timer, Maps, WhatsApp, UPI, and remote MCP tools without static schema bloat.',
    whenTriggered:
      'Triggered whenever reading or acting across connected Google apps, phone intents, weather, timers, or MCP servers.',
    runtimeTarget: 'Client Google OAuth REST + Streamable HTTP MCP + Capacitor Intents',
    conditionalNote: 'Read actions auto-run with token compaction; Calendar/Gmail writes, Maps, WhatsApp & UPI pause for approval',
    defaultRequireConfirmation: true,
    defaultDescription:
      'Run service action (calendar, gmail, tasks, drive, contacts, weather, timer, maps, whatsapp, mcp).',
    parametersSchema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: 'Service name',
        },
        action: {
          type: 'string',
          description: 'Action',
        },
        args: {
          type: 'object',
          description: 'Params',
        },
      },
      required: ['service', 'action', 'args'],
      additionalProperties: false,
    },
  },
  {
    name: 'discover_tools',
    label: 'BM25 Capability Search (Tool RAG)',
    category: 'Connectors',
    summary:
      'Zero-RAM pure-TS BM25 tool retriever surfacing exact schemas for unfamiliar services or synced MCP server tools on demand without inflating the KV prefix.',
    whenTriggered:
      'Triggered when calling an unfamiliar connector or external MCP server tool.',
    runtimeTarget: 'In-memory BM25 index (<0.5ms, 0 MB extra RAM)',
    defaultRequireConfirmation: false,
    defaultDescription: 'Look up parameters for any connector or MCP server tool.',
    parametersSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Capability keywords',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_docs',
    label: 'PDF Document Search',
    category: 'Documents',
    summary: 'Searches user-attached PDFs via the offline PDF BM25 index.',
    whenTriggered: 'Triggered when PDFs are attached and specific excerpts are needed.',
    runtimeTarget: 'Offline pdfjs-dist + Unicode BM25 Web Worker',
    conditionalNote: 'Sent to model only when at least one PDF is attached',
    defaultRequireConfirmation: false,
    defaultDescription: 'Search attached PDF documents.',
    parametersSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keywords',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
];

export interface ToolRuntimeConfig {
  enabled: boolean;
  requireConfirmation: boolean;
  description: string;
}

export interface RequestDebugSnapshot {
  timestamp: string;
  url: string;
  modelId: string;
  thinkingEnabled: boolean;
  toolNamesSent: string[];
  payload: Record<string, unknown>;
  responseSummary?: string;
}

export interface RuntimeSettingsState {
  theme: ThemePreference;
  developerMode: boolean;
  defaultThinking: boolean;
  temperature: number;
  topP: number;
  maxTokens: number | null;
  thinkingBudgetTokens: number;
  maxSteps: number;
  toolTimeoutMs: number;
  webSearch: WebSearchConfig;
  systemPrompt: string;
  toolConfigs: Record<ToolName, ToolRuntimeConfig>;
}

export const DEFAULT_SYSTEM_PROMPT =
  import.meta.env.VITE_SYSTEM_PROMPT?.trim() || 'You are Terminus 1, a helpful assistant by Compact Intelligence. Answer general knowledge, writing, and coding directly in the user\'s language. Call a tool only when the user explicitly asks for that action.';

function createDefaultToolConfigs(): Record<ToolName, ToolRuntimeConfig> {
  const entries = TOOL_CATALOG.map((entry) => [
    entry.name,
    {
      enabled: true,
      requireConfirmation: entry.defaultRequireConfirmation,
      description: entry.defaultDescription,
    },
  ]);
  return Object.fromEntries(entries) as Record<ToolName, ToolRuntimeConfig>;
}

export function createDefaultSettings(): RuntimeSettingsState {
  return {
    theme: 'light',
    developerMode: false,
    defaultThinking: false,
    temperature: 0.1,
    topP: 1.0,
    maxTokens: null,
    thinkingBudgetTokens: 192,
    maxSteps: 4,
    toolTimeoutMs: 5000,
    webSearch: {
      provider: 'tavily',
      apiKey: '',
      customUrl: '',
    },
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    toolConfigs: createDefaultToolConfigs(),
  };
}

export function applyThemePreference(theme: ThemePreference): void {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return;
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldUseDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldUseDark);
  if (Capacitor.isNativePlatform()) {
    void SystemBars.setStyle({
      style: shouldUseDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    }).catch(() => undefined);
  }
}

const SETTINGS_STORAGE_KEY = 'ci_runtime_settings_v1';

function loadInitialSettings(): RuntimeSettingsState {
  const defaults = createDefaultSettings();
  if (typeof localStorage === 'undefined') return defaults;

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<RuntimeSettingsState>;

    const legacyDefaultDescriptions = new Set([
      'Start a live countdown timer.',
      'Start a countdown timer in minutes with a short label.',
      'Save, read, append, list, or delete local workspace files (.md, .csv, .html).',
      'Save, read, append, list, or delete local files (.html renders live websites/apps, .md briefs, .csv tables).',
      'Web search or https:// URL reader.',
      'Compute math, %, emi(), compound(), or units.',
      'Public Wikipedia, web search, or https:// URL reader ONLY (never personal Gmail/Calendar/Drive).',
      'Call any personal service or device connector (calendar, gmail, tasks, drive, contacts, weather, timer, maps, whatsapp, upi, or mcp).',
      'Search text excerpts inside attached PDF documents.',
      'Search excerpts inside attached PDF documents.',
      'Get current weather and 3-day forecast for a place.',
      'Get current weather and 3-day outlook for a city or place.',
      'Draft a UPI payment request in INR for confirmation.',
      'Prepare a UPI payment in INR (optional recipient UPI ID) for confirmation.',
      'Save, read, append, list, or delete local workspace artifacts (.md, .csv, .html, notes).',
      'Show or update a multi-step progress checklist for complex tasks.',
      'Compute math, %, EMI, or unit conversions, e.g. "2450 + 18%", "emi(500000, 9, 60)", "12 km in miles".',
      'Search web/Wikipedia or read a URL when online.',
      'Create calendar event after confirmation.',
      'Schedule a calendar event (confirm-gated, Android Intent + Mac .ics).',
      'Start a countdown timer.',
      'Draft an email for confirmation before opening Mail/Gmail.',
      'Open Maps for a place, address, or nearby search after confirmation.',
    ]);
    const legacyConfigs = (parsed.toolConfigs ?? {}) as Record<
      string,
      Partial<ToolRuntimeConfig> | undefined
    >;

    const mergedToolConfigs = createDefaultToolConfigs();
    if (parsed.toolConfigs && typeof parsed.toolConfigs === 'object') {
      for (const entry of TOOL_CATALOG) {
        const saved = legacyConfigs[entry.name];
        if (saved && typeof saved === 'object') {
          const savedDesc = typeof saved.description === 'string' ? saved.description.trim() : '';
          mergedToolConfigs[entry.name] = {
            enabled: typeof saved.enabled === 'boolean' ? saved.enabled : true,
            requireConfirmation:
              typeof saved.requireConfirmation === 'boolean'
                ? saved.requireConfirmation
                : entry.defaultRequireConfirmation,
            description:
              savedDesc && !legacyDefaultDescriptions.has(savedDesc)
                ? savedDesc
                : entry.defaultDescription,
          };
        }
      }
      if (legacyConfigs.run_python?.enabled === false && !legacyConfigs.calculate) {
        mergedToolConfigs.calculate.enabled = false;
      }
      if (
        legacyConfigs.remember_note?.enabled === false &&
        legacyConfigs.recall_notes?.enabled === false &&
        !legacyConfigs.workspace
      ) {
        mergedToolConfigs.workspace.enabled = false;
      }
      if (legacyConfigs.notes?.enabled === false && !legacyConfigs.workspace) {
        mergedToolConfigs.workspace.enabled = false;
      }
      if (
        (legacyConfigs.lookup_wikipedia?.enabled === false &&
          legacyConfigs.web_search?.enabled === false) ||
        legacyConfigs.quick_search?.enabled === false
      ) {
        if (!legacyConfigs.web_lookup) mergedToolConfigs.web_lookup.enabled = false;
      }
    }

    const rawProvider = parsed.webSearch?.provider;
    const validProvider: WebSearchProvider =
      rawProvider === 'tavily' ||
        rawProvider === 'serper' ||
        rawProvider === 'brave' ||
        rawProvider === 'custom'
        ? rawProvider
        : 'tavily';

    return {
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : defaults.theme,
      developerMode:
        typeof parsed.developerMode === 'boolean'
          ? parsed.developerMode
          : defaults.developerMode,
      defaultThinking:
        typeof parsed.defaultThinking === 'boolean'
          ? parsed.defaultThinking
          : defaults.defaultThinking,
      temperature:
        typeof parsed.temperature === 'number' && Number.isFinite(parsed.temperature)
          ? Math.min(2, Math.max(0, parsed.temperature))
          : defaults.temperature,
      topP:
        typeof parsed.topP === 'number' && Number.isFinite(parsed.topP)
          ? Math.min(1, Math.max(0.05, parsed.topP))
          : defaults.topP,
      maxTokens:
        typeof parsed.maxTokens === 'number' && parsed.maxTokens > 0
          ? Math.round(parsed.maxTokens)
          : null,
      thinkingBudgetTokens:
        typeof parsed.thinkingBudgetTokens === 'number' &&
          Number.isFinite(parsed.thinkingBudgetTokens)
          ? Math.min(2048, Math.max(64, Math.round(parsed.thinkingBudgetTokens)))
          : defaults.thinkingBudgetTokens,
      maxSteps:
        typeof parsed.maxSteps === 'number' && parsed.maxSteps >= 1
          ? Math.min(12, Math.max(1, Math.round(parsed.maxSteps)))
          : defaults.maxSteps,
      toolTimeoutMs:
        typeof parsed.toolTimeoutMs === 'number' && parsed.toolTimeoutMs >= 500
          ? Math.min(60000, Math.round(parsed.toolTimeoutMs))
          : defaults.toolTimeoutMs,
      webSearch: {
        provider: validProvider,
        apiKey: typeof parsed.webSearch?.apiKey === 'string' ? parsed.webSearch.apiKey : '',
        customUrl:
          typeof parsed.webSearch?.customUrl === 'string' ? parsed.webSearch.customUrl : '',
      },
      systemPrompt: (() => {
        const legacyPrompts = new Set([
          '',
          'Answer directly unless a tool is needed.',
          'Be concise, accurate, and practical.',
          'You are Compact, a helpful local assistant. Answer directly in prose or code—for websites, web apps, or dashboards, write complete single-file HTML/CSS/JS and save it via workspace(action="save", path="site.html", content="...") to preview live. Never claim you lack a website/code tool, never pitch unrelated connectors, and deliver a complete starter draft right away.',
          'You are Terminus 1, a helpful assistant by Compact Intelligence. Answer concisely or write HTML/code directly, emit tool calls directly without preamble, and save files via workspace.',
          'You are Terminus 1, a helpful assistant by Compact Intelligence. Answer general knowledge and coding directly; call a tool only when calculation, files, live lookup, or personal actions are needed.',
        ]);
        const savedPrompt =
          typeof parsed.systemPrompt === 'string'
            ? parsed.systemPrompt
            : typeof (parsed as { systemPrompts?: { auto?: unknown } }).systemPrompts?.auto === 'string'
              ? String((parsed as { systemPrompts?: { auto?: string } }).systemPrompts?.auto)
              : '';
        return legacyPrompts.has(savedPrompt.trim()) ? defaults.systemPrompt : savedPrompt;
      })(),
      toolConfigs: mergedToolConfigs,
    };
  } catch {
    return defaults;
  }
}

function persistSettings(state: RuntimeSettingsState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

type SettingsListener = () => void;

class SettingsStore {
  private state: RuntimeSettingsState = loadInitialSettings();
  private lastDebug: RequestDebugSnapshot | null = null;
  private listeners = new Set<SettingsListener>();

  constructor() {
    applyThemePreference(this.state.theme);
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener?.('change', () => {
        if (this.state.theme === 'system') {
          applyThemePreference('system');
        }
      });
    }
  }

  getState = (): RuntimeSettingsState => this.state;

  getLastDebug = (): RequestDebugSnapshot | null => this.lastDebug;

  subscribe = (listener: SettingsListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    persistSettings(this.state);
    for (const listener of this.listeners) {
      listener();
    }
  }

  patch(update: Partial<RuntimeSettingsState>): void {
    this.state = { ...this.state, ...update };
    if (update.theme !== undefined) {
      applyThemePreference(this.state.theme);
    }
    this.emit();
  }

  setTheme(theme: ThemePreference): void {
    this.patch({ theme });
  }

  setWebSearch(update: Partial<WebSearchConfig>): void {
    this.state = {
      ...this.state,
      webSearch: {
        ...this.state.webSearch,
        ...update,
      },
    };
    this.emit();
  }

  isWebSearchConfigured(): boolean {
    const ws = this.state.webSearch;
    if (ws.provider === 'custom') {
      return ws.customUrl.trim().length > 0;
    }
    return ws.apiKey.trim().length > 0;
  }

  setSystemPrompt(prompt: string): void {
    this.patch({ systemPrompt: prompt });
  }

  updateToolConfig(name: ToolName, update: Partial<ToolRuntimeConfig>): void {
    const current = this.state.toolConfigs[name];
    if (!current) return;
    this.state = {
      ...this.state,
      toolConfigs: {
        ...this.state.toolConfigs,
        [name]: { ...current, ...update },
      },
    };
    this.emit();
  }

  resetToolConfig(name: ToolName): void {
    const def = TOOL_CATALOG.find((item) => item.name === name);
    if (!def) return;
    this.updateToolConfig(name, {
      enabled: true,
      requireConfirmation: def.defaultRequireConfirmation,
      description: def.defaultDescription,
    });
  }

  resetAll(): void {
    this.state = createDefaultSettings();
    applyThemePreference(this.state.theme);
    this.emit();
  }

  isToolEnabled(name: string): boolean {
    const cfg = this.state.toolConfigs[name as ToolName];
    return cfg ? cfg.enabled : true;
  }

  isToolConfirmationRequired(name: string): boolean {
    const cfg = this.state.toolConfigs[name as ToolName];
    return cfg ? cfg.requireConfirmation : name === 'connector';
  }

  getHumanToolNames(): string[] {
    return TOOL_CATALOG.filter(
      (entry) =>
        this.state.toolConfigs[entry.name]?.enabled &&
        this.state.toolConfigs[entry.name]?.requireConfirmation,
    ).map((entry) => entry.name);
  }

  setLastDebug(snapshot: RequestDebugSnapshot | null): void {
    this.lastDebug = snapshot;
    for (const listener of this.listeners) {
      listener();
    }
  }

  patchLastDebugSummary(responseSummary: string): void {
    if (!this.lastDebug) return;
    this.lastDebug = { ...this.lastDebug, responseSummary };
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const settingsStore = new SettingsStore();

export function useSettingsStore(): RuntimeSettingsState {
  return useSyncExternalStore(
    settingsStore.subscribe,
    settingsStore.getState,
    settingsStore.getState,
  );
}

export function useLastRequestDebug(): RequestDebugSnapshot | null {
  return useSyncExternalStore(
    settingsStore.subscribe,
    settingsStore.getLastDebug,
    settingsStore.getLastDebug,
  );
}

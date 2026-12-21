import { useState, useSyncExternalStore, type FC } from 'react';
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Code2Icon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  GlobeIcon,
  KeyRoundIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SunIcon,
  Trash2Icon,
} from 'lucide-react';
import {
  TERMINUS_GGUF_PRESETS,
  TERMINUS_QUANT_VARIANTS,
  formatBytesShort,
  formatDownloadEta,
  formatDownloadSpeed,
  localLlm,
  useLocalLlmStore,
} from '@/lib/localLlm';
import {
  useWorkspaceStore,
  workspaceStore,
} from '@/lib/workspaceStore';
import { timerStore, useActiveTimers } from '@/lib/platform/bridge';
import { ragClient } from '@/lib/ragClient';
import {
  DEFAULT_SYSTEM_PROMPT,
  TOOL_CATALOG,
  settingsStore,
  useLastRequestDebug,
  useSettingsStore,
  type ThemePreference,
  type ToolName,
  type WebSearchProvider,
} from '@/lib/settingsStore';
import {
  DEFAULT_RUNTIME_URL,
  getModelsEndpointUrl,
  telemetryStore,
  useTelemetryStore,
} from '@/lib/telemetryStore';
import { executeToolByName } from '@/lib/tools/executors';
import { isHostedUsage, setUsageAllowed, usageAllowed } from '@/lib/usageAnalytics';

type SettingsSection = 'model' | 'tools' | 'data' | 'developer';

export interface SettingsPageProps {
  thinkingEnabled: boolean;
  onToggleThinking: () => void;
  error: string | null;
  onDismissError: () => void;
  onOpenGuide?: () => void;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  Icon: typeof SunIcon;
}> = [
  { id: 'light', label: 'Light', Icon: SunIcon },
  { id: 'dark', label: 'Dark', Icon: MoonIcon },
  { id: 'system', label: 'System', Icon: MonitorIcon },
];

const SEARCH_PROVIDERS: Array<{
  id: WebSearchProvider;
  label: string;
  hint: string;
}> = [
  {
    id: 'tavily',
    label: 'Tavily',
    hint: 'Works directly in desktop browsers and Android (1,000 free searches/month).',
  },
  {
    id: 'serper',
    label: 'Serper (Google)',
    hint: 'Google Search results via Serper API; works directly in browsers and Android.',
  },
  {
    id: 'brave',
    label: 'Brave Search',
    hint: 'Works natively on Android via Capacitor HTTP; desktop browsers block direct CORS.',
  },
  {
    id: 'custom',
    label: 'Custom SearXNG',
    hint: 'Self-hosted SearXNG JSON endpoint (?format=json) with no API key required.',
  },
];

export const SettingsPage: FC<SettingsPageProps> = ({
  thinkingEnabled,
  onToggleThinking,
  error,
  onDismissError,
  onOpenGuide,
  onClose,
}) => {
  const [section, setSection] = useState<SettingsSection>('model');
  const [anonymousUsage, setAnonymousUsage] = useState(usageAllowed);
  const [probeStatus, setProbeStatus] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [expandedSchemas, setExpandedSchemas] = useState<Record<string, boolean>>({});
  const [newFilePath, setNewFilePath] = useState('');
  const [newFileBody, setNewFileBody] = useState('');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [showSearchKey, setShowSearchKey] = useState(false);
  const [testingSearch, setTestingSearch] = useState(false);
  const [searchProbeStatus, setSearchProbeStatus] = useState<string | null>(null);

  const telemetry = useTelemetryStore();
  const settings = useSettingsStore();
  const llm = useLocalLlmStore();
  const workspace = useWorkspaceStore();
  const lastDebug = useLastRequestDebug();
  const activeTimers = useActiveTimers();
  const ragState = useSyncExternalStore(
    ragClient.subscribe,
    ragClient.getState,
    ragClient.getState,
  );

  const isDev = settings.developerMode;
  const activeSection: SettingsSection =
    !isDev && section === 'developer' ? 'model' : section;

  const visibleTabs: Array<{ id: SettingsSection; label: string }> = isDev
    ? [
        { id: 'model', label: 'Appearance & Runtime' },
        { id: 'tools', label: 'Tools, Routing & Search' },
        { id: 'data', label: 'Notes, Timers & Docs' },
        { id: 'developer', label: 'Developer Console' },
      ]
    : [
        { id: 'model', label: 'General' },
        { id: 'tools', label: 'Web Search' },
        { id: 'data', label: 'Saved Data' },
      ];

  const ttftDisplay = telemetry.ttftMs !== null ? `${telemetry.ttftMs} ms` : '-- ms';
  const speedDisplay =
    telemetry.tokensPerSec > 0 ? `${telemetry.tokensPerSec.toFixed(1)} tok/s` : '-- tok/s';

  const handleToggleDeveloperMode = () => {
    const next = !isDev;
    settingsStore.patch({ developerMode: next });
    if (!next && section === 'developer') {
      setSection('model');
    }
  };

  const handleTestConnection = async () => {
    setProbing(true);
    setProbeStatus(null);
    const start = performance.now();
    const modelsUrl = getModelsEndpointUrl(telemetry.baseUrl);
    if (!modelsUrl) {
      setProbeStatus('Invalid URL format');
      setProbing(false);
      return;
    }
    try {
      const res = await fetch(modelsUrl);
      const ms = Math.max(1, Math.round(performance.now() - start));
      if (!res.ok) {
        setProbeStatus(`HTTP ${res.status} from ${modelsUrl} (${ms} ms)`);
      } else {
        const models = await telemetryStore.refreshModels();
        setProbeStatus(`Connected (${ms} ms) · ${models.length} model(s) discovered`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProbeStatus(`Unreachable at ${modelsUrl}: ${msg}`);
    } finally {
      setProbing(false);
    }
  };

  const handleTestWebSearch = async () => {
    setTestingSearch(true);
    setSearchProbeStatus(null);
    try {
      const raw = await executeToolByName('web_lookup', { query: 'latest Vite release' });
      const res = raw as {
        ok?: boolean;
        source?: string;
        provider?: string;
        results?: Array<{ title: string; url: string }>;
        error?: string;
      };
      if (res.ok) {
        const count = Array.isArray(res.results) ? res.results.length : 0;
        const firstUrl = res.results?.[0]?.url ?? '';
        setSearchProbeStatus(
          `Connected (${res.source ?? res.provider ?? settings.webSearch.provider}) · ${count} result(s)${
            firstUrl ? ` · ${firstUrl}` : ''
          }`,
        );
      } else {
        setSearchProbeStatus(res.error ?? 'Search failed');
      }
    } catch (err) {
      setSearchProbeStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setTestingSearch(false);
    }
  };

  const handleAddWorkspaceFile = () => {
    if (!newFilePath.trim() && !newFileBody.trim()) return;
    workspaceStore.saveFile(newFilePath || 'note.md', newFileBody);
    setNewFilePath('');
    setNewFileBody('');
  };

  const handleCopyDebug = async () => {
    if (!lastDebug || typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(JSON.stringify(lastDebug, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 1500);
  };

  const toggleSchema = (name: string) => {
    setExpandedSchemas((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const webSearchConfigured = settingsStore.isWebSearchConfigured();
  const activeSearchMeta =
    SEARCH_PROVIDERS.find((p) => p.id === settings.webSearch.provider) ?? SEARCH_PROVIDERS[0]!;

  const cardClass =
    'ci-glass-card rounded-2xl border border-[#e8e7e7] bg-[#ffffff] p-4 sm:p-5 dark:border-[#343438] dark:bg-[#19191b]';
  const inputClass =
    'w-full min-h-11 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3.5 py-2 text-[16px] text-[#24232b] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#333333] focus:ring-2 focus:ring-[#333333]/15 sm:text-xs dark:border-[#343438] dark:bg-[#141416] dark:text-[#f6f8fc] dark:focus:border-[#b9a98f]';
  const mutedText = 'text-xs text-[#7d7c82] dark:text-[#9e9e9e]';
  const pillBtn =
    'ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#141416] dark:text-[#ebe9ee] dark:hover:bg-[#25232c]';
  const primaryActive =
    'border-[#333333] bg-[#333333] text-white dark:border-[#333333] dark:bg-[#333333] dark:text-white';
  const inactiveChoice =
    'border-[#e8e7e7] bg-[#f0eff2] text-[#55545e] hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#141416] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]';

  return (
    <div
      data-slot="settings-page"
      className="ci-chat-surface flex h-full flex-col overflow-hidden bg-[#ffffff] text-[#24232b] dark:bg-[#0f0f10] dark:text-[#f6f8fc]"
    >
      {/* Top Bar */}
      <header className="ci-glass flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e8e7e7] bg-[#ffffff] px-4 pt-[calc(0.75rem+var(--ci-safe-top))] pb-3 sm:px-6 dark:border-[#343438] dark:bg-[#141416]/90">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chat"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-3 py-1.5 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#f6f8fc] dark:hover:bg-[#25232c]"
          >
            <ArrowLeftIcon className="size-3.5" />
            <span>Back to Chat</span>
          </button>
          <div>
            <h1 className="font-display text-base font-semibold tracking-[-0.02em]">
              {isDev ? 'Runtime & Tool Settings' : 'Settings'}
            </h1>
            <p className="text-[11px] text-[#7d7c82] dark:text-[#9e9e9e]">
              {isDev
                ? `${telemetry.modelId} · ${telemetry.isOffline ? 'Offline' : 'Online'} · TTFT ${ttftDisplay} · ${speedDisplay}`
                : `${telemetry.modelId} · ${telemetry.isOffline ? 'Offline' : 'Online'}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className={pillBtn}
              title="Open Hitchhiker's Guide to Compact"
            >
              <BookOpenIcon className="size-3.5" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          )}
          <button
            type="button"
            aria-pressed={isDev}
            onClick={handleToggleDeveloperMode}
              className={`ci-action inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors ${
              isDev
                ? primaryActive
                : 'border-[#e8e7e7] bg-[#f0eff2] text-[#55545e] hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]'
            }`}
          >
            <Code2Icon className="size-3.5" />
            <span>Developer Mode: {isDev ? 'ON' : 'OFF'}</span>
          </button>

          {isDev && (
            <button
              type="button"
              onClick={() => settingsStore.resetAll()}
              className={pillBtn}
              title="Reset all tool overrides, system prompts, and sampling settings"
            >
              <RotateCcwIcon className="size-3.5" />
              <span className="hidden sm:inline">Reset Defaults</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Navigation + Content */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="Settings sections"
          data-slot="settings-navigation"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#e8e7e7] bg-[#f0eff2] px-4 py-2.5 md:w-56 md:flex-col md:border-r md:border-b-0 md:p-4 dark:border-[#343438] dark:bg-[#141416]"
        >
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-current={activeSection === tab.id ? 'page' : undefined}
              data-slot="settings-section-link"
              onClick={() => setSection(tab.id)}
              className={`ci-action min-h-11 shrink-0 rounded-xl px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-colors ${
                activeSection === tab.id
                  ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                  : 'text-[#55545e] hover:bg-[#e8e7e7] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <main data-slot="settings-content" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-[calc(1.25rem+var(--ci-safe-bottom))] sm:px-6 [scrollbar-gutter:stable]">
          <div className="mx-auto max-w-4xl space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  className="shrink-0 font-semibold opacity-75 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            )}

            {/* -------------------------------------------------------------- */}
            {/* SECTION 1: GENERAL (STANDARD) / APPEARANCE & RUNTIME (DEV)     */}
            {/* -------------------------------------------------------------- */}
            {activeSection === 'model' && (
              <>
                <section className={cardClass}>
                  <h2 className="text-sm font-semibold">Appearance</h2>
                  <p className={mutedText}>
                    Choose light or dark appearance, or follow your device setting.
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {THEME_OPTIONS.map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={settings.theme === id}
                        onClick={() => settingsStore.setTheme(id)}
                        className={`ci-action flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                          settings.theme === id ? primaryActive : inactiveChoice
                        }`}
                      >
                        <Icon className="size-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </section>

                {isHostedUsage() && <section className={cardClass}>
                  <label className="flex items-center justify-between gap-4 text-sm font-semibold">
                    Anonymous usage
                    <input type="checkbox" checked={anonymousUsage} onChange={(event) => {
                      setUsageAllowed(event.target.checked);
                      setAnonymousUsage(usageAllowed());
                    }} aria-label="Allow anonymous usage counts" />
                  </label>
                  <p className={mutedText}>Help us count visits and active browsers. No chat text or IP addresses are stored in analytics.
                    {' '}<a href="/privacy/usage" target="_blank" rel="noopener" className="underline">Privacy details</a>
                  </p>
                </section>}

                <section className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold">
                        {isDev ? 'Model & Endpoint' : 'Assistant Model'}
                      </h2>
                      <p className={mutedText}>
                        {isDev
                          ? 'Connects directly to your OpenAI-compatible runtime (Ollama or Terminus 1 server).'
                          : 'Chat is processed by the hosted Terminus 1 model. Workspace files stay in this browser; relevant excerpts are sent when used.'}
                      </p>
                    </div>
                    {isDev && (
                      <button
                        type="button"
                        onClick={() => void handleTestConnection()}
                        disabled={probing}
                        className={pillBtn}
                      >
                        <RefreshCwIcon className={`size-3.5 ${probing ? 'animate-spin' : ''}`} />
                        <span>{probing ? 'Checking...' : 'Test Connection'}</span>
                      </button>
                    )}
                  </div>

                  {isDev && probeStatus && (
                    <p className="mt-3 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 font-mono text-[11px] dark:border-[#343438] dark:bg-[#141416]">
                      {probeStatus}
                    </p>
                  )}

                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label htmlFor="sp-model-input" className="text-xs font-medium">
                          Active Model
                        </label>
                        <button
                          type="button"
                          onClick={() => void telemetryStore.refreshModels()}
                          className="text-[11px] text-[#7d7c82] underline-offset-2 hover:underline dark:text-[#9e9e9e]"
                        >
                          Refresh models
                        </button>
                      </div>

                      {isDev && (
                        <input
                          id="sp-model-input"
                          type="text"
                          value={telemetry.modelId}
                          onChange={(e) => telemetryStore.setModelId(e.target.value)}
                          className={`${inputClass} font-mono`}
                        />
                      )}

                      {telemetry.availableModels.length > 0 && (
                        <div className="ci-button-group mt-3 flex flex-wrap">
                          {telemetry.availableModels.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => telemetryStore.setModelId(id)}
                              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                                telemetry.modelId === id ? primaryActive : inactiveChoice
                              }`}
                            >
                              {id}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {isDev && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label htmlFor="sp-endpoint-input" className="text-xs font-medium">
                            Chat Completions Endpoint
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              telemetryStore.setBaseUrl(DEFAULT_RUNTIME_URL);
                              void telemetryStore.refreshModels();
                            }}
                            className="text-[11px] text-[#7d7c82] underline-offset-2 hover:underline dark:text-[#9e9e9e]"
                          >
                            Use hosted default
                          </button>
                        </div>
                        <input
                          id="sp-endpoint-input"
                          type="text"
                          value={telemetry.baseUrl}
                          onChange={(e) => {
                            telemetryStore.setBaseUrl(e.target.value);
                            void telemetryStore.refreshModels();
                          }}
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                    )}
                  </div>
                </section>

                    {llm.supported && (
                  <section data-slot="local-model-settings" className={cardClass}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold">On-Device Terminus 1 Runtime</h2>
                        <p className={mutedText}>
                          Runs Terminus 1 (1.57B) natively inside Android on 127.0.0.1:11434 with ARM64 DOTPROD/I8MM/KleidiAI kernels — works completely offline in Airplane Mode.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          llm.serverState === 'ready'
                            ? primaryActive
                            : 'border border-[#e8e7e7] bg-[#f0eff2] text-[#55545e] dark:border-[#343438] dark:bg-[#141416] dark:text-[#c9c6d1]'
                        }`}
                      >
                        {llm.serverState === 'ready'
                          ? 'Running On-Device'
                          : llm.serverState === 'loading'
                            ? 'Loading Model…'
                            : llm.serverState === 'error'
                              ? 'Error'
                              : 'Stopped'}
                      </span>
                    </div>

                    {llm.error && (
                      <div className="mt-3 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 text-xs break-words text-[#24232b] dark:border-[#343438] dark:bg-[#141416] dark:text-[#ebe9ee]">
                        {llm.error}
                      </div>
                    )}

                    {llm.isDownloading ? (
                      <div className="mt-4 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 dark:border-[#343438] dark:bg-[#141416]">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium">
                            {llm.downloadState === 'verifying'
                ? 'Verifying model…'
                : llm.downloadState === 'saving'
                              ? 'Saving model to phone…'
                              : llm.downloadState === 'importing'
                                ? `Importing ${llm.activeDownloadName ?? 'model'}…`
                                : `Downloading ${llm.activeDownloadName ?? llm.activeModelName ?? 'Terminus 1'}…`}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="tabular-nums">
                              {formatBytesShort(llm.downloadedBytes)} /{' '}
                              {formatBytesShort(llm.totalBytes)} ·{' '}
                              {Math.round(llm.downloadProgress)}%
                              {formatDownloadSpeed(llm.downloadSpeedBps)
                                ? ` · ${formatDownloadSpeed(llm.downloadSpeedBps)}`
                                : ''}
                              {formatDownloadEta(llm.downloadEtaSeconds)
                                ? ` · ${formatDownloadEta(llm.downloadEtaSeconds)}`
                                : ''}
                            </span>
                            {llm.downloadState === 'downloading' && (
                              <button
                                type="button"
                                onClick={() => void localLlm.cancelDownload()}
                                className={pillBtn}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e8e7e7] dark:bg-[#25232c]">
                          <div
                            className="h-full bg-[#333333] transition-[width] dark:bg-[#333333]"
                            style={{
                              width: `${Math.min(100, Math.max(0, llm.downloadProgress))}%`,
                            }}
                          />
                        </div>
                        <p className={`mt-1.5 ${mutedText}`}>
                          Multi-stream background download continues even with the screen off or app minimized.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {TERMINUS_QUANT_VARIANTS.map((variant) => (
                          <button key={variant} type="button"
                            onClick={() => void localLlm.downloadModel(variant)} className={pillBtn}>
                            {llm.resumableFileName === TERMINUS_GGUF_PRESETS[variant].fileName && llm.resumableBytes > 0
                              ? `Resume ${TERMINUS_GGUF_PRESETS[variant].label}`
                              : `Download ${TERMINUS_GGUF_PRESETS[variant].label} (${TERMINUS_GGUF_PRESETS[variant].sizeLabel})`}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => void localLlm.importModel()}
                          className={pillBtn}
                        >
                          Import .gguf
                        </button>
                      </div>
                    )}

                    <div className="mt-4 space-y-2">
                      <span className="block text-xs font-medium">
                        Installed Weights ({llm.installedModels.length})
                      </span>
                      {llm.installedModels.length === 0 ? (
                        <p className={mutedText}>
                          No model is stored on this phone yet. Choose Q4M for balanced quality, Q4 for speed, or Q8 for higher precision. Downloads stay on your phone for offline use.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {llm.installedModels.map((model) => {
                            const isActive =
                              llm.serverState === 'ready' && llm.activeModelPath === model.path;
                            return (
                              <div
                                key={model.path}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 text-xs dark:border-[#343438] dark:bg-[#141416]"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-medium">{model.fileName}</div>
                                  <div className={mutedText}>
                                    {(model.sizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB ·{' '}
                                    {model.publicPath
                                      ? `Saved in ${model.publicPath}`
                                      : 'Saved on phone'}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {!model.publicPath && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void localLlm.exportModelToDownloads(model.fileName)
                                      }
                                      className={pillBtn}
                                    >
                                      Save to Downloads
                                    </button>
                                  )}
                                  {isActive ? (
                                    <button
                                      type="button"
                                      onClick={() => void localLlm.stopServer()}
                                      className={pillBtn}
                                    >
                                      Stop
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void localLlm.startServer(model.path)}
                                      disabled={llm.serverState === 'loading'}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${primaryActive} disabled:opacity-50`}
                                    >
                                      Load
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void localLlm.deleteModel(model.fileName)}
                                    aria-label={`Delete ${model.fileName}`}
                                    className={pillBtn}
                                  >
                                    <Trash2Icon className="size-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {!isDev && (
                  <section className={cardClass}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold">Developer Mode</h2>
                        <p className={mutedText}>
                          Unlock full customization for endpoints, latency telemetry, individual tools,
                          system prompts, sampling parameters, and request inspection.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => settingsStore.patch({ developerMode: true })}
                        className="rounded-full bg-[#333333] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#505050] dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]"
                      >
                        Turn On
                      </button>
                    </div>
                  </section>
                )}

                {isDev && (
                  <section className={cardClass}>
                    <h2 className="text-sm font-semibold">Thinking &amp; Live Telemetry</h2>
                    <p className={mutedText}>
                      Applies immediately to active chat turns and future sessions.
                    </p>

                    <div className="mt-4">
                      <span className="mb-1.5 block text-xs font-medium">Model Thinking</span>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleThinking();
                          settingsStore.patch({ defaultThinking: !thinkingEnabled });
                        }}
                        className={`w-full rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors sm:w-auto sm:min-w-72 ${
                          thinkingEnabled ? primaryActive : inactiveChoice
                        }`}
                      >
                        {thinkingEnabled
                          ? 'Enabled (native chain-of-thought)'
                          : 'Disabled (reasoning_effort: "none")'}
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 font-mono text-xs tabular-nums sm:grid-cols-4 dark:border-[#343438] dark:bg-[#141416]">
                      <div>
                        <span className="block text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">NETWORK</span>
                        <span>{telemetry.isOffline ? 'Offline' : 'Online'}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">STATUS</span>
                        <span>{telemetry.status}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">TTFT</span>
                        <span>{ttftDisplay}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">THROUGHPUT</span>
                        <span>{speedDisplay}</span>
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* -------------------------------------------------------------- */}
            {/* SECTION 2: WEB SEARCH (BYO KEY) & DEVELOPER TOOL ROUTING       */}
            {/* -------------------------------------------------------------- */}
            {activeSection === 'tools' && (
              <>
                <section className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <GlobeIcon className="size-4 shrink-0" />
                        <h2 className="text-sm font-semibold">Live Web Search (Optional API Key)</h2>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            webSearchConfigured
                              ? 'border-[#333333] bg-[#333333] text-white dark:border-[#333333] dark:bg-[#333333] dark:text-white'
                              : 'border-[#e8e7e7] bg-[#f0eff2] text-[#55545e] dark:border-[#343438] dark:bg-[#141416] dark:text-[#9e9e9e]'
                          }`}
                        >
                          {webSearchConfigured
                            ? `Active (${settings.webSearch.provider})`
                            : 'Not configured'}
                        </span>
                      </div>
                      <p className={`mt-1 leading-relaxed ${mutedText}`}>
                        Add your own search API key or self-hosted URL below to upgrade{' '}
                        <code className="font-mono text-[11px]">web_lookup</code> from built-in
                        Wikipedia/URL reader to live web search without CAPTCHAs. Connect Google Calendar,
                        Gmail, Drive, and Tasks anytime from Workspace → Connections.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div>
                      <span className="mb-1.5 block text-xs font-medium">Search Provider</span>
                      <div className="grid gap-3 sm:grid-cols-4">
                        {SEARCH_PROVIDERS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSearchProbeStatus(null);
                              settingsStore.setWebSearch({ provider: p.id });
                            }}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                              settings.webSearch.provider === p.id ? primaryActive : inactiveChoice
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <p className={`mt-1.5 ${mutedText}`}>{activeSearchMeta.hint}</p>
                    </div>

                    {settings.webSearch.provider === 'custom' ? (
                      <div>
                        <label htmlFor="sp-custom-search-url" className="mb-1.5 block text-xs font-medium">
                          SearXNG Search Endpoint URL
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            id="sp-custom-search-url"
                            type="url"
                            placeholder="https://your-searxng-instance/search"
                            value={settings.webSearch.customUrl}
                            onChange={(e) => {
                              setSearchProbeStatus(null);
                              settingsStore.setWebSearch({ customUrl: e.target.value });
                            }}
                            className={`${inputClass} font-mono`}
                          />
                          {settings.webSearch.customUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchProbeStatus(null);
                                settingsStore.setWebSearch({ customUrl: '' });
                              }}
                              className={`${pillBtn} shrink-0`}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="sp-search-apikey" className="mb-1.5 block text-xs font-medium">
                          API Key ({activeSearchMeta.label})
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <div className="relative flex-1">
                            <KeyRoundIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#7d7c82]" />
                            <input
                              id="sp-search-apikey"
                              type={showSearchKey ? 'text' : 'password'}
                              autoComplete="off"
                              placeholder={`Paste your ${activeSearchMeta.label} API key...`}
                              value={settings.webSearch.apiKey}
                              onChange={(e) => {
                                setSearchProbeStatus(null);
                                settingsStore.setWebSearch({ apiKey: e.target.value });
                              }}
                              className={`${inputClass} pr-9 pl-9 font-mono`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowSearchKey((v) => !v)}
                              aria-label={showSearchKey ? 'Hide API key' : 'Show API key'}
                              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#7d7c82] hover:text-[#24232b] dark:hover:text-[#f6f8fc]"
                            >
                              {showSearchKey ? (
                                <EyeOffIcon className="size-3.5" />
                              ) : (
                                <EyeIcon className="size-3.5" />
                              )}
                            </button>
                          </div>
                          {settings.webSearch.apiKey && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchProbeStatus(null);
                                settingsStore.setWebSearch({ apiKey: '' });
                              }}
                              className={`${pillBtn} shrink-0`}
                            >
                              Clear Key
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleTestWebSearch()}
                        disabled={testingSearch || !webSearchConfigured}
                        className={`${pillBtn} disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        <RefreshCwIcon className={`size-3.5 ${testingSearch ? 'animate-spin' : ''}`} />
                        <span>{testingSearch ? 'Testing...' : 'Test Web Search'}</span>
                      </button>
                      {searchProbeStatus && (
                        <span className="font-mono text-[11px] text-[#55545e] dark:text-[#c9c6d1]">
                          {searchProbeStatus}
                        </span>
                      )}
                    </div>
                  </div>
                </section>

                {isDev && (
                  <>
                    <section className={cardClass}>
                      <h2 className="text-sm font-semibold">How the App Decides When to Run What</h2>
                      <p className={`mt-1 leading-relaxed ${mutedText}`}>
                        Nothing runs on hardcoded keywords. On every message, the app sends your conversation, the
                        active system prompt, and only the currently enabled JSON tool schemas below to{' '}
                        <code className="font-mono text-[#24232b] dark:text-[#f6f8fc]">{telemetry.modelId}</code>. The
                        model chooses whether to reply directly or invoke a tool based on tool descriptions, schema, and
                        sampling temperature. Auto tools run cleanly and feed results back to the model; confirmation-gated
                        tools pause until you approve.
                      </p>
                    </section>

                    <div className="space-y-3">
                      {TOOL_CATALOG.map((entry) => {
                        const cfg = settings.toolConfigs[entry.name];
                        const schemaOpen = Boolean(expandedSchemas[entry.name]);
                        const skipReason =
                          entry.name === 'search_docs' && ragState.indexedFiles.length === 0
                            ? 'Hidden until PDF attached'
                            : entry.name === 'web_lookup' && telemetry.isOffline
                              ? 'Paused offline'
                              : entry.name === 'web_lookup'
                                ? webSearchConfigured
                                  ? `Using ${settings.webSearch.provider}`
                                  : 'Using Wikipedia'
                                : null;

                        return (
                          <div key={entry.name} className={cardClass}>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold">{entry.name}</span>
                                  <span className="rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[10px] text-[#55545e] dark:border-[#343438] dark:text-[#b4bfce]">
                                    {entry.category}
                                  </span>
                                  <span className="rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[10px] text-[#55545e] dark:border-[#343438] dark:text-[#b4bfce]">
                                    {cfg.requireConfirmation ? 'Confirm-before-run' : 'Auto-execute'}
                                  </span>
                                  {skipReason && cfg.enabled && (
                                    <span className="rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-2 py-0.5 text-[10px] text-[#7d7c82] dark:border-[#343438] dark:bg-[#141416] dark:text-[#9e9e9e]">
                                      {skipReason}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1.5 text-xs">{entry.summary}</p>
                                <p className={`mt-1 ${mutedText}`}>
                                  <strong className="font-medium">When triggered:</strong> {entry.whenTriggered}
                                </p>
                                <p className={`mt-0.5 ${mutedText}`}>
                                  <strong className="font-medium">Runtime:</strong> {entry.runtimeTarget}
                                  {entry.conditionalNote ? ` · ${entry.conditionalNote}` : ''}
                                </p>
                              </div>

                              <div className="flex shrink-0 flex-col items-end gap-2">
                                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                                  <input
                                    type="checkbox"
                                    checked={cfg.enabled}
                                    onChange={(e) =>
                                      settingsStore.updateToolConfig(entry.name, { enabled: e.target.checked })
                                    }
                                    className="size-4 accent-[#24232b] dark:accent-[#f6f8fc]"
                                  />
                                  <span>{cfg.enabled ? 'Enabled' : 'Disabled'}</span>
                                </label>

                                <button
                                  type="button"
                                  onClick={() =>
                                    settingsStore.updateToolConfig(entry.name, {
                                      requireConfirmation: !cfg.requireConfirmation,
                                    })
                                  }
                                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    cfg.requireConfirmation
                                      ? primaryActive
                                      : 'border-[#e8e7e7] bg-[#f0eff2] text-[#7d7c82] dark:border-[#343438] dark:bg-[#141416] dark:text-[#9e9e9e]'
                                  }`}
                                >
                                  {cfg.requireConfirmation ? 'Confirmation: Required' : 'Confirmation: Auto'}
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 space-y-2.5 border-t border-[#e8e7e7] pt-3 dark:border-[#303034]">
                              <div className="flex items-center justify-between">
                                <label
                                  htmlFor={`tool-desc-${entry.name}`}
                                  className="text-[11px] font-medium text-[#55545e] dark:text-[#c9c6d1]"
                                >
                                  Model-visible Tool Description
                                </label>
                                <button
                                  type="button"
                                  onClick={() => settingsStore.resetToolConfig(entry.name as ToolName)}
                                  className="text-[11px] text-[#7d7c82] hover:underline dark:text-[#9e9e9e]"
                                >
                                  Reset tool
                                </button>
                              </div>
                              <textarea
                                id={`tool-desc-${entry.name}`}
                                rows={2}
                                value={cfg.description}
                                onChange={(e) =>
                                  settingsStore.updateToolConfig(entry.name, {
                                    description: e.target.value,
                                  })
                                }
                                className={`${inputClass} font-mono text-[11px]`}
                              />
                              <button
                                type="button"
                                onClick={() => toggleSchema(entry.name)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#f6f8fc]"
                              >
                                {schemaOpen ? (
                                  <ChevronDownIcon className="size-3.5" />
                                ) : (
                                  <ChevronRightIcon className="size-3.5" />
                                )}
                                <span>Parameters JSON Schema</span>
                              </button>
                              {schemaOpen && (
                                <pre className="overflow-x-auto rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 font-mono text-[11px] whitespace-pre-wrap dark:border-[#343438] dark:bg-[#141416]">
                                  {JSON.stringify(entry.parametersSchema, null, 2)}
                                </pre>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {/* -------------------------------------------------------------- */}
            {/* SECTION 3: SAVED DATA / NOTES, TIMERS & DOCS                   */}
            {/* -------------------------------------------------------------- */}
            {activeSection === 'data' && (
              <>
                <section className={cardClass}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">
                        {isDev ? 'Workspace Files & Artifacts' : 'Saved Workspace Files'}
                      </h2>
                      <p className={mutedText}>
                        {isDev
                          ? 'Persisted locally (`ci_workspace_files_v1`) and synced with any linked Mac folder for `workspace`.'
                          : 'Files, tables, briefs, and notes saved offline on this device (pin up to 3 for auto-context).'}
                      </p>
                    </div>
                    {workspace.files.length > 0 && (
                      <button
                        type="button"
                        onClick={() => workspaceStore.clearAll()}
                        className={pillBtn}
                      >
                        Clear all
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      placeholder="Filename (e.g. rules.md)"
                      value={newFilePath}
                      onChange={(e) => setNewFilePath(e.target.value)}
                      className={`${inputClass} sm:w-44`}
                    />
                    <input
                      type="text"
                      placeholder="File content..."
                      value={newFileBody}
                      onChange={(e) => setNewFileBody(e.target.value)}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={handleAddWorkspaceFile}
                      className={`${pillBtn} shrink-0`}
                    >
                      <PlusIcon className="size-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {workspace.files.length === 0 ? (
                      <p className={mutedText}>No workspace files saved yet.</p>
                    ) : (
                      workspace.files.map((file) => (
                        <div
                          key={file.path}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3.5 py-2.5 text-xs dark:border-[#343438] dark:bg-[#141416]"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-medium">
                              {file.path}
                              {file.pinned ? ' (pinned)' : ''}
                            </p>
                            <p className="mt-0.5 line-clamp-2 wrap-break-word text-[#55545e] dark:text-[#c9c6d1]">
                              {file.content}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete file ${file.path}`}
                            onClick={() => workspaceStore.deleteFile(file.path)}
                            className="shrink-0 rounded p-1 text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#f6f8fc]"
                          >
                            <Trash2Icon className="size-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className={cardClass}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Timers &amp; Indexed PDFs</h2>
                      <p className={mutedText}>
                        {isDev
                          ? 'Live state from `set_timer` and `search_docs`.'
                          : 'Active countdown timers and PDFs attached for document Q&A.'}
                      </p>
                    </div>
                    {activeTimers.size > 0 && (
                      <button
                        type="button"
                        onClick={() => timerStore.clearAll()}
                        className={pillBtn}
                      >
                        Clear timers
                      </button>
                    )}
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 text-xs dark:border-[#343438] dark:bg-[#141416]">
                      <p className="font-medium">Timers ({activeTimers.size})</p>
                      {activeTimers.size === 0 ? (
                        <p className={`mt-1 ${mutedText}`}>No timers recorded in this session.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {[...activeTimers.values()].map((t) => (
                            <li key={t.timerId} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                {t.label} ({t.minutes}m) · {t.status}
                              </span>
                              {t.status === 'running' && (
                                <button
                                  type="button"
                                  onClick={() => timerStore.cancel(t.timerId)}
                                  className="underline"
                                >
                                  Stop
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 text-xs dark:border-[#343438] dark:bg-[#141416]">
                      <p className="font-medium">
                        Indexed PDFs ({ragState.indexedFiles.length})
                      </p>
                      {ragState.indexedFiles.length === 0 ? (
                        <p className={`mt-1 ${mutedText}`}>
                          Attach a PDF in chat to search it locally on this device.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {ragState.indexedFiles.map((f) => (
                            <li key={f.fileName} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                {f.fileName} ({f.pageCount}p)
                              </span>
                              <button
                                type="button"
                                onClick={() => void ragClient.removePdf(f.fileName)}
                                className="underline"
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* -------------------------------------------------------------- */}
            {/* SECTION 4: DEVELOPER CONSOLE (ONLY WHEN DEVELOPER MODE IS ON)  */}
            {/* -------------------------------------------------------------- */}
            {activeSection === 'developer' && isDev && (
              <>
                <section className={cardClass}>
                  <h2 className="text-sm font-semibold">Execution &amp; Decision Pipeline</h2>
                  <ol className={`mt-2 list-inside list-decimal space-y-1.5 ${mutedText}`}>
                    <li>
                      <strong className="text-[#24232b] dark:text-[#f6f8fc]">Context Assembly:</strong>{' '}
                      Collects history messages, attached text/images, PDF RAG excerpts (if attached), and the active{' '}
                      <code className="font-mono">systemPrompt</code>.
                    </li>
                    <li>
                      <strong className="text-[#24232b] dark:text-[#f6f8fc]">Dynamic Capability Bus:</strong>{' '}
                      Keeps a frozen 4-tool core prefix (`workspace`, `calculate`, `web_lookup`, `connector`)
                      plus conditional `search_docs` so the KV cache stays warm (~98% reuse)
                      across Google Calendar/Gmail/Drive/Tasks.
                    </li>
                    <li>
                      <strong className="text-[#24232b] dark:text-[#f6f8fc]">Model Selection &amp; Decoding:</strong>{' '}
                      Sends JSON payload with <code className="font-mono">temperature</code>,{' '}
                      <code className="font-mono">top_p</code>, <code className="font-mono">reasoning_effort</code>,
                      and <code className="font-mono">stream: true</code>; model emits text or fragmented{' '}
                      <code className="font-mono">delta.tool_calls</code>.
                    </li>
                    <li>
                      <strong className="text-[#24232b] dark:text-[#f6f8fc]">Execution vs Approval Gate:</strong>{' '}
                      Auto tools execute in worker/bridge and loop back via{' '}
                      <code className="font-mono">role: "tool"</code> (up to <code className="font-mono">maxSteps</code>);
                      confirmation-gated tools pause in <code className="font-mono">ToolCallStatus</code> until you
                      confirm or cancel.
                    </li>
                  </ol>
                </section>

                <section className={cardClass}>
                  <h2 className="text-sm font-semibold">Sampling &amp; Timeout Parameters</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="dev-temp" className="mb-1 block text-[11px] font-medium">
                        Temperature ({settings.temperature.toFixed(2)})
                      </label>
                      <input
                        id="dev-temp"
                        type="number"
                        step="0.05"
                        min="0"
                        max="2"
                        value={settings.temperature}
                        onChange={(e) =>
                          settingsStore.patch({
                            temperature: Math.min(2, Math.max(0, Number(e.target.value) || 0)),
                          })
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-topp" className="mb-1 block text-[11px] font-medium">
                        Top P ({settings.topP.toFixed(2)})
                      </label>
                      <input
                        id="dev-topp"
                        type="number"
                        step="0.05"
                        min="0.05"
                        max="1"
                        value={settings.topP}
                        onChange={(e) =>
                          settingsStore.patch({
                            topP: Math.min(1, Math.max(0.05, Number(e.target.value) || 1)),
                          })
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-maxtokens" className="mb-1 block text-[11px] font-medium">
                        Max Tokens (blank = automatic)
                      </label>
                      <input
                        id="dev-maxtokens"
                        type="number"
                        min="64"
                        placeholder="Automatic"
                        value={settings.maxTokens ?? ''}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          settingsStore.patch({
                            maxTokens: e.target.value.trim() && n > 0 ? Math.round(n) : null,
                          });
                        }}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-thinkbudget" className="mb-1 block text-[11px] font-medium">
                        Thinking Budget (tokens)
                      </label>
                      <input
                        id="dev-thinkbudget"
                        type="number"
                        step="64"
                        min="64"
                        max="2048"
                        value={settings.thinkingBudgetTokens}
                        onChange={(e) =>
                          settingsStore.patch({
                            thinkingBudgetTokens: Math.min(
                              2048,
                              Math.max(64, Number(e.target.value) || 384),
                            ),
                          })
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-maxsteps" className="mb-1 block text-[11px] font-medium">
                        Max Tool Steps
                      </label>
                      <input
                        id="dev-maxsteps"
                        type="number"
                        min="1"
                        max="12"
                        value={settings.maxSteps}
                        onChange={(e) =>
                          settingsStore.patch({
                            maxSteps: Math.min(12, Math.max(1, Number(e.target.value) || 5)),
                          })
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="dev-tooltimeout" className="mb-1 block text-[11px] font-medium">
                        Standard Tool Timeout (ms)
                      </label>
                      <input
                        id="dev-tooltimeout"
                        type="number"
                        step="500"
                        min="500"
                        max="60000"
                        value={settings.toolTimeoutMs}
                        onChange={(e) =>
                          settingsStore.patch({
                            toolTimeoutMs: Math.min(
                              60000,
                              Math.max(500, Number(e.target.value) || 5000),
                            ),
                          })
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                </section>

                <section className={cardClass}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Editable System Prompt</h2>
                      <p className={mutedText}>
                        Leave blank to omit the system prompt completely for raw model behavior.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => settingsStore.setSystemPrompt(DEFAULT_SYSTEM_PROMPT)}
                      className="text-[11px] text-[#7d7c82] hover:underline dark:text-[#9e9e9e]"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="mt-3">
                    <textarea
                      id="prompt-system"
                      aria-label="System prompt"
                      rows={3}
                      value={settings.systemPrompt}
                      onChange={(e) => settingsStore.setSystemPrompt(e.target.value)}
                      className={`${inputClass} font-mono text-[11px]`}
                    />
                  </div>
                </section>

                <section className={cardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold">Last Request Payload Inspector</h2>
                      <p className={mutedText}>
                        Exact JSON body dispatched to the local endpoint on the most recent turn.
                      </p>
                    </div>
                    {lastDebug && (
                      <button
                        type="button"
                        onClick={() => void handleCopyDebug()}
                        className={pillBtn}
                      >
                        {copiedPayload ? (
                          <CheckIcon className="size-3.5" />
                        ) : (
                          <CopyIcon className="size-3.5" />
                        )}
                        <span>{copiedPayload ? 'Copied' : 'Copy JSON'}</span>
                      </button>
                    )}
                  </div>

                  {!lastDebug ? (
                    <p className={`mt-3 ${mutedText}`}>
                      Send a message in chat to capture the live OpenAI request payload and tool trace here.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      <div className="rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 font-mono text-[11px] dark:border-[#343438] dark:bg-[#141416]">
                        <div>
                          <strong>Time:</strong> {lastDebug.timestamp} · <strong>Thinking:</strong>{' '}
                          {lastDebug.thinkingEnabled ? 'ON' : 'OFF'}
                        </div>
                        <div className="mt-0.5">
                          <strong>Tools sent ({lastDebug.toolNamesSent.length}):</strong>{' '}
                          {lastDebug.toolNamesSent.join(', ') || '(none)'}
                        </div>
                        {lastDebug.responseSummary && (
                          <div className="mt-0.5">
                            <strong>Outcome:</strong> {lastDebug.responseSummary}
                          </div>
                        )}
                      </div>
                      <pre className="max-h-96 overflow-auto rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 font-mono text-[11px] whitespace-pre-wrap dark:border-[#343438] dark:bg-[#141416]">
                        {JSON.stringify(lastDebug.payload, null, 2)}
                      </pre>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

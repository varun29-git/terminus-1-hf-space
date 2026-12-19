import { type ChangeEvent, type FC, useEffect, useRef, useState } from 'react';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  UploadIcon,
} from 'lucide-react';
import {
  GOOGLE_WORKSPACE_SCOPES,
  connectorStore,
  getBundledGoogleClientId,
  useConnectorStore,
} from '@/lib/connectors/connectorStore';
import { generatePersonalGoogleBridgeScript } from '@/lib/connectors/googleBridgeScript';
import { warmLocalPrefixCache } from '@/lib/terminusAdapter';

export const ConnectionsPanel: FC = () => {
  const connectors = useConnectorStore();
  const mode = connectorStore.getConnectionMode();
  const googleConnected = mode !== 'none';
  const bundledClientId = getBundledGoogleClientId();

  const [authTab, setAuthTab] = useState<'bridge' | 'ics' | 'oauth'>(() =>
    bundledClientId ? 'oauth' : 'bridge',
  );
  const [showMacSetup, setShowMacSetup] = useState(false);
  const [bridgeInput, setBridgeInput] = useState(connectors.google.bridgeUrl);
  const [copiedBridge, setCopiedBridge] = useState(false);
  const icsInputRef = useRef<HTMLInputElement | null>(null);

  const [clientIdInput, setClientIdInput] = useState(connectors.google.clientId);
  const [tokenInput, setTokenInput] = useState('');
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:4173';

  const cardClass =
    'ci-glass-card rounded-2xl border border-[#e8e7e7] bg-[#f4f6f9] p-4 text-sm dark:border-[#343438] dark:bg-[#141416] sm:p-5';
  const inputClass =
    'w-full min-h-11 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 py-2 text-[16px] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#333333] focus:ring-2 focus:ring-[#333333]/15 sm:text-xs dark:border-[#343438] dark:bg-[#0f0f10]';
  const pillBtn =
    'ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#ffffff] px-3 py-2 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#f0eff2] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#343438] dark:bg-[#19191b] dark:text-[#ebe9ee] dark:hover:bg-[#25232c]';

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    try {
      const ok = await connectorStore.signInWithGoogleOAuth(clientIdInput);
      if (ok) void warmLocalPrefixCache();
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleTokenConnect = async () => {
    setGoogleBusy(true);
    try {
      const ok = await connectorStore.connectWithGoogleToken(tokenInput);
      if (ok) {
        setTokenInput('');
        setShowTokenBox(false);
        void warmLocalPrefixCache();
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleCopyBridgeScript = async () => {
    const script = generatePersonalGoogleBridgeScript(connectors.google.bridgeSecret);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(script);
      setCopiedBridge(true);
      window.setTimeout(() => setCopiedBridge(false), 2000);
    }
  };

  const handleBridgeConnect = async () => {
    setGoogleBusy(true);
    try {
      const ok = await connectorStore.connectGoogleBridge(bridgeInput);
      if (ok) {
        void warmLocalPrefixCache();
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleIcsUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const count = connectorStore.importCalendarIcs(file.name, text);
    if (count > 0) {
      void warmLocalPrefixCache();
    }
  };

  const expiresInMins =
    mode === 'oauth' && connectors.google.expiresAt
      ? Math.max(1, Math.round((connectors.google.expiresAt - nowMs) / 60_000))
      : null;

  const badgeText =
    mode === 'bridge'
      ? 'Bridge · Permanent'
      : mode === 'oauth'
        ? 'Connected'
        : mode === 'ics'
          ? `Offline .ics (${connectors.google.importedEvents.length})`
          : 'Not connected';

  const accountSummary =
    mode === 'ics'
      ? `${connectors.google.importedCalendarName ?? 'calendar.ics'} · ${connectors.google.importedEvents.length} events`
      : connectors.google.accountEmail ?? 'Google Account';

  const activeCaps =
    mode === 'ics'
      ? ['Offline Calendar List', 'Free Slots', 'Add Event Link']
      : mode === 'bridge'
        ? ['Calendar CRUD', 'Gmail Read/Draft', 'Drive Docs/Sheets', 'Contacts', 'Local Tasks']
        : ['Calendar CRUD', 'Gmail Read/Draft', 'Google Tasks', 'Drive Export', 'Contacts'];

  return (
    <div data-slot="connections-panel" className="space-y-4">
      {/* 1. Google & Calendar Connections (Progressive Simplicity) */}
      <section className={cardClass}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold leading-tight">Google &amp; Calendar</h3>
              <span
                className={`inline-flex min-h-7 items-center rounded-full px-2.5 py-1 text-[10px] font-medium ${
                  googleConnected
                    ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                    : 'border border-[#e8e7e7] text-[#7d7c82] dark:border-[#343438] dark:text-[#9e9e9e]'
                }`}
              >
                {badgeText}
              </span>
            </div>
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-[#7d7c82] dark:text-[#9e9e9e]">
              Grant permission once for Calendar bookings, Gmail, Tasks, Drive, and Contacts.
            </p>
          </div>
        </div>

        {googleConnected ? (
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e8e7e7] bg-[#ffffff] px-2.5 py-2 dark:border-[#343438] dark:bg-[#0f0f10]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-medium">
                  <CheckIcon className="size-3.5 shrink-0" />
                  <span className="truncate">{accountSummary}</span>
                </div>
                {expiresInMins !== null && (
                  <p className="text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                    Session token valid ~{expiresInMins} min
                  </p>
                )}
                {mode === 'bridge' && (
                  <p className="truncate font-mono text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                    {connectors.google.bridgeUrl}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (mode === 'ics') connectorStore.clearImportedCalendar();
                  else connectorStore.disconnectGoogle();
                  void warmLocalPrefixCache();
                }}
                className={pillBtn}
              >
                Disconnect
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {activeCaps.map((cap) => (
                <span
                  key={cap}
                  className="rounded-full border border-[#e8e7e7] bg-[#ffffff] px-2 py-0.5 text-[10px] text-[#55545e] dark:border-[#343438] dark:bg-[#0f0f10] dark:text-[#c9c6d1]"
                >
                  {cap}
                </span>
              ))}
            </div>

            {mode === 'oauth' && (
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#55545e] dark:text-[#c9c6d1]">
                <span>Require confirmation for adding/completing Tasks</span>
                <input
                  type="checkbox"
                  checked={connectors.confirmTasksMutation}
                  onChange={(e) => connectorStore.setConfirmTasksMutation(e.target.checked)}
                  className="accent-[#24232b] dark:accent-[#f6f8fc]"
                />
              </label>
            )}
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap gap-1">
              {['Calendar', 'Gmail', 'Google Tasks', 'Drive', 'Contacts'].map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-[#e8e7e7] bg-[#ffffff] px-2 py-0.5 text-[10px] text-[#55545e] dark:border-[#343438] dark:bg-[#0f0f10] dark:text-[#c9c6d1]"
                >
                  {item}
                </span>
              ))}
            </div>

            <button
              type="button"
              data-slot="primary-google-allow"
              disabled={googleBusy}
              onClick={() => {
                if (bundledClientId || clientIdInput.trim()) {
                  void handleGoogleSignIn();
                } else {
                  setShowMacSetup(true);
                }
              }}
              className="ci-action flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#333333] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#505050] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]"
            >
              {googleBusy ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                'Continue with Google'
              )}
            </button>

            <button
              type="button"
              data-slot="toggle-mac-setup"
              aria-expanded={showMacSetup}
              onClick={() => setShowMacSetup((v) => !v)}
              className="ci-action inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs text-[#7d7c82] transition-colors hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#19191b] dark:hover:text-[#ebe9ee]"
            >
              {showMacSetup ? (
                <ChevronDownIcon className="size-3.5" />
              ) : (
                <ChevronRightIcon className="size-3.5" />
              )}
              <span className="min-w-0 flex-1 text-left leading-snug">Mac &amp; Developer options (Local Bridge, .ics, Custom OAuth)</span>
            </button>

            {showMacSetup && (
              <div className="space-y-2.5 pt-0.5">
                {!bundledClientId && !clientIdInput.trim() && (
                  <p className="rounded-lg border border-[#e8e7e7] bg-[#ffffff] px-2.5 py-2 text-[11px] leading-relaxed text-[#55545e] dark:border-[#343438] dark:bg-[#0f0f10] dark:text-[#c9c6d1]">
                    This local dev build has no app-wide <code>VITE_GOOGLE_CLIENT_ID</code> yet. Use a 30s Bridge or <code>.ics</code> file below, or set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code> for 1-click Google Allow prompts.
                  </p>
                )}

                <div
                  role="tablist"
                  aria-label="Google connection method"
                  className="grid grid-cols-3 gap-1 rounded-full border border-[#e8e7e7] bg-[#ffffff] p-0.5 dark:border-[#343438] dark:bg-[#0f0f10]"
                >
                  {[
                    { id: 'bridge' as const, label: '30s Bridge' },
                    { id: 'ics' as const, label: '.ics File' },
                    { id: 'oauth' as const, label: 'OAuth / Token' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      data-connection-tab={tab.id}
                      aria-selected={authTab === tab.id}
                      onClick={() => setAuthTab(tab.id)}
                      className={`rounded-full px-2 py-1 text-[11px] font-medium transition-colors ${
                        authTab === tab.id
                          ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                          : 'text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#ebe9ee]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

            {authTab === 'bridge' && (
              <div className="space-y-2 rounded-xl border border-[#e8e7e7] bg-[#ffffff] p-2.5 dark:border-[#343438] dark:bg-[#0f0f10]">
                <p className="text-[11px] leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                  Runs under your own Google account with zero Cloud Console setup and never expires:
                </p>
                <div className="ci-button-group flex flex-wrap items-center">
                  <button
                    type="button"
                    data-slot="copy-bridge-script"
                    onClick={() => void handleCopyBridgeScript()}
                    className={pillBtn}
                  >
                    {copiedBridge ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
                    {copiedBridge ? 'Copied Script' : '1. Copy Bridge Script'}
                  </button>
                  <a
                    href="https://script.new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={pillBtn}
                  >
                    2. Open script.new <ExternalLinkIcon className="size-3" />
                  </a>
                </div>
                <p className="text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                  Paste, click <strong>Deploy → New deployment → Web app</strong> (Execute as <strong>Me</strong>, Access <strong>Anyone</strong>), then paste your <code>/exec</code> URL below:
                </p>
                <div className="ci-button-group">
                  <input
                    type="url"
                    value={bridgeInput}
                    onChange={(e) => setBridgeInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/…/exec"
                    className={`${inputClass} font-mono text-[11px]`}
                  />
                  <button
                    type="button"
                    data-slot="connect-bridge-btn"
                    disabled={googleBusy || !bridgeInput.trim()}
                    onClick={() => void handleBridgeConnect()}
                    className="shrink-0 rounded-full bg-[#333333] px-3 py-1 text-[11px] font-medium text-white disabled:opacity-50 dark:bg-[#333333] dark:text-white"
                  >
                    {googleBusy ? <Loader2Icon className="size-3.5 animate-spin" /> : 'Connect'}
                  </button>
                </div>
              </div>
            )}

            {authTab === 'ics' && (
              <div className="space-y-2 rounded-xl border border-[#e8e7e7] bg-[#ffffff] p-2.5 dark:border-[#343438] dark:bg-[#0f0f10]">
                <p className="text-[11px] leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                  Export or download an <code>.ics</code> file from Google Calendar, Apple Calendar, or a booking email to check events and free slots 100% offline.
                </p>
                <input
                  ref={icsInputRef}
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={(e) => void handleIcsUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  data-slot="upload-ics-btn"
                  onClick={() => icsInputRef.current?.click()}
                  className={pillBtn}
                >
                  <UploadIcon className="size-3" />
                  Upload .ics Calendar File
                </button>
              </div>
            )}

            {authTab === 'oauth' && (
              <div className="space-y-2">
                <div>
                  <label htmlFor="g-client-id" className="mb-1 block text-[11px] font-medium">
                    Google Web OAuth Client ID
                  </label>
                  <div className="ci-button-group">
                    <input
                      id="g-client-id"
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => {
                        setClientIdInput(e.target.value);
                        connectorStore.setGoogleClientId(e.target.value);
                      }}
                      placeholder="12345-xxxx.apps.googleusercontent.com"
                      className={`${inputClass} font-mono text-[11px]`}
                    />
                    <button
                      type="button"
                      disabled={googleBusy}
                      onClick={() => void handleGoogleSignIn()}
                      className="shrink-0 rounded-full bg-[#333333] px-3 py-1 text-[11px] font-medium text-white disabled:opacity-50 dark:bg-[#333333] dark:text-white"
                    >
                      {googleBusy ? <Loader2Icon className="size-3.5 animate-spin" /> : 'Sign in'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7d7c82] dark:text-[#9e9e9e]">
                  <button
                    type="button"
                    onClick={() => setShowTokenBox((v) => !v)}
                    className="hover:underline"
                  >
                    {showTokenBox ? 'Hide token paste' : 'Paste access token instead'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    className="hover:underline"
                  >
                    {showGuide ? 'Hide OAuth setup guide' : 'Setup guide (no backend)'}
                  </button>
                </div>

                {showTokenBox && (
                  <div className="space-y-1.5 rounded-lg border border-[#e8e7e7] bg-[#ffffff] p-2 dark:border-[#343438] dark:bg-[#0f0f10]">
                    <input
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="Paste Google OAuth Bearer token (ya29.…)"
                      className={`${inputClass} font-mono text-[11px]`}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href="https://developers.google.com/oauthplayground/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-[#7d7c82] hover:underline dark:text-[#9e9e9e]"
                      >
                        OAuth Playground <ExternalLinkIcon className="size-2.5" />
                      </a>
                      <button
                        type="button"
                        disabled={googleBusy || !tokenInput.trim()}
                        onClick={() => void handleTokenConnect()}
                        className={pillBtn}
                      >
                        Connect Token
                      </button>
                    </div>
                  </div>
                )}

                {showGuide && (
                  <ol className="list-inside list-decimal space-y-1 rounded-lg border border-[#e8e7e7] bg-[#ffffff] p-2.5 text-[11px] leading-relaxed text-[#55545e] dark:border-[#343438] dark:bg-[#0f0f10] dark:text-[#c9c6d1]">
                    <li>Enable Google Calendar, Gmail, Tasks, Drive, and People APIs in Google Cloud Console.</li>
                    <li>
                      Create a <strong>Web application</strong> OAuth Client ID and add authorized JS origin:{' '}
                      <code className="font-mono">{currentOrigin}</code>
                    </li>
                    <li>Add your email under OAuth Consent Screen → Test Users.</li>
                    <li>
                      Scopes requested client-side:{' '}
                      <span className="font-mono text-[10px]">
                        {GOOGLE_WORKSPACE_SCOPES.map((s) => s.split('/').pop()).join(', ')}
                      </span>
                    </li>
                  </ol>
                )}
              </div>
            )}
              </div>
            )}
          </div>
        )}

        {connectors.google.lastError && (
          <p className="mt-2 text-[11px] text-red-600 dark:text-red-300">
            {connectors.google.lastError}
          </p>
        )}
      </section>
    </div>
  );
};

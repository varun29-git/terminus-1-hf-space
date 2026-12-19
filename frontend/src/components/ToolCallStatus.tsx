import { useEffect, useState, type FC } from 'react';
import type { ToolCallMessagePartProps } from '@assistant-ui/react';
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  Loader2Icon,
  PlugIcon,
  XIcon,
} from 'lucide-react';
import {
  isConnectorConfirmationRequired,
  normalizeConnectorCall,
} from '@/lib/connectors/connectorRegistry';
import {
  parseFlexibleDateTime,
  registerBackDismissHandler,
  timerStore,
  useActiveTimers,
} from '@/lib/platform/bridge';
import { planStore } from '@/lib/planStore';
import { useSettingsStore } from '@/lib/settingsStore';
import { telemetryStore } from '@/lib/telemetryStore';
import { executeToolByName } from '@/lib/tools/executors';
import { workspaceStore } from '@/lib/workspaceStore';

interface StructuredToolResult {
  ok?: boolean;
  status?: string;
  service?: string;
  action?: string;
  timerId?: string;
  endsAt?: number;
  url?: string;
  upiUri?: string;
  amount?: number;
  note?: string;
  query?: string;
  path?: string;
  archivedPath?: string;
  kind?: string;
  chars?: number;
  files?: Array<{ path: string; name?: string; kind: string; chars?: number; modified?: string }>;
  events?: Array<{ id: string; title: string; whenLabel: string; location?: string }>;
  freeSlots?: string[];
  messages?: Array<{ id: string; from: string; subject: string; date: string; snippet: string }>;
  tasks?: Array<{ id: string; title: string; status: string; due?: string }>;
  contacts?: Array<{ name: string; email?: string; phone?: string }>;
  matches?: Array<{ service: string; action: string; summary: string; argsSpec: string }>;
  from?: string;
  to?: string;
  subject?: string;
  date?: string;
  body?: string;
  title?: string;
  content?: string;
  related?: string[];
  source?: string;
  provider?: string;
  answer?: string;
  results?: Array<{ title: string; url: string; snippet: string }>;
  expression?: string;
  formatted?: string;
  location?: string;
  current?: {
    tempC?: number;
    feelsC?: number;
    humidityPct?: number;
    windKmh?: number;
    cond?: string;
  };
  forecast?: Array<{ date: string; minC?: number; maxC?: number; rainPct?: number }>;
  summary?: string;
  description?: string;
  durationMs?: number;
  error?: string;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatCalPreview(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return 'Soon';
  const ts = parseFlexibleDateTime(raw);
  if (!Number.isFinite(ts)) return raw;
  return new Date(ts).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ToolCallStatus: FC<ToolCallMessagePartProps<Record<string, unknown>, StructuredToolResult>> = ({
  toolName,
  args,
  argsText,
  result,
  isError,
  status,
  addResult,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const activeTimers = useActiveTimers();
  const settings = useSettingsStore();

  const liveTimer =
    typeof result?.timerId === 'string' ? activeTimers.get(result.timerId) : undefined;
  const isTimerRunning = liveTimer?.status === 'running';

  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  const normalizedConnector = toolName === 'connector' ? normalizeConnectorCall(args) : null;
  const settingConfirmEnabled = settings.toolConfigs[toolName as keyof typeof settings.toolConfigs]
    ? settings.toolConfigs[toolName as keyof typeof settings.toolConfigs].requireConfirmation
    : toolName === 'connector';

  const requiresConfirm =
    settingConfirmEnabled &&
    (toolName !== 'connector' || isConnectorConfirmationRequired(args));

  const isPendingConfirmation =
    requiresConfirm &&
    result === undefined &&
    !confirmBusy &&
    status?.type !== 'incomplete';

  useEffect(() => {
    if (!isPendingConfirmation) return;
    return registerBackDismissHandler(() => {
      addResult({
        ok: false,
        status: 'User cancelled action',
        durationMs: 0,
      });
      return true;
    });
  }, [isPendingConfirmation, addResult]);

  const handleConfirm = async () => {
    setConfirmBusy(true);
    telemetryStore.patch({ status: 'tool_executing' });
    const start = performance.now();
    try {
      const res = await executeToolByName(toolName, args);
      planStore.syncToolRun('Action Completed', [
        { id: `confirm_${toolName}`, toolName, args, status: 'done' },
      ]);
      addResult({
        ...res,
        durationMs:
          typeof res.durationMs === 'number'
            ? res.durationMs
            : Math.max(1, Math.round(performance.now() - start)),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : `Failed to run ${toolName}`;
      addResult({
        ok: false,
        status: 'Tool execution failed',
        error: message,
        durationMs: Math.max(1, Math.round(performance.now() - start)),
      });
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleCancel = () => {
    addResult({
      ok: false,
      status: 'User cancelled action',
      durationMs: 0,
    });
  };

  // 1. Pending confirmation UX tailored to normalized connector actions
  if (isPendingConfirmation) {
    const svc = normalizedConnector?.service ?? '';
    const act = normalizedConnector?.action ?? '';
    const cArgs = normalizedConnector?.args ?? args;

    const isCalCreateOrUpdate = svc === 'calendar' && (act === 'create' || act === 'update');
    const isCalDelete = svc === 'calendar' && act === 'delete';
    const isGmailDraft = svc === 'gmail' && act === 'draft';
    const isWhatsApp = svc === 'whatsapp';
    const isMaps = svc === 'maps';
    const isUpi = svc === 'upi';

    const upiAmount = isUpi ? Number(cArgs.amount) : NaN;
    const upiAmountLabel =
      Number.isFinite(upiAmount) && upiAmount > 0 ? `₹${upiAmount.toFixed(2)}` : '₹--';
    const upiNoteLabel =
      isUpi && typeof cArgs.note === 'string' && cArgs.note.trim() ? cArgs.note.trim() : 'UPI payment';
    const upiRecipient =
      isUpi && typeof cArgs.upi_id === 'string' && cArgs.upi_id.trim() ? cArgs.upi_id.trim() : null;

    const headerLabel = normalizedConnector
      ? `Confirm ${svc}.${act}`
      : `Confirm ${toolName}`;

    const confirmButtonLabel = isCalCreateOrUpdate
      ? act === 'update'
        ? 'Confirm & Update Event'
        : 'Confirm & Add Event'
      : isCalDelete
        ? 'Confirm & Delete'
        : isGmailDraft
          ? 'Confirm & Save Draft'
          : isWhatsApp
            ? 'Confirm & Open WhatsApp'
            : isMaps
              ? 'Confirm & Open Maps'
              : isUpi
                ? 'Confirm & Open UPI'
                : 'Confirm & Run';

    return (
      <div
        data-slot="tool-status-pending"
        className="ci-glass-card my-2.5 rounded-2xl border border-[#e8e7e7] bg-[#ffffff] px-3.5 py-3 text-xs text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#ebe9ee]"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{headerLabel}</span>
          <span className="rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[11px] text-[#7d7c82] dark:border-[#343438] dark:text-[#9e9e9e]">
            Pending approval
          </span>
        </div>

        {isUpi ? (
          <div className="mt-2 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2.5 text-[#24232b] dark:border-[#303034] dark:bg-[#141416] dark:text-[#ebe9ee]">
            <div className="text-base font-semibold tabular-nums">{upiAmountLabel}</div>
            {upiRecipient && (
              <div className="mt-0.5 font-mono text-[11px] text-[#596b7e] dark:text-[#ebe9ee]">
                To: {upiRecipient}
              </div>
            )}
            <div className="mt-0.5 text-xs text-[#55545e] dark:text-[#c9c6d1]">{upiNoteLabel}</div>
          </div>
        ) : isCalCreateOrUpdate ? (
          <div className="mt-2 space-y-0.5 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2.5 text-[#24232b] dark:border-[#303034] dark:bg-[#141416] dark:text-[#ebe9ee]">
            <div className="text-sm font-semibold">
              {String(cArgs.title ?? (act === 'update' ? 'Update Event' : 'New Event'))}
            </div>
            {(cArgs.when ?? cArgs.start_iso) !== undefined && (
              <div className="text-xs text-[#55545e] dark:text-[#c9c6d1]">
                {formatCalPreview(cArgs.when ?? cArgs.start_iso)}
                {typeof cArgs.location === 'string' && cArgs.location.trim()
                  ? ` · ${cArgs.location.trim()}`
                  : ''}
              </div>
            )}
            {typeof cArgs.eventId === 'string' && cArgs.eventId && (
              <div className="font-mono text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                Event ID: {cArgs.eventId}
              </div>
            )}
          </div>
        ) : isCalDelete ? (
          <div className="mt-2 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            Cancel &amp; delete calendar event{' '}
            <span className="font-mono font-semibold">{String(cArgs.eventId ?? '')}</span>
          </div>
        ) : isGmailDraft ? (
          <div className="mt-2 space-y-1 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2.5 text-[#24232b] dark:border-[#303034] dark:bg-[#141416] dark:text-[#ebe9ee]">
            {typeof cArgs.to === 'string' && cArgs.to.trim() && (
              <div className="font-mono text-[11px] text-[#55545e] dark:text-[#c9c6d1]">
                To: {cArgs.to.trim()}
              </div>
            )}
            <div className="font-medium">{String(cArgs.subject ?? 'Follow-up')}</div>
            <div className="text-xs whitespace-pre-wrap text-[#596b7e] dark:text-[#c9c6d1]">
              {String(cArgs.body ?? '')}
            </div>
          </div>
        ) : (
          <div
            className={`mt-2 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3 py-2 text-[#24232b] dark:border-[#303034] dark:bg-[#141416] dark:text-[#ebe9ee] ${!isWhatsApp && !isMaps ? 'font-mono text-[11px] whitespace-pre-wrap' : ''
              }`}
          >
            {isWhatsApp && typeof cArgs.message === 'string'
              ? cArgs.message
              : isMaps && typeof cArgs.query === 'string'
                ? cArgs.query
                : Object.keys(cArgs).length > 0
                  ? JSON.stringify(cArgs, null, 2)
                  : argsText || '(no arguments)'}
          </div>
        )}

        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-full px-3 py-1 text-xs text-[#7d7c82] transition-colors hover:bg-[#f0eff2] dark:text-[#9e9e9e] dark:hover:bg-[#25232c]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="rounded-full bg-[#333333] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#505050] dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]"
          >
            {confirmButtonLabel}
          </button>
        </div>
      </div>
    );
  }

  const displayTitle = normalizedConnector
    ? `${normalizedConnector.service}.${normalizedConnector.action}`
    : toolName;

  // 2. Running state
  if (confirmBusy || (result === undefined && status?.type === 'running')) {
    const streamingPath =
      toolName === 'workspace' && argsText
        ? argsText.match(/"path"\s*:\s*"([^"]+)"/)?.[1]
        : undefined;
    const streamingKb = argsText && argsText.length > 64 ? (argsText.length / 1024).toFixed(1) : null;
    const runningLabel =
      toolName === 'workspace' && (streamingPath || streamingKb)
        ? `Writing ${streamingPath ?? 'workspace file'}${streamingKb ? ` · ${streamingKb} KB` : ''}…`
        : `Running ${displayTitle}…`;

    return (
      <div
        data-slot="tool-status-running"
        className="ci-glass my-2 flex items-center gap-2 rounded-2xl border border-[#e8e7e7] bg-[#ffffff] px-3.5 py-2 text-xs text-[#55545e] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#b4bfce]"
      >
        <Loader2Icon className="size-3.5 animate-spin" />
        <span className="tabular-nums">{runningLabel}</span>
      </div>
    );
  }

  // 3. Error / Cancelled state
  const failed =
    Boolean(isError) ||
    status?.type === 'incomplete' ||
    (result?.ok === false && Boolean(result?.error));

  if (failed) {
    const reason =
      result?.error ??
      result?.status ??
      (status?.type === 'incomplete' ? 'Tool call did not finish' : 'Tool execution error');
    const needsGoogleConnection = /connections|not connected/i.test(String(reason));

    return (
      <div
        data-slot="tool-status-error"
        className="my-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
      >
        <div className="flex items-center justify-between gap-2 font-medium">
          <span className="flex min-w-0 items-center gap-2">
            <XIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {displayTitle}: {reason}
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {needsGoogleConnection && (
              <button
                type="button"
                onClick={() => workspaceStore.requestOpenDrawer(undefined, 'connections')}
                className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
              >
                <PlugIcon className="size-3" />
                Open Connections
              </button>
            )}
            {typeof result?.durationMs === 'number' && result.durationMs > 0 && (
              <span className="tabular-nums opacity-75">{result.durationMs} ms</span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 4. Complete (compact summary header + expandable domain cards)
  let summaryStatus = result?.status ?? 'Done';
  if (toolName === 'calculate' && result?.formatted) {
    summaryStatus = result.formatted;
  } else if (liveTimer) {
    if (liveTimer.status === 'running') {
      summaryStatus = `${formatRemaining(Math.max(0, liveTimer.endsAt - now))} remaining`;
    } else if (liveTimer.status === 'completed') {
      summaryStatus = 'Timer completed';
    } else if (liveTimer.status === 'cancelled') {
      summaryStatus = 'Timer cancelled';
    }
  }

  const workspacePath = result?.path ?? result?.archivedPath;
  const durationLabel =
    typeof result?.durationMs === 'number' && result.durationMs > 0
      ? `${result.durationMs} ms`
      : null;

  return (
    <div
      data-slot="tool-status-complete"
      className="ci-glass-card my-2 rounded-2xl border border-[#e8e7e7] bg-[#ffffff] px-3.5 py-2 text-xs text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#ebe9ee]"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          {expanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-[#7d7c82] dark:text-[#9e9e9e]" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-[#7d7c82] dark:text-[#9e9e9e]" />
          )}
          {result?.ok === false || liveTimer?.status === 'cancelled' ? (
            <XIcon className="size-3 shrink-0 text-[#7d7c82] dark:text-[#9e9e9e]" />
          ) : (
            <CheckIcon className="size-3 shrink-0 text-[#55545e] dark:text-[#b4bfce]" />
          )}
          <span className="font-medium">{displayTitle}</span>
          <span className="truncate tabular-nums text-[#7d7c82] dark:text-[#9e9e9e]">
            · {summaryStatus}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {(workspacePath || (toolName === 'workspace' && result?.action === 'list')) && (
            <button
              type="button"
              onClick={() => workspaceStore.requestOpenDrawer(workspacePath, 'files')}
              className="inline-flex items-center gap-1 rounded-full border border-[#e8e7e7] px-2.5 py-0.5 text-[11px] font-medium text-[#24232b] transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:text-[#ebe9ee] dark:hover:bg-[#25232c]"
            >
              <FolderKanbanIcon className="size-3" />
              {workspacePath
                ? workspacePath.toLowerCase().endsWith('.html') ||
                  workspacePath.toLowerCase().endsWith('.htm')
                  ? 'Preview'
                  : 'Open'
                : 'Workspace'}
            </button>
          )}
          {liveTimer?.status === 'running' && (
            <button
              type="button"
              onClick={() => timerStore.cancel(liveTimer.timerId)}
              className="rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[11px] text-[#7d7c82] transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:text-[#9e9e9e] dark:hover:bg-[#25232c]"
            >
              Stop
            </button>
          )}
          {result?.url && (
            <a
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[11px] text-[#24232b] hover:bg-[#f0eff2] dark:border-[#343438] dark:text-[#ebe9ee] dark:hover:bg-[#25232c]"
            >
              Open <ExternalLinkIcon className="size-3" />
            </a>
          )}
          {durationLabel && (
            <span className="tabular-nums text-[#7d7c82] dark:text-[#9e9e9e]">
              {durationLabel}
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-2 space-y-2 border-t border-[#e8e7e7] pt-2 font-mono text-[11px] text-[#55545e] dark:border-[#303034] dark:text-[#b4bfce]">
          {Array.isArray(result?.events) ? (
            <div className="space-y-1 font-sans">
              {result.events.length === 0 ? (
                <p className="text-[11px] text-[#7d7c82] dark:text-[#9e9e9e]">No events in this range.</p>
              ) : (
                result.events.map((ev) => (
                  <div key={ev.id} className="rounded-lg bg-[#f0eff2] px-2.5 py-1.5 dark:bg-[#141416]">
                    <div className="font-medium text-[#24232b] dark:text-[#f6f8fc]">{ev.title}</div>
                    <div className="text-[11px] text-[#55545e] dark:text-[#c9c6d1]">
                      {ev.whenLabel}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : Array.isArray(result?.freeSlots) ? (
            <div className="flex flex-wrap gap-1.5 font-sans">
              {result.freeSlots.map((slot) => (
                <span
                  key={slot}
                  className="rounded-full bg-[#f0eff2] px-2.5 py-0.5 text-[11px] text-[#24232b] dark:bg-[#141416] dark:text-[#f6f8fc]"
                >
                  {slot}
                </span>
              ))}
            </div>
          ) : Array.isArray(result?.messages) ? (
            <div className="space-y-1.5 font-sans">
              {result.messages.map((m) => (
                <div key={m.id} className="rounded-lg bg-[#f0eff2] p-2 dark:bg-[#141416]">
                  <div className="font-medium text-[#24232b] dark:text-[#f6f8fc]">{m.subject}</div>
                  <div className="text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                    {m.from} · {m.date}
                  </div>
                  {m.snippet && (
                    <p className="mt-0.5 text-[11px] text-[#55545e] dark:text-[#c9c6d1]">{m.snippet}</p>
                  )}
                </div>
              ))}
            </div>
          ) : result?.body ? (
            <div className="space-y-1 font-sans">
              <div className="font-medium text-[#24232b] dark:text-[#f6f8fc]">{result.subject}</div>
              <div className="text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                {result.from} · {result.date}
              </div>
              <pre className="max-h-56 overflow-y-auto rounded-lg bg-[#f0eff2] p-2 font-sans text-[11px] leading-relaxed whitespace-pre-wrap dark:bg-[#141416]">
                {result.body}
              </pre>
            </div>
          ) : Array.isArray(result?.tasks) ? (
            <div className="space-y-1 font-sans">
              {result.tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center gap-2 rounded-lg bg-[#f0eff2] px-2.5 py-1 dark:bg-[#141416]"
                >
                  <CheckCircle2Icon
                    className={`size-3.5 shrink-0 ${t.status === 'completed' ? 'opacity-100' : 'opacity-30'
                      }`}
                  />
                  <span className={t.status === 'completed' ? 'line-through opacity-70' : ''}>
                    {t.title}
                  </span>
                </div>
              ))}
            </div>
          ) : Array.isArray(result?.matches) && toolName === 'discover_tools' ? (
            <div className="space-y-1 font-sans">
              {result.matches.map((m) => (
                <div key={`${m.service}.${m.action}`} className="rounded-lg bg-[#f0eff2] p-2 dark:bg-[#141416]">
                  <span className="font-mono font-medium text-[#24232b] dark:text-[#f6f8fc]">
                    {m.service}.{m.action}
                  </span>
                  <span className="ml-1.5 font-mono text-[10px] text-[#7d7c82]">{m.argsSpec}</span>
                  <p className="mt-0.5 text-[11px] text-[#55545e] dark:text-[#c9c6d1]">{m.summary}</p>
                </div>
              ))}
            </div>
          ) : toolName === 'calculate' && result?.formatted ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f0eff2] p-2 dark:bg-[#141416]">
              <span className="text-[#55545e] dark:text-[#c9c6d1]">
                {result.expression ?? String(args.expression ?? '')}
              </span>
              <span className="font-semibold text-[#24232b] dark:text-[#f6f8fc]">
                = {result.formatted}
              </span>
            </div>
          ) : workspacePath && result?.content ? (
            <div className="space-y-1.5 font-sans">
              <div className="font-mono text-[11px] font-medium text-[#24232b] dark:text-[#f6f8fc]">
                {workspacePath}
              </div>
              <pre className="max-h-48 overflow-y-auto rounded-lg bg-[#f0eff2] p-2 font-mono text-[11px] whitespace-pre-wrap dark:bg-[#141416]">
                {result.content}
              </pre>
            </div>
          ) : Array.isArray(result?.results) ? (
            <>
              {result.answer && (
                <div className="rounded-lg bg-[#f0eff2] p-2 font-sans text-xs leading-relaxed text-[#24232b] dark:bg-[#141416] dark:text-[#ebe9ee]">
                  {result.answer}
                </div>
              )}
              <div className="space-y-1.5 font-sans">
                {result.results.map((item, idx) => (
                  <div key={`${item.url}-${idx}`} className="rounded-lg bg-[#f0eff2] p-2 dark:bg-[#141416]">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#24232b] underline-offset-2 hover:underline dark:text-[#f6f8fc]"
                    >
                      [{idx + 1}] {item.title || item.url}
                    </a>
                    {item.snippet && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                        {item.snippet}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : result?.content ? (
            <div className="rounded-lg bg-[#f0eff2] p-2 font-sans text-[11px] leading-relaxed text-[#24232b] dark:bg-[#141416] dark:text-[#ebe9ee]">
              {result.content}
            </div>
          ) : result?.current ? (
            <div className="space-y-1.5 font-sans">
              {result.location && (
                <div className="text-xs font-medium text-[#24232b] dark:text-[#f6f8fc]">
                  {result.location}
                </div>
              )}
              <div className="rounded-lg bg-[#f0eff2] p-2 text-[11px] text-[#24232b] dark:bg-[#141416] dark:text-[#ebe9ee]">
                <span className="font-semibold">{result.current.tempC ?? '--'}°C</span> ·{' '}
                {result.current.cond ?? 'Unknown'} · Feels {result.current.feelsC ?? '--'}°C ·
                Humidity {result.current.humidityPct ?? '--'}% · Wind {result.current.windKmh ?? '--'}{' '}
                km/h
              </div>
              {Array.isArray(result.forecast) && result.forecast.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5">
                  {result.forecast.map((day) => (
                    <div key={day.date} className="rounded-lg bg-[#f0eff2] px-2 py-1 text-[10px] dark:bg-[#141416]">
                      <div className="font-medium text-[#24232b] dark:text-[#f6f8fc]">{day.date}</div>
                      <div className="text-[#55545e] dark:text-[#c9c6d1]">
                        {day.minC ?? '--'}°–{day.maxC ?? '--'}°C · {day.rainPct ?? 0}%
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <pre className="overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

import { Component, type ErrorInfo, type FC, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BookOpenIcon, SettingsIcon } from 'lucide-react';
import {
  AssistantRuntimeProvider,
  AuiConfig,
  CompositeAttachmentAdapter,
  SimpleTextAttachmentAdapter,
  Tools,
  useAui,
  useLocalRuntime,
  type AttachmentAdapter,
  type CompleteAttachment,
  type PendingAttachment,
} from '@assistant-ui/react';
import { HitchhikersGuidePage } from '@/components/HitchhikersGuidePage';
import { TooltipIconButton } from '@/components/assistant-ui/elements/tooltip-icon-button';
import { SettingsPage } from '@/components/SettingsPage';
import { Button } from '@/components/ui/button';
import { Perplexity } from '@/components/pages/examples/perplexity';
import type { AssistantPhase } from '@/components/assistant-ui/elements/thinking-indicator';
import { dismissTopOverlay, registerBackDismissHandler } from '@/lib/platform/bridge';
import { localLlm } from '@/lib/localLlm';
import { ragClient } from '@/lib/ragClient';
import { TOOL_CATALOG, settingsStore, useSettingsStore } from '@/lib/settingsStore';
import {
  telemetryStore,
  useTelemetryStore,
} from '@/lib/telemetryStore';
import { createTerminusAdapter } from '@/lib/terminusAdapter';
import {
  createPlatformDictationAdapter,
  createPlatformSpeechAdapter,
} from '@/lib/voice/offlineVoiceAdapters';
import { toolkit } from '@/lib/tools/toolkit';

class PdfRagAttachmentAdapter implements AttachmentAdapter {
  accept = 'application/pdf,.pdf';

  async add({ file }: { file: File }): Promise<PendingAttachment> {
    void ragClient.attachPdf(file);
    return {
      id: crypto.randomUUID(),
      type: 'document',
      name: file.name,
      contentType: file.type || 'application/pdf',
      file,
      status: { type: 'requires-action', reason: 'composer-send' },
    };
  }

  async remove(attachment: PendingAttachment | CompleteAttachment): Promise<void> {
    await ragClient.removePdf(attachment.name);
  }

  async send(attachment: PendingAttachment): Promise<CompleteAttachment> {
    return {
      ...attachment,
      status: { type: 'complete' },
      content: [],
    };
  }
}

const GuideTrigger: FC<{ collapsed: boolean; onClick: () => void }> = ({
  collapsed,
  onClick,
}) => {
  if (collapsed) {
    return (
      <div className="flex justify-center">
        <TooltipIconButton
          variant="ghost"
          size="icon"
          tooltip="Hitchhiker's Guide to Compact"
          side="right"
          aria-label="Open Hitchhiker's Guide to Compact"
          data-slot="sidebar-guide-trigger"
          onClick={onClick}
          className="size-8"
        >
          <BookOpenIcon className="size-4" />
        </TooltipIconButton>
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      onClick={onClick}
      aria-label="Open Hitchhiker's Guide to Compact"
      data-slot="sidebar-guide-trigger"
      className="hover:bg-muted h-9 w-full justify-start gap-2 rounded-md px-2.5 text-sm font-normal"
    >
      <BookOpenIcon className="size-4 shrink-0" />
      <span className="truncate">Hitchhiker&apos;s Guide</span>
    </Button>
  );
};

const GuideOverlay: FC<{ onClose: () => void }> = ({ onClose }) => {
  const aui = useAui();
  return (
    <HitchhikersGuidePage
      onClose={onClose}
      onTryPrompt={(prompt) => {
        aui.composer().setText(prompt);
        onClose();
        requestAnimationFrame(() => {
          document.querySelector<HTMLTextAreaElement>('textarea')?.focus();
        });
      }}
    />
  );
};

interface SettingsTriggerProps {
  collapsed: boolean;
  hasError: boolean;
  onClick: () => void;
}

const SettingsTrigger: FC<SettingsTriggerProps> = ({ collapsed, hasError, onClick }) => {
  if (collapsed) {
    return (
      <div className="relative flex justify-center">
        <TooltipIconButton
          variant="ghost"
          size="icon"
          tooltip="Settings"
          side="right"
          aria-label="Open settings"
          onClick={onClick}
          className="size-8"
        >
          <SettingsIcon className="size-4" />
        </TooltipIconButton>
        {hasError && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#24232b] dark:bg-[#f6f8fc]"
          />
        )}
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      onClick={onClick}
      aria-label="Open settings"
      className="hover:bg-muted h-9 w-full justify-start gap-2 rounded-md px-2.5 text-sm font-normal"
    >
      <SettingsIcon className="size-4 shrink-0" />
      <span>Settings</span>
    </Button>
  );
};

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; componentStack: string | null }
> {
  override state: { error: Error | null; componentStack: string | null } = {
    error: null,
    componentStack: null,
  };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(_error: Error, info: ErrorInfo) {
    this.setState({ componentStack: info.componentStack ?? null });
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="flex h-dvh flex-col items-center justify-center bg-[#ffffff] p-6 pt-[calc(1.5rem+var(--ci-safe-top))] pb-[calc(1.5rem+var(--ci-safe-bottom))] text-[#24232b] dark:bg-[#0f0f10] dark:text-[#f6f8fc]">
          <div className="w-full max-w-lg rounded-2xl border border-[#e8e7e7] bg-[#ffffff] p-5 text-sm shadow-sm dark:border-[#343438] dark:bg-[#19191b]">
            <p className="font-semibold text-red-600 dark:text-red-300">Runtime Error</p>
            <p className="mt-2 font-mono text-xs text-[#596b7e] dark:text-[#ebe9ee]">
              {this.state.error.message}
            </p>
            {(this.state.componentStack || this.state.error.stack) && (
              <pre className="mt-3 max-h-48 overflow-auto rounded-xl bg-[#f0eff2] p-3 font-mono text-[11px] text-[#55545e] dark:bg-[#0f0f10] dark:text-[#b4bfce]">
                {this.state.componentStack ?? this.state.error.stack}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-[#333333] px-4 py-1.5 text-xs font-medium text-white dark:bg-[#333333] dark:text-white"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const settings = useSettingsStore();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [thinkingEnabled, setThinkingEnabled] = useState(
    () => settingsStore.getState().defaultThinking,
  );
  const [error, setError] = useState<string | null>(null);
  const [assistantPhase, setAssistantPhase] = useState<AssistantPhase>('idle');

  const telemetry = useTelemetryStore();

  const ragState = useSyncExternalStore(
    ragClient.subscribe,
    ragClient.getState,
    ragClient.getState,
  );

  const thinkingEnabledRef = useRef(thinkingEnabled);
  useEffect(() => {
    thinkingEnabledRef.current = thinkingEnabled;
  }, [thinkingEnabled]);

  useEffect(() => {
    if (!settingsOpen) return;
    const unregisterBack = registerBackDismissHandler(() => {
      setSettingsOpen(false);
      return true;
    });
    if (typeof window === 'undefined') return unregisterBack;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let listenerHandle: { remove: () => Promise<void> } | undefined;

    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (dismissTopOverlay()) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active.matches('input, textarea, [contenteditable="true"]')
      ) {
        active.blur();
        return;
      }
      if (canGoBack && typeof window !== 'undefined' && window.history.length > 1) {
        window.history.back();
        return;
      }
      void CapacitorApp.minimizeApp().catch(() => CapacitorApp.exitApp());
    }).then((handle) => {
      if (active) {
        listenerHandle = handle;
      } else {
        void handle.remove();
      }
    });

    return () => {
      active = false;
      void listenerHandle?.remove();
    };
  }, []);

  const auiConfig = useMemo(
    () =>
      AuiConfig({
        tools: Tools({ toolkit }),
      }),
    [],
  );

  const adapter = useMemo(
    () =>
      createTerminusAdapter({
        getThinkingEnabled: () => thinkingEnabledRef.current,
        onPhaseChange: setAssistantPhase,
        onError: setError,
      }),
    [],
  );

  const adapters = useMemo(
    () => ({
      ...(import.meta.env.VITE_APP_VARIANT === 'simple'
        ? {}
        : {
          attachments: new CompositeAttachmentAdapter([
            new PdfRagAttachmentAdapter(),
            new SimpleTextAttachmentAdapter(),
          ]),
        }),
      speech: createPlatformSpeechAdapter(),
      dictation: createPlatformDictationAdapter(),
    }),
    [],
  );

  const humanToolNames = useMemo(
    () =>
      TOOL_CATALOG.filter(
        (entry) =>
          settings.toolConfigs[entry.name]?.enabled &&
          settings.toolConfigs[entry.name]?.requireConfirmation,
      ).map((entry) => entry.name),
    [settings.toolConfigs],
  );

  const runtime = useLocalRuntime(adapter, {
    adapters,
    unstable_humanToolNames: humanToolNames,
    maxSteps: settings.maxSteps,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    void localLlm.init();
    void telemetryStore.refreshModels().then((models) => {
      if (models.length > 0 && !Capacitor.isNativePlatform()) {
        // The hosted service warms both GPU slots before accepting visitors.
      }
    });
  }, []);

  const handleModelChange = (modelId: string) => {
    setError(null);
    telemetryStore.setModelId(modelId);
  };

  const handleToggleThinking = () => {
    setThinkingEnabled((prev) => {
      const next = !prev;
      thinkingEnabledRef.current = next;
      return next;
    });
  };

  return (
    <AppErrorBoundary>
      <AssistantRuntimeProvider runtime={runtime} config={auiConfig}>
        <div
          className="h-dvh w-full overflow-hidden bg-[#ffffff] dark:bg-[#0f0f10]"
        >
          <div className={settingsOpen || guideOpen ? 'hidden' : 'h-full'}>
            <Perplexity
              selectedModel={telemetry.modelId}
              onModelChange={handleModelChange}
              telemetry={telemetry}
              thinkingEnabled={thinkingEnabled}
              onToggleThinking={handleToggleThinking}
              assistantPhase={assistantPhase}
              error={error}
              onDismissError={() => setError(null)}
              ragState={ragState}
              onApproveRagDownload={() => void ragClient.approveDownload()}
              onCancelRagPending={() => ragClient.cancelPending()}
              onRetryRagCache={() => void ragClient.retryCacheCheck()}
              onRemoveRagPdf={(fileName) => void ragClient.removePdf(fileName)}
              onOpenGuide={() => {
                setSettingsOpen(false);
                setGuideOpen(true);
              }}
              onOpenSettings={() => {
                setGuideOpen(false);
                setSettingsOpen(true);
              }}
              sidebarFooter={(collapsed, closeMobile) => (
                <div className="space-y-1">
                  <GuideTrigger
                    collapsed={collapsed}
                    onClick={() => {
                      closeMobile();
                      setSettingsOpen(false);
                      setGuideOpen(true);
                    }}
                  />
                  <SettingsTrigger
                    collapsed={collapsed}
                    hasError={error !== null}
                    onClick={() => {
                      closeMobile();
                      setGuideOpen(false);
                      setSettingsOpen(true);
                    }}
                  />
                </div>
              )}
            />
          </div>

          {guideOpen && <GuideOverlay onClose={() => setGuideOpen(false)} />}

          {settingsOpen && (
            <SettingsPage
              thinkingEnabled={thinkingEnabled}
              onToggleThinking={handleToggleThinking}
              error={error}
              onDismissError={() => setError(null)}
              onOpenGuide={() => {
                setSettingsOpen(false);
                setGuideOpen(true);
              }}
              onClose={() => setSettingsOpen(false)}
            />
          )}
        </div>
      </AssistantRuntimeProvider>
    </AppErrorBoundary>
  );
}

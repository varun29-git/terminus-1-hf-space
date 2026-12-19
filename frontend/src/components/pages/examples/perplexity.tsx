"use client";

import { cn } from "@/lib/utils";
import { MarkdownText } from "@/components/assistant-ui/elements/markdown-text";
import { CloneThreadShell } from "./clone-thread-shell";
import {
  ActionBarPrimitive,
  AuiIf,
  AttachmentPrimitive,
  BranchPickerPrimitive,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  ThreadListPrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
  type ReasoningMessagePartComponent,
} from "@assistant-ui/react";
import {
  ArrowDownIcon,
  ArrowRight,
  AudioLines,
  BookOpenIcon,
  BrainIcon,
  BotIcon,
  BookmarkIcon,
  CalendarPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  FileIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderKanbanIcon,
  LinkIcon,
  ListChecksIcon,
  Loader2Icon,
  MoonIcon,
  PencilIcon,
  Plus,
  RefreshCwIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  Square,
  SunIcon,
  UserRoundIcon,
  HouseIcon,
  Volume2Icon,
  XIcon,
} from "lucide-react";
import { type FC, type ReactNode, useEffect, useState } from "react";
import { useAttachmentSrc } from "./use-attachment-src";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { registerBackDismissHandler } from "@/lib/platform/bridge";
import { LocalModelBanner } from "@/components/LocalModelBanner";
import { formatBytes, type RagMatch, type RagUiState } from "@/lib/ragClient";
import {
  ThinkingIndicator,
  type AssistantPhase,
} from "@/components/assistant-ui/elements/thinking-indicator";
import { WorkspaceDrawer } from "@/components/WorkspaceDrawer";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { connectorStore, useConnectorStore } from "@/lib/connectors/connectorStore";
import { settingsStore, useSettingsStore } from "@/lib/settingsStore";
import { useTelemetryStore, type TelemetryState } from "@/lib/telemetryStore";
import { useWorkspaceStore, workspaceStore } from "@/lib/workspaceStore";

export type LocalModelId = string;

export interface CompactWorkspaceProps {
  selectedModel: LocalModelId;
  onModelChange: (model: LocalModelId) => void;
  telemetry: TelemetryState;
  thinkingEnabled: boolean;
  onToggleThinking: () => void;
  assistantPhase: AssistantPhase;
  error: string | null;
  onDismissError: () => void;
  ragState: RagUiState;
  onApproveRagDownload: () => void;
  onCancelRagPending: () => void;
  onRetryRagCache: () => void;
  onRemoveRagPdf: (fileName: string) => void;
  onOpenGuide?: () => void;
  onOpenSettings?: () => void;
  sidebarFooter?: (collapsed: boolean, closeMobile: () => void) => ReactNode;
}

const composerPrimaryActionClassName =
  "absolute inset-0 flex items-center justify-center rounded-full transition-[background-color,border-color,box-shadow,transform,opacity] duration-150 ease-[var(--ci-ease-out)] active:scale-[0.97] motion-reduce:active:scale-100";

const composerPrimaryActionColorsClassName =
  "bg-[#333333] text-white hover:bg-[#505050] dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]";

const messageActionClassName =
  "flex size-8 items-center justify-center rounded-full text-[#7d7c82] transition-[background-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.97] hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] motion-reduce:active:scale-100";

const GENERAL_GREETINGS = [
  "What can I help you think through?",
  "What are we solving today?",
  "Ready when you are.",
  "Back at it. What's next?",
] as const;

function getTimeAnchoredGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning. What are we working on?";
  if (hour >= 12 && hour < 17) return "Good afternoon. Where should we start?";
  if (hour >= 17 && hour < 22) return "Good evening. What's on your mind?";
  return "Working late? Let's figure it out.";
}

const threadGreetingCache = new Map<string, string>();
let generalRotationIndex = 0;

function getStaticThreadGreeting(threadId: string): string {
  const cached = threadGreetingCache.get(threadId);
  if (cached) return cached;

  const greeting =
    threadGreetingCache.size === 0
      ? getTimeAnchoredGreeting(new Date().getHours())
      : GENERAL_GREETINGS[generalRotationIndex++ % GENERAL_GREETINGS.length]!;

  threadGreetingCache.set(threadId, greeting);
  return greeting;
}

const SidebarBrand: FC = () => (
  <span className="ml-2 flex min-w-0 items-center gap-2 select-none">
    <img
      src="/logo.png"
      alt=""
      className="size-4.5 shrink-0 object-contain"
    />
    <span className="font-display truncate text-[15px] font-semibold tracking-[-0.025em] text-[#24232b] dark:text-[#f6f8fc]">
      Compact Intelligence
    </span>
  </span>
);

const HeaderThemeToggle: FC = () => {
  const settings = useSettingsStore();
  const isDark =
    settings.theme === "dark" ||
    (settings.theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  return (
    <button
      type="button"
      data-slot="header-theme-toggle"
      onClick={() => settingsStore.setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e8e7e7] bg-[#ffffff] text-[#55545e] transition-colors hover:bg-[#f0eff2] hover:text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] sm:size-7"
    >
      {isDark ? <SunIcon className="size-3.5" /> : <MoonIcon className="size-3.5" />}
    </button>
  );
};

export const Perplexity: FC<CompactWorkspaceProps> = ({
  selectedModel,
  onModelChange,
  telemetry,
  thinkingEnabled,
  onToggleThinking,
  assistantPhase,
  error,
  onDismissError,
  ragState,
  onApproveRagDownload,
  onCancelRagPending,
  onRetryRagCache,
  onRemoveRagPdf,
  onOpenGuide,
  onOpenSettings,
  sidebarFooter,
}) => {
  const { developerMode } = useSettingsStore();
  const workspace = useWorkspaceStore();
  useConnectorStore();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"files" | "connections">("files");
  const aui = useAui();

  const googleConnected = connectorStore.isCalendarConnected();
  const activeConnectorCount = googleConnected ? 1 : 0;

  useEffect(() => {
    return workspaceStore.onOpenDrawer((_path, tab) => {
      if (tab) setDrawerTab(tab);
      setWorkspaceOpen(true);
    });
  }, []);

  const pinnedCount = workspace.files.filter((f) => f.pinned).length;
  const handleDraftPrompt = (promptText: string) => {
    aui.composer().setText(promptText);
    const input = document.querySelector<HTMLTextAreaElement>('textarea[placeholder]');
    input?.focus();
  };

  if (import.meta.env.VITE_APP_VARIANT === 'simple') {
    return (
      <CloneThreadShell
        railClassName="border-[#e8e7e7] bg-[#f0eff2] dark:border-[#303034] dark:bg-[#141416]"
        headerContent={<SidebarBrand />}
        sheetTitle={<SidebarBrand />}
        sidebarFooter={sidebarFooter}
      >
        <ThreadPrimitive.Root
          className="ci-chat-surface flex h-full min-w-0 flex-1 flex-col bg-[#ffffff] text-[#24232b] dark:bg-[#0f0f10] dark:text-[#f6f8fc]"
          style={{ ["--thread-max-width" as string]: "var(--ci-thread-max-width)" }}
        >
          {error && (
            <div role="alert" className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <span>{error}</span>
              <button type="button" onClick={onDismissError} aria-label="Dismiss error" className="shrink-0 rounded px-1.5 py-0.5 text-xs opacity-75 hover:opacity-100">✕</button>
            </div>
          )}

          <AuiIf condition={(s) => s.thread.isEmpty}>
            <SimpleEmptyState
              selectedModel={selectedModel}
              onModelChange={onModelChange}
              thinkingEnabled={thinkingEnabled}
              onToggleThinking={onToggleThinking}
              ragState={ragState}
              onApproveRagDownload={onApproveRagDownload}
              onCancelRagPending={onCancelRagPending}
              onRetryRagCache={onRetryRagCache}
              onRemoveRagPdf={onRemoveRagPdf}
              onOpenSettings={onOpenSettings}
            />
          </AuiIf>

          <AuiIf condition={(s) => !s.thread.isEmpty}>
            <ThreadPrimitive.Viewport
              turnAnchor="bottom"
              autoScroll
              scrollToBottomOnRunStart
              scrollToBottomOnInitialize
              scrollToBottomOnThreadSwitch
              className="flex grow flex-col overflow-y-auto px-4 pt-4 [overflow-anchor:none] [scrollbar-gutter:stable] animate-in fade-in-0 slide-in-from-bottom-1 duration-200 motion-reduce:animate-none motion-reduce:transition-none"
            >
              <ThreadPrimitive.Messages>
                {() => <ChatMessage assistantPhase={assistantPhase} />}
              </ThreadPrimitive.Messages>
              <div aria-hidden="true" className="grow" />
              <ThreadPrimitive.ViewportFooter className="sticky bottom-0 mx-auto mt-4 w-full max-w-(--thread-max-width) bg-linear-to-b from-transparent via-[#ffffff]/85 to-[#ffffff] pt-6 pb-[calc(1rem+var(--ci-safe-bottom))] dark:via-[#0f0f10]/85 dark:to-[#0f0f10]">
                <JumpToLatest />
                <LocalModelBanner />
                <RagStatusPanel
                  ragState={ragState}
                  onApproveDownload={onApproveRagDownload}
                  onCancelPending={onCancelRagPending}
                  onRetryCache={onRetryRagCache}
                  onRemovePdf={onRemoveRagPdf}
                />
                <Composer
                  placeholder="Ask a follow-up..."
                  selectedModel={selectedModel}
                  onModelChange={onModelChange}
                  thinkingEnabled={thinkingEnabled}
                  onToggleThinking={onToggleThinking}
                  onOpenSettings={onOpenSettings}
                />
              </ThreadPrimitive.ViewportFooter>
            </ThreadPrimitive.Viewport>
          </AuiIf>
        </ThreadPrimitive.Root>
        <WorkspaceDrawer
          open={workspaceOpen}
          onClose={() => setWorkspaceOpen(false)}
          onDraftPrompt={handleDraftPrompt}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
        />
      </CloneThreadShell>
    );
  }

  return (
    <CloneThreadShell
      railClassName="border-[#e8e7e7] bg-[#f0eff2] dark:border-[#303034] dark:bg-[#141416]"
      headerContent={<SidebarBrand />}
      sheetTitle={<SidebarBrand />}
      sidebarFooter={sidebarFooter}
    >
      <div className="flex h-full min-w-0">
        <ThreadPrimitive.Root
          className="ci-chat-surface flex h-full min-w-0 flex-1 flex-col bg-[#ffffff] text-[#24232b] dark:bg-[#0f0f10] dark:text-[#f6f8fc]"
          style={{
            ["--thread-max-width" as string]: "var(--ci-thread-max-width)",
          }}
        >
          <header className="ci-glass relative flex min-h-[calc(3.5rem+var(--ci-safe-top))] shrink-0 items-center justify-end gap-1.5 border-b border-[#e8e7e7]/80 bg-[#ffffff]/75 px-2 pl-12 pt-[var(--ci-safe-top)] text-xs backdrop-blur-xl dark:border-[#343438]/80 dark:bg-[#0f0f10]/75 sm:min-h-12 sm:gap-2 sm:px-4 sm:pt-0">
            <a href="https://compactintelligence.in/" target="_blank" rel="noopener noreferrer"
              data-slot="website-brand" className="mr-auto inline-flex min-w-0 items-center gap-2 text-[#333333] dark:text-[#f6f8fc]">
              <img src="/logo.png" alt="" className="size-6 object-contain" />
              <span className="font-display truncate text-[11px] tracking-[-0.02em] sm:text-[13px]">COMPACT INTELLIGENCE</span>
            </a>
            {developerMode && (
              <div
                data-slot="header-telemetry"
                aria-live="polite"
                className="flex items-center gap-2 rounded-full border border-[#e8e7e7] bg-[#ffffff] px-3 py-1 font-mono text-[11px] tabular-nums text-[#7d7c82] dark:border-[#343438] dark:bg-[#19191b]/80 dark:text-[#9e9e9e]"
              >
                <span>
                  {telemetry.isOffline ? "Offline" : "Online"}
                </span>
                <span className="opacity-40">|</span>
                <span>
                  TTFT:{" "}
                  {telemetry.ttftMs !== null ? `${telemetry.ttftMs} ms` : "-- ms"}
                </span>
                <span className="opacity-40">|</span>
                <span>
                  {telemetry.tokensPerSec > 0
                    ? `${telemetry.tokensPerSec.toFixed(1)} tok/s`
                    : "-- tok/s"}
                </span>
              </div>
            )}
            <UnifiedControlsPanel
              open={controlsOpen}
              onOpenChange={setControlsOpen}
              selectedModel={selectedModel}
              onModelChange={onModelChange}
              workspaceFileCount={workspace.files.length}
              pinnedCount={pinnedCount}
              activeConnectorCount={activeConnectorCount}
              isWorkspaceOpen={workspaceOpen}
              activeWorkspaceTab={drawerTab}
              onOpenWorkspace={() => {
                setDrawerTab("files");
                setWorkspaceOpen(true);
              }}
              onOpenConnections={() => {
                setDrawerTab("connections");
                setWorkspaceOpen(true);
              }}
              onSelectPlaybook={(prompt) => {
                setControlsOpen(false);
                requestAnimationFrame(() => handleDraftPrompt(prompt));
              }}
            />
          </header>

        {error && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="shrink-0 rounded px-1.5 py-0.5 text-xs opacity-75 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        <AuiIf condition={(s) => s.thread.isEmpty}>
          <EmptyState
            selectedModel={selectedModel}
            onModelChange={onModelChange}
            thinkingEnabled={thinkingEnabled}
            onToggleThinking={onToggleThinking}
            ragState={ragState}
            onApproveRagDownload={onApproveRagDownload}
            onCancelRagPending={onCancelRagPending}
            onRetryRagCache={onRetryRagCache}
            onRemoveRagPdf={onRemoveRagPdf}
            onOpenGuide={onOpenGuide}
          />
        </AuiIf>

        <AuiIf condition={(s) => !s.thread.isEmpty}>
          <ThreadPrimitive.Viewport
            turnAnchor="bottom"
            autoScroll
            scrollToBottomOnRunStart
            scrollToBottomOnInitialize
            scrollToBottomOnThreadSwitch
          className="flex grow flex-col overflow-y-auto px-4 pt-12 [overflow-anchor:none] [scrollbar-gutter:stable] animate-in fade-in-0 slide-in-from-bottom-1 duration-200 motion-reduce:animate-none motion-reduce:transition-none"
          >
            <ThreadPrimitive.Messages>
              {() => <ChatMessage assistantPhase={assistantPhase} />}
            </ThreadPrimitive.Messages>

            <div aria-hidden="true" className="grow" />

            <ThreadPrimitive.ViewportFooter className="sticky bottom-0 mx-auto mt-4 w-full max-w-(--thread-max-width) bg-linear-to-b from-transparent via-[#ffffff]/85 to-[#ffffff] pt-6 pb-[calc(1rem+var(--ci-safe-bottom))] dark:via-[#0f0f10]/85 dark:to-[#0f0f10]">
              <JumpToLatest />
              <LocalModelBanner />
              <RagStatusPanel
                ragState={ragState}
                onApproveDownload={onApproveRagDownload}
                onCancelPending={onCancelRagPending}
                onRetryCache={onRetryRagCache}
                onRemovePdf={onRemoveRagPdf}
              />
              <Composer
                placeholder="Ask a follow-up..."
                selectedModel={selectedModel}
                onModelChange={onModelChange}
                thinkingEnabled={thinkingEnabled}
                onToggleThinking={onToggleThinking}
              />
            </ThreadPrimitive.ViewportFooter>
          </ThreadPrimitive.Viewport>
        </AuiIf>
        <MobileDock
          onHome={() => document.querySelector<HTMLButtonElement>('[data-slot="aui_thread-list-new"]')?.click()}
          onSaved={() => { setDrawerTab("files"); setWorkspaceOpen(true); }}
          onChat={() => document.querySelector<HTMLTextAreaElement>('textarea')?.focus()}
          onProfile={() => onOpenSettings?.()}
        />
      </ThreadPrimitive.Root>
      <WorkspaceDrawer
        open={workspaceOpen}
        onClose={() => setWorkspaceOpen(false)}
        onDraftPrompt={handleDraftPrompt}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
      />
      </div>
    </CloneThreadShell>
  );
};

const GreetingWordmark: FC = () => {
  const threadId = useAuiState((s) => s.threadListItem.id);
  const greeting = getStaticThreadGreeting(threadId);

  return (
    <p data-slot="empty-greeting-heading" className="font-display mx-auto max-w-[24ch] px-2 text-center text-[clamp(1.875rem,5.5vw,2.625rem)] leading-[1.08] font-medium tracking-[-0.035em] text-pretty text-[#24232b] dark:text-[#f6f8fc]">
      {greeting}
    </p>
  );
};

const ActiveChatScreen: FC = () => (
  <div data-slot="active-chat-screen" className="min-h-0 flex-1" aria-label="Conversation workspace" />
);

const WelcomeScreen: FC<{
  onOpenGuide?: () => void;
}> = ({ onOpenGuide }) => (
  <section data-slot="welcome-screen" className="flex min-h-0 flex-1 flex-col items-center justify-start gap-6 pt-12 pb-4 text-center">
    <img
      src="/logo.png"
      alt="Compact Intelligence"
      data-slot="empty-logo"
      className="size-16 shrink-0 object-contain select-none sm:size-[4.5rem]"
    />
    <GreetingWordmark />
    <p className="max-w-sm px-6 text-xs text-[#7d7c82]">Terminus 1 · Chat, calculate, and work with your documents.</p>
    {onOpenGuide && (
      <button
        type="button"
        data-slot="empty-guide-button"
        onClick={onOpenGuide}
        className="ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-[#7d7c82] hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#19191b] dark:hover:text-[#f6f8fc]"
      >
        <BookOpenIcon className="size-3.5 shrink-0" />
        <span>Hitchhiker&apos;s Guide to Compact</span>
        <span className="opacity-65">· 8 languages</span>
      </button>
    )}
  </section>
);

const MobileDock: FC<{
  onHome: () => void;
  onSaved: () => void;
  onChat: () => void;
  onProfile: () => void;
}> = ({ onHome, onSaved, onChat, onProfile }) => (
  <nav aria-label="Main navigation" className="ci-mobile-dock ci-glass hidden shrink-0 items-center justify-around border-t border-[#e8e7e7] px-2 pt-2 pb-[calc(0.5rem+var(--ci-safe-bottom))] text-[#7d7c82] dark:border-white/10 dark:text-[#9e9e9e]">
    {[
      { label: "Home", Icon: HouseIcon, action: onHome },
      { label: "Saved", Icon: BookmarkIcon, action: onSaved },
      { label: "Chatbot", Icon: BotIcon, action: onChat, active: true },
      { label: "Profile", Icon: UserRoundIcon, action: onProfile },
    ].map(({ label, Icon, action, active }) => (
      <button key={label} type="button" onClick={action} aria-current={active ? "page" : undefined} className={cn("flex min-h-11 min-w-14 flex-col items-center gap-1 rounded-xl px-3 py-1 text-[10px] transition-[color,background-color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.98] motion-reduce:active:scale-100", active ? "text-[#333333]" : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#f0eff2] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[#24232b] dark:[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#25232c] dark:[@media(hover:hover)_and_(pointer:fine)]:hover:text-[#f4f3f6]")}>
        <Icon className="size-4" />
        <span>{label}</span>
      </button>
    ))}
  </nav>
);

const JumpToLatest: FC = () => (
  <div className="pointer-events-none relative mx-auto h-0 w-full max-w-(--thread-max-width)">
    <ThreadPrimitive.ScrollToBottom
      behavior="smooth"
      aria-label="Jump to latest message"
      title="Jump to latest message"
      className="pointer-events-auto absolute right-2 bottom-2 z-20 inline-flex size-11 items-center justify-center rounded-full border border-[#e8e7e7] bg-white text-[#55545e] shadow-md transition-[background-color,border-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.97] hover:bg-[#f0eff2] hover:text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] motion-reduce:active:scale-100"
    >
      <ArrowDownIcon className="size-4" />
    </ThreadPrimitive.ScrollToBottom>
  </div>
);

const RagStatusPanel: FC<{
  ragState: RagUiState;
  onApproveDownload: () => void;
  onCancelPending: () => void;
  onRetryCache: () => void;
  onRemovePdf: (fileName: string) => void;
}> = ({ ragState, onApproveDownload, onCancelPending, onRetryCache, onRemovePdf }) => {
  if (ragState.status === "idle") {
    return null;
  }

  return (
    <div
      data-slot="rag-status-panel"
      className="ci-glass-card mb-3 rounded-2xl border border-[#e8e7e7] bg-[#ffffff] px-3.5 py-2.5 text-xs text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#ebe9ee]"
    >
      {ragState.status === "checking_cache" && (
        <div className="flex items-center gap-2 text-[#55545e] dark:text-[#b4bfce]">
          <Loader2Icon className="size-3.5 animate-spin" />
          <span>Checking local document search model…</span>
        </div>
      )}

      {ragState.status === "needs_permission" && ragState.isOffline && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Offline — document search model not downloaded</p>
            <p className="mt-0.5 text-[#7d7c82] dark:text-[#9e9e9e]">
              A one-time model download ({formatBytes(ragState.estimatedBytes)}) is
              needed so your device can read and search PDFs offline without uploading
              them. Connect to the internet to continue with{" "}
              <span className="font-medium">{ragState.pendingFileName}</span>.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRetryCache}
              className="rounded-full border border-[#e8e7e7] px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:hover:bg-[#25232c]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onCancelPending}
              className="rounded-full px-2.5 py-1 text-xs text-[#7d7c82] transition-colors hover:bg-[#f0eff2] dark:text-[#9e9e9e] dark:hover:bg-[#25232c]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {ragState.status === "needs_permission" && !ragState.isOffline && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              Download document search model ({formatBytes(ragState.estimatedBytes)})?
            </p>
            <p className="mt-0.5 text-[#7d7c82] dark:text-[#9e9e9e]">
              Needed once so the app can read, index, and search your PDFs locally on
              this device (offline and private) before processing{" "}
              <span className="font-medium">{ragState.pendingFileName}</span>.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onApproveDownload}
              className="rounded-full bg-[#333333] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#505050] dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]"
            >
              Download & Index
            </button>
            <button
              type="button"
              onClick={onCancelPending}
              className="rounded-full px-2.5 py-1 text-xs text-[#7d7c82] transition-colors hover:bg-[#f0eff2] dark:text-[#9e9e9e] dark:hover:bg-[#25232c]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {ragState.status === "downloading" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">
              Downloading document search model…
            </span>
            <span className="tabular-nums text-[#7d7c82] dark:text-[#9e9e9e]">
              {ragState.totalBytes > 0
                ? `${ragState.downloadProgress}% (${(ragState.downloadedBytes / (1024 * 1024)).toFixed(1)} / ${(ragState.totalBytes / (1024 * 1024)).toFixed(1)} MB)`
                : `${ragState.downloadProgress}%`}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e8e7e7] dark:bg-[#303034]">
            <div
              className="h-full rounded-full bg-[#24232b] transition-[width] duration-200 dark:bg-[#f6f8fc]"
              style={{ width: `${ragState.downloadProgress}%` }}
            />
          </div>
        </div>
      )}

      {ragState.status === "indexing" && (
        <div className="flex items-center gap-2 text-[#55545e] dark:text-[#b4bfce]">
          <Loader2Icon className="size-3.5 animate-spin" />
          <span className="truncate">
            Parsing the doc (<span className="font-medium">{ragState.pendingFileName}</span>)…
          </span>
        </div>
      )}

      {ragState.status === "ready" && ragState.indexedFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[#7d7c82] dark:text-[#9e9e9e]">PDF Context:</span>
          {ragState.indexedFiles.map((file) => (
            <span
              key={file.fileName}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-2.5 py-0.5 text-xs dark:border-[#343438] dark:bg-[#25232c]"
            >
              <FileTextIcon className="size-3 shrink-0 opacity-70" />
              <span className="max-w-44 truncate">{file.fileName}</span>
              <span className="text-[#7d7c82] dark:text-[#9e9e9e]">
                ({file.pageCount}p)
              </span>
              <button
                type="button"
                onClick={() => onRemovePdf(file.fileName)}
                aria-label={`Remove ${file.fileName}`}
                className="rounded-full p-0.5 text-[#7d7c82] transition-colors hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#f6f8fc]"
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {ragState.status === "error" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-red-700 dark:text-red-300">
          <span className="min-w-0 flex-1">{ragState.error ?? "RAG error"}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            {ragState.pendingFileName && (
              <button
                type="button"
                onClick={onRetryCache}
                className="rounded-full border border-red-300 px-2.5 py-1 text-xs font-medium dark:border-red-800"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={onCancelPending}
              className="rounded-full px-2.5 py-1 text-xs opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const COWORK_PLAYBOOKS = [
  {
    id: "bookings",
    label: "Check Bookings",
    icon: CalendarPlusIcon,
    prompt:
      "Check my Google Calendar bookings and free slots for tomorrow, and summarize them concisely.",
  },
  {
    id: "email_calendar",
    label: "Email → Calendar",
    icon: ListChecksIcon,
    prompt:
      "Search my Gmail for recent bookings or invitations, check free slots, and add or update the Google Calendar event.",
  },
  {
    id: "csv",
    label: "Expense CSV & GST",
    icon: FileSpreadsheetIcon,
    prompt: "Calculate totals + 18% GST and save an expenses.csv table in workspace for: ",
  },
  {
    id: "url",
    label: "Drive / URL Brief",
    icon: LinkIcon,
    prompt:
      "Read my Drive file or this URL and save an actionable - [ ] brief.md in workspace: ",
  },
] as const;

type EmptyStateProps = {
  selectedModel: LocalModelId;
  onModelChange: (model: LocalModelId) => void;
  thinkingEnabled: boolean;
  onToggleThinking: () => void;
  ragState: RagUiState;
  onApproveRagDownload: () => void;
  onCancelRagPending: () => void;
  onRetryRagCache: () => void;
  onRemoveRagPdf: (fileName: string) => void;
  onOpenGuide?: () => void;
};

const useWelcomeChatMode = () => {
  const threadIsEmpty = useAuiState((s) => s.thread.isEmpty);
  return { activeChat: !threadIsEmpty };
};

const SimpleEmptyState: FC<EmptyStateProps & { onOpenSettings?: () => void }> = ({
  selectedModel,
  onModelChange,
  thinkingEnabled,
  onToggleThinking,
  ragState,
  onApproveRagDownload,
  onCancelRagPending,
  onRetryRagCache,
  onRemoveRagPdf,
  onOpenSettings,
}) => {
  const { activeChat } = useWelcomeChatMode();

  return (
    <div data-slot="welcome-state" data-active-chat={activeChat} className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(1rem+var(--ci-safe-bottom))]">
      <div data-slot="empty-state-content" className="mx-auto flex min-h-0 w-full max-w-(--thread-max-width) flex-1 flex-col overflow-y-auto overscroll-contain">
        {activeChat ? <ActiveChatScreen /> : <WelcomeScreen />}
        <LocalModelBanner />
        <RagStatusPanel
          ragState={ragState}
          onApproveDownload={onApproveRagDownload}
          onCancelPending={onCancelRagPending}
          onRetryCache={onRetryRagCache}
          onRemovePdf={onRemoveRagPdf}
        />
      </div>
      <div data-slot="empty-composer" className="mx-auto w-full max-w-(--thread-max-width) shrink-0 pb-1">
        <Composer
          placeholder="Ask anything..."
          selectedModel={selectedModel}
          onModelChange={onModelChange}
          thinkingEnabled={thinkingEnabled}
          onToggleThinking={onToggleThinking}
          onOpenSettings={onOpenSettings}
        />
      </div>
    </div>
  );
};

const EmptyState: FC<EmptyStateProps> = ({
  selectedModel,
  onModelChange,
  thinkingEnabled,
  onToggleThinking,
  ragState,
  onApproveRagDownload,
  onCancelRagPending,
  onRetryRagCache,
  onRemoveRagPdf,
  onOpenGuide,
}) => {
  const { activeChat } = useWelcomeChatMode();

  return (
    <div data-slot="empty-state" data-active-chat={activeChat} className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(0.5rem+var(--ci-safe-bottom))]">
      <div data-slot="empty-state-content" className="mx-auto flex min-h-0 w-full max-w-(--thread-max-width) flex-1 flex-col overflow-y-auto overscroll-contain">
        {activeChat ? <ActiveChatScreen /> : <WelcomeScreen onOpenGuide={onOpenGuide} />}
        <LocalModelBanner />

        <RagStatusPanel
          ragState={ragState}
          onApproveDownload={onApproveRagDownload}
          onCancelPending={onCancelRagPending}
          onRetryCache={onRetryRagCache}
          onRemovePdf={onRemoveRagPdf}
        />

      </div>
      <div data-slot="empty-composer" className="mx-auto w-full max-w-(--thread-max-width) shrink-0 pb-1">
        <Composer
          placeholder="Ask anything..."
          selectedModel={selectedModel}
          onModelChange={onModelChange}
          thinkingEnabled={thinkingEnabled}
          onToggleThinking={onToggleThinking}
        />
      </div>
    </div>
  );
};

const ThinkingToggle: FC<{
  enabled: boolean;
  onToggle: () => void;
}> = ({ enabled, onToggle }) => {
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const settings = useSettingsStore();
  const level = enabled ? (settings.thinkingBudgetTokens <= 512 ? 'low' : 'high') : 'off';
  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-[#b9a98f] bg-[#f0eff2] px-3 dark:bg-[#25232c] sm:h-8">
      <BrainIcon className="size-3.5 shrink-0" />
      <select aria-label="Thinking level" title="Thinking level" value={level} disabled={isRunning}
        className="max-w-44 bg-transparent text-sm outline-none disabled:opacity-60"
        onChange={(event) => {
          const next = event.target.value;
          const shouldThink = next !== 'off';
          settingsStore.patch({ thinkingBudgetTokens: next === 'high' ? 2048 : 256, defaultThinking: shouldThink });
          if (enabled !== shouldThink) onToggle();
        }}>
        <option value="off">Thinking: Off</option>
        <option value="low">Thinking: Low</option>
        <option value="high">Thinking: High</option>
      </select>
    </div>
  );
};

const Composer: FC<{
  placeholder: string;
  selectedModel: LocalModelId;
  onModelChange: (model: LocalModelId) => void;
  thinkingEnabled: boolean;
  onToggleThinking: () => void;
  onOpenSettings?: () => void;
}> = ({
  placeholder,
  selectedModel,
  onModelChange,
  thinkingEnabled,
  onToggleThinking,
  onOpenSettings,
}) => {
  return (
    <ComposerPrimitive.Root
      data-slot="composer-root"
      className="ci-glass group/composer mx-auto flex w-full max-w-(--thread-max-width) flex-col rounded-2xl border border-[#e8e7e7] bg-white shadow-[0_8px_24px_rgba(25,22,38,0.06)] transition-[border-color,box-shadow] duration-180 ease-[var(--ci-ease-out)] focus-within:border-[#333333] focus-within:shadow-[0_10px_28px_rgba(0,127,255,0.12)] dark:border-white/10 dark:bg-[#19191b]/90 dark:shadow-[0_10px_30px_rgba(0,0,0,0.28)] dark:focus-within:border-[#b9a98f]"
    >
      <AuiIf condition={(s) => !onOpenSettings && s.composer.attachments.length > 0}>
        <div className="flex flex-wrap gap-2 px-4 pt-4">
          <ComposerPrimitive.Attachments>
            {() => <AttachmentPreview removable />}
          </ComposerPrimitive.Attachments>
        </div>
      </AuiIf>

      <ComposerPrimitive.Input
        data-slot="composer-input"
        rows={1}
        maxRows={6}
        submitMode="enter"
        unstable_insertNewlineOnTouchEnter
        unstable_focusOnScrollToBottom={false}
        unstable_focusOnThreadSwitched={false}
        placeholder={placeholder}
        className="min-h-14 max-h-40 w-full resize-none overflow-y-auto bg-transparent px-5 pt-3.5 pb-1 text-base leading-6 outline-none placeholder:text-[#7d7c82] dark:placeholder:text-[#9e9e9e] sm:min-h-20 sm:pt-4 sm:text-[1.05rem] sm:leading-7"
      />

      <div data-slot="composer-controls" className="flex flex-wrap items-center justify-between gap-3 px-3 pt-0.5 pb-3">
        <div className="flex min-w-0 items-center gap-1.5">
          {!onOpenSettings && (
            <ComposerPrimitive.AddAttachment asChild>
              <button
                type="button"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#55545e] transition-[background-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.98] hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] motion-reduce:active:scale-100 sm:size-9"
                aria-label="Add attachment"
              >
                <Plus className="size-4.5" />
              </button>
            </ComposerPrimitive.AddAttachment>
          )}
          <ThinkingToggle enabled={thinkingEnabled} onToggle={onToggleThinking} />
          {onOpenSettings && (
            <>
              <ThreadListPrimitive.New
                aria-label="New chat"
                data-slot="aui_thread-list-new"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#55545e] transition-[background-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.98] hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] motion-reduce:active:scale-100 sm:size-9"
              >
                <Plus className="size-4.5" />
              </ThreadListPrimitive.New>
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open settings"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#55545e] transition-[background-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.98] hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] motion-reduce:active:scale-100 sm:size-9"
              >
                <SettingsIcon className="size-4" />
              </button>
            </>
          )}
        </div>

        <div className="flex min-w-0 items-center justify-end gap-1.5">
          <ModelPicker
            selectedModel={selectedModel}
            onModelChange={onModelChange}
          />
          <ComposerPrimaryAction />
        </div>
      </div>
    </ComposerPrimitive.Root>
  );
};

const ComposerPrimaryAction: FC = () => {
  return (
    <div className="relative size-11 shrink-0 sm:size-10">
      <AuiIf condition={(s) => s.thread.isRunning}>
        <ComposerPrimitive.Cancel
          aria-label="Stop generating"
          className={cn(
            composerPrimaryActionClassName,
            composerPrimaryActionColorsClassName,
          )}
        >
          <Square className="size-3.5 fill-current" />
        </ComposerPrimitive.Cancel>
      </AuiIf>

      <AuiIf
        condition={(s) => !s.thread.isRunning && s.composer.dictation != null}
      >
        <ComposerPrimitive.StopDictation
          aria-label="Stop voice input"
          className={cn(
            composerPrimaryActionClassName,
            composerPrimaryActionColorsClassName,
          )}
        >
          <Square className="size-3.5 animate-pulse fill-current" />
        </ComposerPrimitive.StopDictation>
      </AuiIf>

      <AuiIf
        condition={(s) =>
          !s.thread.isRunning &&
          s.composer.dictation == null &&
          !s.composer.isEmpty
        }
      >
        <ComposerPrimitive.Send
          aria-label="Send message"
          onPointerDown={(event) => event.preventDefault()}
          className={cn(
            composerPrimaryActionClassName,
            composerPrimaryActionColorsClassName,
          )}
        >
          <ArrowRight className="size-5" />
        </ComposerPrimitive.Send>
      </AuiIf>

      <AuiIf
        condition={(s) =>
          !s.thread.isRunning &&
          s.composer.dictation == null &&
          s.composer.isEmpty
        }
      >
        <ComposerPrimitive.Dictate
          aria-label="Start voice input"
          className={cn(
            composerPrimaryActionClassName,
            composerPrimaryActionColorsClassName,
          )}
        >
          <AudioLines className="size-5" />
        </ComposerPrimitive.Dictate>
      </AuiIf>
    </div>
  );
};

function describeModel(id: string, developerMode: boolean): {
  id: string;
  name: string;
  shortName: string;
  description: string;
} {
  const lower = id.toLowerCase();
  if (import.meta.env.VITE_HOSTED_DEMO === 'true') {
    return { id, name:'Terminus 1', shortName:'Terminus 1', description:'Hosted multilingual assistant' };
  }
  if (lower.includes("terminus") || lower.includes("opd-dense") || lower.includes("spark")) {
    const quant = lower.includes("q4_0") ? "Q4_0" : "Q4_K_M";
    return {
      id,
      name: quant === "Q4_K_M" ? "Terminus 1 (Q4_K_M)" : "Terminus 1",
      shortName: "Terminus 1",
      description: developerMode
        ? `On-device 1.57B · ${quant} · Hybrid SWA · English & 7 Indic`
        : "Private on-device assistant",
    };
  }
  if (lower.startsWith("lfm3")) {
    return {
      id,
      name: id,
      shortName: "lfm3",
      description: developerMode
        ? "On-device 1.7B · nvfp4 · 256K ctx · Tools & Thinking"
        : "Private on-device assistant",
    };
  }
  return {
    id,
    name: id,
    shortName: id.split(":")[0] || id,
    description: developerMode ? "Local OpenAI-compatible runtime model" : "Hosted model",
  };
}

const ModelPicker: FC<{
  selectedModel: LocalModelId;
  onModelChange: (model: LocalModelId) => void;
}> = ({ selectedModel, onModelChange }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const { availableModels } = useTelemetryStore();
  const { developerMode } = useSettingsStore();
  const modelIds = availableModels.includes(selectedModel)
    ? availableModels
    : [selectedModel, ...availableModels];
  const models = modelIds.map((id) => describeModel(id, developerMode));
  const current = models.find((m) => m.id === selectedModel) ?? models[0]!;

  useEffect(() => {
    if (!menuOpen) return;
    return registerBackDismissHandler(() => {
      setMenuOpen(false);
      return true;
    });
  }, [menuOpen]);

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger
        disabled={isRunning}
        aria-label={`Select model, current model ${current.name}`}
        title={`Current model: ${current.name}`}
        className="flex h-11 min-w-0 shrink items-center gap-1 rounded-full px-2 text-[11px] text-[#55545e] transition-[background-color,color,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] active:scale-[0.98] hover:bg-[#f0eff2] hover:text-[#24232b] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:active:scale-100 sm:h-8 sm:px-2.5 sm:text-sm dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc]"
      >
        <span className="max-w-20 truncate sm:max-w-none">
          <span className="sm:hidden">{current.shortName}</span>
          <span className="hidden sm:inline">{current.name}</span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-2rem))] max-h-[min(70dvh,32rem)] overflow-y-auto overscroll-contain">
        {models.map((m) => (
          <DropdownMenuItem
            key={m.id}
            onClick={() => onModelChange(m.id)}
            className="flex min-h-12 items-start gap-3 py-2.5"
          >
              <span className="mt-0.5 flex size-4 items-center justify-center text-[#333333]">
              {m.id === selectedModel ? <CheckIcon /> : null}
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-foreground font-mono text-xs">{m.name}</span>
              <span className="text-muted-foreground text-xs">
                {m.description}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const UnifiedControlsPanel: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedModel: LocalModelId;
  onModelChange: (model: LocalModelId) => void;
  workspaceFileCount: number;
  pinnedCount: number;
  activeConnectorCount: number;
  isWorkspaceOpen: boolean;
  activeWorkspaceTab: "files" | "connections";
  onOpenWorkspace: () => void;
  onOpenConnections: () => void;
  onSelectPlaybook: (prompt: string) => void;
}> = ({
  open,
  onOpenChange,
  selectedModel,
  onModelChange,
  workspaceFileCount,
  pinnedCount,
  activeConnectorCount,
  isWorkspaceOpen,
  activeWorkspaceTab,
  onOpenWorkspace,
  onOpenConnections,
  onSelectPlaybook,
}) => {
  useEffect(() => {
    if (!open) return;
    return registerBackDismissHandler(() => {
      onOpenChange(false);
      return true;
    });
  }, [open, onOpenChange]);

  const openSection = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        render={
          <button
            type="button"
            data-slot="header-controls-toggle"
            aria-label="Assistant tools and settings"
            className={cn(
              "ci-glass relative flex size-10 shrink-0 items-center justify-center rounded-full border border-[#e8e7e7] bg-[#ffffff] text-[#55545e] transition-colors hover:bg-[#f0eff2] hover:text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] sm:size-8",
              open && "border-[#333333] text-[#333333] dark:border-[#333333] dark:text-[#b9a98f]",
            )}
          />
        }
      >
        <SlidersHorizontalIcon className="size-4" />
        {activeConnectorCount > 0 && (
          <span
            aria-label="A connection is active"
            className="absolute top-1 right-1 size-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#19191b]"
          />
        )}
      </SheetTrigger>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="ci-unified-controls-sheet ci-glass-rail gap-0 overflow-hidden border-l border-[#e8e7e7] bg-[#ffffff] p-0 text-[#24232b] dark:border-[#343438] dark:bg-[#141416] dark:text-[#f6f8fc]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e8e7e7] px-5 py-4 dark:border-[#343438]">
          <div className="min-w-0">
            <SheetTitle className="text-base font-semibold">Assistant controls</SheetTitle>
            <p className="mt-0.5 text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
              Workspace, connections, model and quick actions
            </p>
          </div>
          <button
            type="button"
            aria-label="Close assistant controls"
            onClick={(event) => {
              event.stopPropagation();
              onOpenChange(false);
            }}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#7d7c82] transition-colors hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc]"
          >
            <XIcon className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 pb-[calc(1rem+var(--ci-safe-bottom))]">
          <section aria-labelledby="controls-workspace-heading">
            <h3 id="controls-workspace-heading" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#7d7c82] dark:text-[#9e9e9e]">Workspace</h3>
            <button
              type="button"
              data-slot="controls-workspace-action"
              onClick={() => openSection(onOpenWorkspace)}
              aria-pressed={isWorkspaceOpen && activeWorkspaceTab === "files"}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 py-2.5 text-left transition-colors hover:bg-[#f0eff2] aria-pressed:border-[#333333]/50 dark:border-[#343438] dark:bg-[#19191b] dark:hover:bg-[#25232c]"
            >
              <FolderKanbanIcon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Open Workspace</span>
                <span className="block truncate text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
                  {workspaceFileCount} saved file{workspaceFileCount === 1 ? "" : "s"}{pinnedCount > 0 ? ` · ${pinnedCount} pinned` : ""}
                </span>
              </span>
              <ChevronRightIcon className="size-4 shrink-0 opacity-60" />
            </button>
          </section>

          <section aria-labelledby="controls-connections-heading">
            <h3 id="controls-connections-heading" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#7d7c82] dark:text-[#9e9e9e]">Connections</h3>
            <button
              type="button"
              data-slot="controls-connections-action"
              onClick={() => openSection(onOpenConnections)}
              aria-pressed={isWorkspaceOpen && activeWorkspaceTab === "connections"}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 py-2.5 text-left transition-colors hover:bg-[#f0eff2] aria-pressed:border-[#333333]/50 dark:border-[#343438] dark:bg-[#19191b] dark:hover:bg-[#25232c]"
            >
              <span className={cn("size-2 shrink-0 rounded-full", activeConnectorCount > 0 ? "bg-emerald-500" : "bg-[#9e9e9e]")} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Open Connections</span>
                <span className="block text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
                  {activeConnectorCount > 0 ? "Connected" : "No connections active"}
                </span>
              </span>
              <ChevronRightIcon className="size-4 shrink-0 opacity-60" />
            </button>
          </section>

          <section aria-labelledby="controls-appearance-heading">
            <h3 id="controls-appearance-heading" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#7d7c82] dark:text-[#9e9e9e]">Appearance</h3>
            <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 dark:border-[#343438] dark:bg-[#19191b]">
              <span className="text-sm font-medium">Theme</span>
              <HeaderThemeToggle />
            </div>
          </section>

          <section aria-labelledby="controls-model-heading">
            <h3 id="controls-model-heading" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#7d7c82] dark:text-[#9e9e9e]">Model</h3>
            <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 dark:border-[#343438] dark:bg-[#19191b]">
              <span className="text-sm font-medium">Choose model</span>
              <ModelPicker selectedModel={selectedModel} onModelChange={onModelChange} />
            </div>
          </section>

          <section aria-labelledby="controls-quick-actions-heading">
            <h3 id="controls-quick-actions-heading" className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#7d7c82] dark:text-[#9e9e9e]">Quick actions</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {COWORK_PLAYBOOKS.map(({ id, label, icon: Icon, prompt }) => (
                <button
                  key={id}
                  type="button"
                  data-slot={`controls-quick-action-${id}`}
                  onClick={() => openSection(() => requestAnimationFrame(() => onSelectPlaybook(prompt)))}
                  className="flex min-h-12 items-center gap-2.5 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 py-2.5 text-left text-sm transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:bg-[#19191b] dark:hover:bg-[#25232c]"
                >
                  <Icon className="size-4 shrink-0 text-[#333333]" />
                  <span className="min-w-0 flex-1">{label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
};

const AssistantAvatar: FC<{ phase: AssistantPhase }> = ({ phase }) => {
  const isGenerating = useAuiState(
    (s) => s.thread.isRunning && s.message.isLast,
  );
  const hasResponseContent = useAuiState((s) => s.message.content.length > 0);

  return <ThinkingIndicator phase={phase} isActive={isGenerating && !hasResponseContent} />;
};

const AssistantPhaseLabel: FC<{ phase: AssistantPhase }> = ({ phase }) => {
  const isGenerating = useAuiState(
    (s) => s.thread.isRunning && s.message.isLast,
  );
  const hasContent = useAuiState((s) => s.message.content.length > 0);

  if (!isGenerating || hasContent) {
    return null;
  }

  const label = phase === "searching_docs" ? "Parsing the doc..." : "Thinking...";

  return (
    <p role="status" aria-live="polite" className="mt-1.5 min-h-5 text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
      {label}
    </p>
  );
};

const AssistantPendingPart: FC<{ status: { type: string } }> = ({ status }) => {
  const hasToolCall = useAuiState((s) =>
    s.message.content.some((part) => part.type === "tool-call"),
  );

  if (status.type !== "running" || !hasToolCall) {
    return null;
  }

  return (
    <p
      data-slot="assistant-pending-part"
      className="mt-1.5 flex items-center gap-1.5 text-xs text-[#7d7c82] dark:text-[#9e9e9e]"
    >
      <Loader2Icon className="size-3 animate-spin motion-reduce:animate-none" />
      <span>Reading tool output...</span>
    </p>
  );
};

const RagSources: FC = () => {
  const ragSources = useAuiState(
    (s) => s.message.metadata?.custom?.ragSources as RagMatch[] | undefined,
  );

  if (!ragSources || ragSources.length === 0) {
    return null;
  }

  const isFullContext = ragSources.every((src) => src.score === 1);

  return (
    <div
      data-slot="rag-sources"
      className="mt-3 space-y-1.5 rounded-2xl border border-[#e8e7e7] bg-[#ffffff] p-3 text-xs dark:border-[#343438] dark:bg-[#19191b]"
    >
      <p className="font-medium text-[#55545e] dark:text-[#b4bfce]">
        {isFullContext ? "Document Context" : "Retrieved Sources"}
      </p>
      <div className="space-y-1.5">
        {ragSources.map((src, idx) => (
          <div
            key={`${src.fileName}-${src.pageNumber}-${idx}`}
            className="rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-2.5 py-2 dark:border-[#303034] dark:bg-[#141416]"
          >
            <div className="flex items-center justify-between gap-2 font-medium text-[#24232b] dark:text-[#ebe9ee]">
              <span className="truncate">
                [{idx + 1}] {src.fileName} · p. {src.pageNumber}
              </span>
              {!isFullContext && (
                <span className="shrink-0 tabular-nums text-[#7d7c82] dark:text-[#9e9e9e]">
                  {(src.score * 100).toFixed(0)}%
                </span>
              )}
            </div>
            <p className="mt-1 line-clamp-2 text-[#55545e] dark:text-[#b4bfce]">
              {src.text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

const ReasoningBlock: ReasoningMessagePartComponent = ({ text, status }) => {
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const hasAnswerStarted = useAuiState((s) =>
    s.message.content.some(
      (part) => part.type === "text" && part.text.length > 0,
    ),
  );
  const isThinkingComplete = status.type !== "running" || hasAnswerStarted;
  const isOpen = userExpanded ?? true;

  if (!text) return null;

  return (
    <div
      data-slot="reasoning-block"
      className="mb-3 rounded-2xl border border-[#e8e7e7] bg-[#f0eff2]/60 px-3.5 py-2.5 text-xs dark:border-[#343438] dark:bg-[#141416]/85"
    >
      <button
        type="button"
        onClick={() => setUserExpanded(!isOpen)}
        className="flex w-full items-center justify-between gap-2 text-left font-medium text-[#55545e] transition-colors hover:text-[#24232b] dark:text-[#b4bfce] dark:hover:text-[#ebe9ee]"
      >
        <span className="flex items-center gap-1.5">
          {isOpen ? (
            <ChevronDownIcon className="size-3.5 shrink-0" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0" />
          )}
          <span>{isThinkingComplete ? "Completed thinking" : "Thinking…"}</span>
        </span>
      </button>
      {isOpen && (
        <div className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap border-t border-[#e8e7e7] pt-2 leading-relaxed text-[#55545e] dark:border-[#303034] dark:text-[#b4bfce]">
          {text}
        </div>
      )}
    </div>
  );
};

const ChatMessage: FC<{ assistantPhase: AssistantPhase }> = ({
  assistantPhase,
}) => {
  return (
    <MessagePrimitive.Root className="group/message mx-auto flex w-full max-w-(--thread-max-width) flex-col gap-2 py-4">
      <AuiIf condition={(s) => s.message.role === "user" && s.message.composer.isEditing}>
        <div className="flex justify-end">
          <ComposerPrimitive.Root
            data-slot="message-edit-composer"
            className="ci-glass flex w-full max-w-[85%] flex-col rounded-2xl border border-[#e8e7e7] bg-white shadow-sm focus-within:border-[#333333] dark:border-white/10 dark:bg-[#19191b]/90"
          >
            <ComposerPrimitive.Input
              rows={1}
              maxRows={6}
              submitMode="ctrlEnter"
              unstable_focusOnScrollToBottom={false}
              unstable_focusOnThreadSwitched={false}
              aria-label="Edit message"
              className="min-h-14 max-h-36 w-full resize-none overflow-y-auto bg-transparent px-4 pt-3 pb-1 text-sm leading-6 outline-none"
            />
            <div className="flex items-center justify-end gap-2 px-3 pb-3">
              <ComposerPrimitive.Cancel
                aria-label="Cancel editing"
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-[#e8e7e7] px-3 text-xs font-medium text-[#55545e] transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]"
              >
                Cancel
              </ComposerPrimitive.Cancel>
              <ComposerPrimitive.Send
                aria-label="Save edited message"
                className="inline-flex min-h-9 items-center justify-center rounded-full bg-[#333333] px-3 text-xs font-medium text-white transition-colors hover:bg-[#505050] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save
              </ComposerPrimitive.Send>
            </div>
          </ComposerPrimitive.Root>
        </div>
      </AuiIf>

      <AuiIf condition={(s) => s.message.role === "user" && !s.message.composer.isEditing}>
        <div className="flex flex-col items-end gap-2">
          {import.meta.env.VITE_APP_VARIANT !== 'simple' && (
            <div className="flex max-w-full flex-wrap justify-end gap-2">
              <MessagePrimitive.Attachments>
                {() => <AttachmentPreview removable={false} />}
              </MessagePrimitive.Attachments>
            </div>
          )}

          <div className="flex items-start gap-2">
            <ActionBarPrimitive.Root data-slot="message-actions" className="mt-1 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100">
              <ActionBarPrimitive.Copy className={messageActionClassName}>
                <CopyIcon className="size-4" />
              </ActionBarPrimitive.Copy>
              <ActionBarPrimitive.Edit className={messageActionClassName}>
                <PencilIcon className="size-4" />
              </ActionBarPrimitive.Edit>
            </ActionBarPrimitive.Root>

            <div className="max-w-[85%] rounded-2xl rounded-tr-md border border-[#333333] bg-[#333333] px-4 py-3 text-white shadow-sm">
              <div className="prose prose-sm dark:prose-invert prose-p:my-0 wrap-break-word">
                <MessagePrimitive.Parts
                  components={{ Text: MarkdownText, Reasoning: ReasoningBlock }}
                />
              </div>
            </div>
          </div>

          <BranchPicker className="mr-3" />
        </div>
      </AuiIf>

      <AuiIf condition={(s) => s.message.role === "assistant"}>
        <div className="flex items-start gap-3">
          <AssistantAvatar phase={assistantPhase} />

          <div className="min-w-0 flex-1">
            <AssistantPhaseLabel phase={assistantPhase} />
            <AuiIf condition={(s) => s.message.content.length > 0}>
              <div className="ci-glass-card min-w-0 max-w-full overflow-hidden prose prose-sm dark:prose-invert prose-li:my-1 prose-p:my-2 prose-ul:my-2 wrap-break-word rounded-2xl rounded-tl-md border border-[#e8e7e7] bg-white px-4 py-3 text-[#24232b] dark:border-[#303034] dark:bg-[#19191b] dark:text-[#ebe9ee]">
                <MessagePrimitive.Parts
                  components={{
                    Text: MarkdownText,
                    Reasoning: ReasoningBlock,
                    Empty: AssistantPendingPart,
                  }}
                />
              </div>
            </AuiIf>
            <RagSources />
            <AuiIf condition={(s) => s.message.status?.type === 'incomplete' && s.message.status.reason === 'length'}>
              <p role="status" className="mt-2 text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
                Response reached the token or context limit. Ask to continue, or start a new chat for more space.
              </p>
            </AuiIf>
            <MessagePrimitive.Error>
              <ErrorPrimitive.Root className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
                <ErrorPrimitive.Message className="line-clamp-3" />
              </ErrorPrimitive.Root>
            </MessagePrimitive.Error>

            <div className="mt-2 flex min-h-8 items-center gap-2">
              <AuiIf
                condition={(s) =>
                  !(s.thread.isRunning && s.message.isLast) &&
                  s.message.status?.type !== "running"
                }
              >
                <BranchPicker />
                <ActionBarPrimitive.Root data-slot="message-actions" className="flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100">
                  <ActionBarPrimitive.Reload className={messageActionClassName}>
                    <RefreshCwIcon className="size-4" />
                  </ActionBarPrimitive.Reload>
                  <ActionBarPrimitive.Copy className={messageActionClassName}>
                    <AuiIf condition={(s) => s.message.isCopied}>
                      <CheckIcon className="size-4" />
                    </AuiIf>
                    <AuiIf condition={(s) => !s.message.isCopied}>
                      <CopyIcon className="size-4" />
                    </AuiIf>
                  </ActionBarPrimitive.Copy>
                  <AuiIf condition={(s) => s.message.speech == null}>
                    <ActionBarPrimitive.Speak
                      title="Read aloud"
                      className={messageActionClassName}
                    >
                      <Volume2Icon className="size-4" />
                    </ActionBarPrimitive.Speak>
                  </AuiIf>
                  <AuiIf condition={(s) => s.message.speech != null}>
                    <ActionBarPrimitive.StopSpeaking
                      title="Stop speaking"
                      className={messageActionClassName}
                    >
                      <Square className="size-3.5 fill-current" />
                    </ActionBarPrimitive.StopSpeaking>
                  </AuiIf>
                </ActionBarPrimitive.Root>
              </AuiIf>
            </div>
          </div>
        </div>
      </AuiIf>
    </MessagePrimitive.Root>
  );
};

const BranchPicker: FC<BranchPickerPrimitive.Root.Props> = ({
  className,
  ...props
}) => {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      className={cn(
        "inline-flex items-center gap-1 text-xs text-[#7d7c82] dark:text-[#9e9e9e]",
        className,
      )}
      {...props}
    >
      <BranchPickerPrimitive.Previous className={messageActionClassName}>
        <ChevronLeftIcon className="size-4" />
      </BranchPickerPrimitive.Previous>
      <span className="min-w-9 text-center">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next className={messageActionClassName}>
        <ChevronRightIcon className="size-4" />
      </BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
};

const AttachmentTypeLabel: FC = () => {
  const typeLabel = useAuiState((s) => {
    switch (s.attachment.type) {
      case "image":
        return "Image";
      case "document":
        return "Document";
      case "file":
        return "File";
      default:
        return s.attachment.type;
    }
  });

  return <span>{typeLabel}</span>;
};

const AttachmentPreview: FC<{ removable: boolean }> = ({ removable }) => {
  const src = useAttachmentSrc();

  return (
    <AttachmentPrimitive.Root className="group/attachment relative">
      <div className="flex max-w-65 items-center gap-3 rounded-2xl border border-[#e8e7e7] bg-[#f0eff2] py-2 pr-3 pl-2 transition-colors hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#25232c] dark:hover:bg-[#26374a]">
        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#ffffff] text-[#55545e] dark:bg-[#141416] dark:text-[#b4bfce]">
          {src ? (
            <img
              src={src}
              alt="Attachment"
              className="size-full object-cover"
            />
          ) : (
            <FileIcon className="size-4" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm leading-5 text-[#24232b] dark:text-[#ebe9ee]">
            <AttachmentPrimitive.Name />
          </p>
          <p className="text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
            <AttachmentTypeLabel />
          </p>
        </div>
      </div>

      {removable ? (
        <AttachmentPrimitive.Remove
          data-slot="attachment-remove"
          aria-label="Remove attachment"
          className="absolute -top-2 -right-2 flex size-8 items-center justify-center rounded-full bg-[#e8e7e7] text-[#55545e] opacity-0 transition-[background-color,color,opacity,transform] duration-[var(--ci-duration-quick)] ease-[var(--ci-ease-out)] group-hover/attachment:opacity-100 group-focus-within/attachment:opacity-100 [@media(pointer:coarse)]:opacity-100 hover:bg-[#e8e7e7] active:scale-[0.95] dark:bg-[#343438] dark:text-[#c9c6d1] dark:hover:bg-[#343438] motion-reduce:active:scale-100"
        >
          <XIcon className="size-3.5" />
        </AttachmentPrimitive.Remove>
      ) : null}
    </AttachmentPrimitive.Root>
  );
};

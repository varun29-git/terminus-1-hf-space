import { type ChangeEvent, type FC, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import {
  CheckCircle2Icon,
  CheckIcon,
  CircleIcon,
  Code2Icon,
  CopyIcon,
  EyeIcon,
  FileCode2Icon,
  FilePlus2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderOpenIcon,
  FolderSyncIcon,
  Loader2Icon,
  PencilIcon,
  PinIcon,
  Share2Icon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from 'lucide-react';
import { ConnectionsPanel } from '@/components/ConnectionsPanel';
import { connectorStore, useConnectorStore } from '@/lib/connectors/connectorStore';
import { hasMath, loadKatexPlugins } from '@/components/assistant-ui/elements/markdown-text';
import { preprocessMath } from '@/lib/markdown-math';
import { registerBackDismissHandler } from '@/lib/platform/bridge';
import { useExecutionPlan } from '@/lib/planStore';
import { warmLocalPrefixCache } from '@/lib/terminusAdapter';
import {
  parseCsvTable,
  toggleMarkdownChecklistLine,
  useWorkspaceStore,
  workspaceStore,
  type WorkspaceFile,
  type WorkspaceFileKind,
} from '@/lib/workspaceStore';

interface WorkspaceDrawerProps {
  open: boolean;
  onClose: () => void;
  onDraftPrompt?: (promptText: string) => void;
  activeTab?: 'files' | 'connections';
  onTabChange?: (tab: 'files' | 'connections') => void;
}

function FileKindIcon({ kind, className }: { kind: WorkspaceFileKind; className?: string }) {
  if (kind === 'csv') return <FileSpreadsheetIcon className={className} />;
  if (kind === 'html') return <FileCode2Icon className={className} />;
  return <FileTextIcon className={className} />;
}

function formatUpdatedLabel(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const CsvViewer: FC<{ content: string }> = ({ content }) => {
  const table = useMemo(() => parseCsvTable(content), [content]);
  if (table.headers.length === 0) {
    return (
      <p className="text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
        Empty CSV file. Switch to Edit to add rows.
      </p>
    );
  }

  const hasNumericSummary = table.numericSummaries.some((s) => s !== null);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-[#e8e7e7] dark:border-[#303034]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-[#f0eff2] text-[#24232b] dark:bg-[#141416] dark:text-[#f6f8fc]">
            <tr>
              <th className="border-b border-[#e8e7e7] px-2.5 py-1.5 font-mono text-[10px] text-[#7d7c82] dark:border-[#303034] dark:text-[#9e9e9e]">
                #
              </th>
              {table.headers.map((header, idx) => (
                <th
                  key={`${header}-${idx}`}
                  className="border-b border-[#e8e7e7] px-2.5 py-1.5 font-semibold whitespace-nowrap dark:border-[#303034]"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                className="odd:bg-[#ffffff] even:bg-[#f4f6f9] dark:odd:bg-[#19191b] dark:even:bg-[#141416]"
              >
                <td className="border-b border-[#e8e7e7]/70 px-2.5 py-1.5 font-mono text-[10px] text-[#7d7c82] tabular-nums dark:border-[#303034]/70 dark:text-[#9e9e9e]">
                  {rowIdx + 1}
                </td>
                {row.map((cell, colIdx) => {
                  const isNumeric = table.numericSummaries[colIdx] !== null;
                  return (
                    <td
                      key={colIdx}
                      className={`border-b border-[#e8e7e7]/70 px-2.5 py-1.5 whitespace-nowrap dark:border-[#303034]/70 ${
                        isNumeric ? 'text-right font-mono tabular-nums' : ''
                      }`}
                    >
                      {cell}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {hasNumericSummary && (
            <tfoot className="bg-[#f0eff2] font-medium text-[#24232b] dark:bg-[#141416] dark:text-[#f6f8fc]">
              <tr>
                <td className="px-2.5 py-1.5 font-mono text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                  Sum
                </td>
                {table.numericSummaries.map((summary, idx) => (
                  <td
                    key={idx}
                    className="px-2.5 py-1.5 text-right font-mono text-[11px] whitespace-nowrap tabular-nums"
                  >
                    {summary ? summary.sum.toLocaleString() : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-[11px] text-[#7d7c82] dark:text-[#9e9e9e]">
        {table.rows.length} row{table.rows.length === 1 ? '' : 's'} · {table.headers.length} column
        {table.headers.length === 1 ? '' : 's'}
      </p>
    </div>
  );
};

const InteractiveMarkdownViewer: FC<{ file: WorkspaceFile }> = ({ file }) => {
  const [katexPlugins, setKatexPlugins] = useState<Awaited<ReturnType<typeof loadKatexPlugins>>>([]);

  useEffect(() => {
    if (!hasMath(file.content) || katexPlugins.length > 0) return;
    let active = true;
    void loadKatexPlugins().then((plugins) => {
      if (active) setKatexPlugins(plugins);
    });
    return () => {
      active = false;
    };
  }, [file.content, katexPlugins.length]);

  const checklistItems = useMemo(() => {
    const lines = file.content.split('\n');
    const found: Array<{ lineIndex: number; checked: boolean; text: string }> = [];
    lines.forEach((line, lineIndex) => {
      const match = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
      if (match) {
        found.push({
          lineIndex,
          checked: match[1]!.toLowerCase() === 'x',
          text: match[2]!.trim(),
        });
      }
    });
    return found;
  }, [file.content]);

  return (
    <div className="space-y-3">
      {checklistItems.length > 0 && (
        <div className="rounded-xl border border-[#e8e7e7] bg-[#f0eff2]/70 p-2.5 dark:border-[#303034] dark:bg-[#141416]">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#55545e] dark:text-[#b4bfce]">
            <span>Interactive Checklist</span>
            <span className="tabular-nums">
              {checklistItems.filter((i) => i.checked).length}/{checklistItems.length} done
            </span>
          </div>
          <div className="space-y-1">
            {checklistItems.map((item) => (
              <button
                key={item.lineIndex}
                type="button"
                onClick={() => {
                  const updated = toggleMarkdownChecklistLine(file.content, item.lineIndex);
                  workspaceStore.saveFile(file.path, updated);
                  void warmLocalPrefixCache();
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-[#ffffff] dark:hover:bg-[#19191b]"
              >
                {item.checked ? (
                  <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-[#24232b] dark:text-[#f6f8fc]" />
                ) : (
                  <CircleIcon className="mt-0.5 size-3.5 shrink-0 text-[#7d7c82] dark:text-[#9e9e9e]" />
                )}
                <span
                  className={
                    item.checked
                      ? 'text-[#7d7c82] line-through dark:text-[#9e9e9e]'
                      : 'text-[#24232b] dark:text-[#ebe9ee]'
                  }
                >
                  {item.text}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="prose prose-sm dark:prose-invert max-w-none wrap-break-word text-[#24232b] dark:text-[#ebe9ee]">
        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={katexPlugins}>
          {preprocessMath(file.content)}
        </ReactMarkdown>
      </div>
    </div>
  );
};

export const WorkspaceDrawer: FC<WorkspaceDrawerProps> = ({
  open,
  onClose,
  onDraftPrompt,
  activeTab,
  onTabChange,
}) => {
  const workspace = useWorkspaceStore();
  useConnectorStore();
  const activePlan = useExecutionPlan();
  const [localTab, setLocalTab] = useState<'files' | 'connections'>('files');
  const [viewMode, setViewMode] = useState<'preview' | 'edit' | 'source'>('preview');

  const currentTab = activeTab ?? localTab;
  const setTab = (next: 'files' | 'connections') => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const googleConnected = connectorStore.isCalendarConnected();
  const activeConnectorCount = googleConnected ? 1 : 0;
  const [draftState, setDraftState] = useState<{ path: string; text: string } | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeFile = useMemo(
    () =>
      workspace.files.find((f) => f.path === workspace.activePath) ?? workspace.files[0] ?? null,
    [workspace.files, workspace.activePath],
  );

  const isEditingActive = Boolean(activeFile && viewMode === 'edit' && draftState?.path === activeFile.path);
  const effectiveViewMode = viewMode === 'edit' && !isEditingActive ? 'preview' : viewMode;
  const draftText =
    activeFile && draftState?.path === activeFile.path ? draftState.text : (activeFile?.content ?? '');

  useEffect(() => {
    if (!open) return;
    return registerBackDismissHandler(() => {
      onClose();
      return true;
    });
  }, [open, onClose]);

  if (!open) return null;

  const showNotice = (msg: string) => {
    setStatusNote(msg);
    setTimeout(() => setStatusNote((prev) => (prev === msg ? null : prev)), 2500);
  };

  const handleImportFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const count = await workspaceStore.importBrowserFiles(files);
    e.target.value = '';
    showNotice(count > 0 ? `Imported ${count} file${count === 1 ? '' : 's'}` : 'No supported text files selected');
  };

  const handleCreateFile = () => {
    const clean = newFileName.trim();
    if (!clean) return;
    const isCsv = clean.toLowerCase().endsWith('.csv');
    const isHtml = clean.toLowerCase().endsWith('.html');
    const starter = isCsv
      ? 'Item,Amount\nSample,100\n'
      : isHtml
        ? '<!doctype html>\n<html><body style="font-family:system-ui;padding:16px"><h2>Artifact</h2></body></html>'
        : `# ${clean.replace(/\.[^.]+$/, '')}\n\n`;
    const saved = workspaceStore.saveFile(clean, starter);
    setNewFileName('');
    setCreatingNew(false);
    setDraftState({ path: saved.path, text: starter });
    setViewMode('edit');
  };

  const handleSaveEdit = () => {
    if (!activeFile) return;
    workspaceStore.saveFile(activeFile.path, draftText);
    void warmLocalPrefixCache();
    setDraftState(null);
    setViewMode('preview');
    showNotice(`Saved ${activeFile.path}`);
  };

  const handleCopy = async () => {
    if (!activeFile || typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopiedPath(activeFile.path);
    setTimeout(() => setCopiedPath((prev) => (prev === activeFile.path ? null : prev)), 1800);
  };

  const handleShareOrExport = async () => {
    if (!activeFile) return;
    const outcome = await workspaceStore.exportOrShareFile(activeFile.path);
    if (outcome === 'downloaded') showNotice(`Downloaded ${activeFile.path}`);
    else if (outcome === 'shared') showNotice('Ready to share');
  };

  const pillBtn =
    'ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#ffffff] px-3 py-2 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#f0eff2] dark:border-[#343438] dark:bg-[#141416] dark:text-[#ebe9ee] dark:hover:bg-[#25232c]';

  return (
    <aside
      data-slot="workspace-drawer"
      aria-label="Workspace"
      className="ci-glass ci-chat-surface fixed inset-0 z-40 flex flex-col bg-[#ffffff] pt-[var(--ci-safe-top)] pb-[var(--ci-safe-bottom)] text-[#24232b] lg:static lg:z-auto lg:h-full lg:w-[440px] lg:shrink-0 lg:border-l lg:border-[#e8e7e7] lg:pt-0 lg:pb-0 xl:w-[500px] dark:bg-[#0f0f10] dark:text-[#f6f8fc] dark:lg:border-[#343438]"
    >
      {/* Top Bar */}
      <header className="ci-glass flex items-center justify-between gap-2 border-b border-[#e8e7e7] px-3.5 py-2.5 dark:border-[#343438]">
        <div className="min-w-0 flex-1">
          <div className="ci-button-group flex flex-wrap items-center">
            <div
              role="tablist"
              aria-label="Workspace views"
              className="inline-flex rounded-full border border-[#e8e7e7] bg-[#f0eff2] p-0.5 dark:border-[#343438] dark:bg-[#19191b]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={currentTab === 'files'}
                onClick={() => setTab('files')}
                className={`ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition-colors ${
                  currentTab === 'files'
                    ? 'bg-[#ffffff] text-[#24232b] shadow-xs dark:bg-[#141416] dark:text-[#f6f8fc]'
                    : 'text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#ebe9ee]'
                }`}
              >
                <span>Workspace</span>
                <span className="rounded-full bg-[#e8e7e7] px-1.5 py-0.25 text-[10px] text-[#55545e] tabular-nums dark:bg-[#343438] dark:text-[#c9c6d1]">
                  {workspace.files.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={currentTab === 'connections'}
                onClick={() => setTab('connections')}
                className={`ci-action inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition-colors ${
                  currentTab === 'connections'
                    ? 'bg-[#ffffff] text-[#24232b] shadow-xs dark:bg-[#141416] dark:text-[#f6f8fc]'
                    : 'text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#ebe9ee]'
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    activeConnectorCount > 0 ? 'bg-emerald-500' : 'bg-[#9e9e9e] dark:bg-[#8494a6]'
                  }`}
                  aria-hidden="true"
                />
                <span>Connections</span>
                {activeConnectorCount > 0 && (
                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.25 text-[10px] font-medium text-emerald-700 tabular-nums dark:text-emerald-300">
                    {activeConnectorCount}
                  </span>
                )}
              </button>
            </div>
          </div>
          {currentTab === 'files' && workspace.linkedFolderName && (
            <p className="mt-1 truncate text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
              Linked folder: {workspace.linkedFolderName}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close workspace"
          className="ci-action flex size-11 items-center justify-center rounded-full text-[#55545e] transition-colors hover:bg-[#f0eff2] hover:text-[#24232b] dark:text-[#b4bfce] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc] lg:size-9"
        >
          <XIcon className="size-4" />
        </button>
      </header>

      {currentTab === 'connections' ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
          <ConnectionsPanel />
        </div>
      ) : (
        <>

      {/* Toolbar: New, Import (Phone+Mac), Link Local Folder (Desktop Chromium) */}
      <div className="ci-button-group flex flex-wrap items-center border-b border-[#e8e7e7] bg-[#f4f6f9] px-3.5 py-2 dark:border-[#343438] dark:bg-[#141416]">
        <button
          type="button"
          onClick={() => setCreatingNew((v) => !v)}
          className={pillBtn}
        >
          <FilePlus2Icon className="size-3.5" />
          New
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={pillBtn}
        >
          <UploadIcon className="size-3.5" />
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".md,.markdown,.txt,.csv,.json,.html,.htm,.log,.ics"
          onChange={(e) => void handleImportFiles(e)}
          className="hidden"
        />
        {workspace.folderSyncSupported && !workspace.linkedFolderName && (
          <button
            type="button"
            onClick={() => void workspaceStore.connectLocalFolder()}
            className={pillBtn}
          >
            <FolderOpenIcon className="size-3.5" />
            Link Folder
          </button>
        )}
        {workspace.linkedFolderName && (
          <>
            <button
              type="button"
              onClick={() =>
                void workspaceStore.syncFromLinkedFolder().then((n) => showNotice(`Synced ${n} files`))
              }
              className={pillBtn}
            >
              <FolderSyncIcon className="size-3.5" />
              Sync
            </button>
            <button
              type="button"
              onClick={() => workspaceStore.disconnectLocalFolder()}
              className="ci-action inline-flex min-h-11 items-center justify-center rounded-full px-3 text-xs text-[#7d7c82] hover:underline dark:text-[#9e9e9e]"
            >
              Unlink
            </button>
          </>
        )}
        {(statusNote || workspace.lastError) && (
          <span className="ml-auto text-[11px] text-[#55545e] dark:text-[#c9c6d1]">
            {statusNote ?? workspace.lastError}
          </span>
        )}
      </div>

      {/* Quick Inline File Creator */}
      {creatingNew && (
        <div className="flex items-center gap-2 border-b border-[#e8e7e7] bg-[#f0eff2] px-3.5 py-2 dark:border-[#343438] dark:bg-[#19191b]">
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFile();
            }}
            placeholder="brief.md, expenses.csv, or widget.html"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#e8e7e7] bg-[#ffffff] px-3 text-[16px] outline-none focus:border-[#333333] focus:ring-2 focus:ring-[#333333]/15 sm:text-xs dark:border-[#343438] dark:bg-[#0f0f10]"
          />
          <button
            type="button"
            onClick={handleCreateFile}
            className="ci-action inline-flex min-h-11 items-center justify-center rounded-full bg-[#333333] px-4 text-xs font-medium text-white dark:bg-[#333333] dark:text-white"
          >
            Create
          </button>
        </div>
      )}

      {/* Live Active Cowork Plan Strip */}
      {activePlan && activePlan.steps.length > 0 && (
        <div className="border-b border-[#e8e7e7] bg-[#f4f6f9] px-3.5 py-2 dark:border-[#343438] dark:bg-[#141416]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold">{activePlan.goal}</span>
            <span className="shrink-0 text-[10px] text-[#7d7c82] tabular-nums dark:text-[#9e9e9e]">
              {activePlan.steps.filter((s) => s.status === 'done').length}/{activePlan.steps.length}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {activePlan.steps.map((step, idx) => (
              <span
                key={`${step.title}-${idx}`}
                className="inline-flex items-center gap-1 rounded-full border border-[#e8e7e7] bg-[#ffffff] px-2 py-0.5 text-[10px] dark:border-[#303034] dark:bg-[#19191b]"
              >
                {step.status === 'done' ? (
                  <CheckCircle2Icon className="size-2.5 text-[#24232b] dark:text-[#f6f8fc]" />
                ) : step.status === 'active' ? (
                  <Loader2Icon className="size-2.5 animate-spin text-[#24232b] dark:text-[#f6f8fc]" />
                ) : (
                  <CircleIcon className="size-2.5 text-[#7d7c82] dark:text-[#9e9e9e]" />
                )}
                <span className={step.status === 'done' ? 'line-through opacity-70' : ''}>
                  {step.title}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* File Selector Chips */}
      {workspace.files.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-b border-[#e8e7e7] px-3.5 py-2 dark:border-[#343438]">
          {workspace.files.map((file) => {
            const selected = activeFile?.path === file.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => {
                  workspaceStore.selectFile(file.path);
                  setViewMode((prev) => (prev === 'edit' ? 'preview' : prev));
                }}
                className={`ci-action inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs transition-colors ${
                  selected
                    ? 'border-[#333333] bg-[#333333] text-white dark:border-[#333333] dark:bg-[#333333] dark:text-white'
                    : 'border-[#e8e7e7] bg-[#f0eff2] text-[#55545e] hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1]'
                }`}
              >
                <FileKindIcon kind={file.kind} className="size-3 shrink-0" />
                <span className="max-w-36 truncate">{file.path}</span>
                {file.pinned && <PinIcon className="size-2.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Artifact Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
        {!activeFile ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <p className="text-sm font-medium">No deliverables or workspace files yet</p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#7d7c82] dark:text-[#9e9e9e]">
              Ask Terminus 1 to create a Markdown brief, CSV expense table, checklist, or interactive HTML artifact — or import local files above to work offline.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Artifact Header + Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-mono text-xs font-semibold">
                    {activeFile.path}
                  </span>
                  <span className="rounded-full border border-[#e8e7e7] px-2 py-0.5 text-[10px] uppercase text-[#7d7c82] dark:border-[#343438] dark:text-[#9e9e9e]">
                    {activeFile.kind}
                  </span>
                </div>
                <span className="text-[10px] text-[#7d7c82] dark:text-[#9e9e9e]">
                  Updated {formatUpdatedLabel(activeFile.updatedAt)} · {activeFile.content.length} chars
                </span>
              </div>

              <div className="flex items-center gap-1 rounded-full border border-[#e8e7e7] p-0.5 dark:border-[#343438]">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    effectiveViewMode === 'preview'
                      ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                      : 'text-[#7d7c82] dark:text-[#9e9e9e]'
                  }`}
                >
                  <EyeIcon className="size-3" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('source')}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    effectiveViewMode === 'source'
                      ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                      : 'text-[#7d7c82] dark:text-[#9e9e9e]'
                  }`}
                >
                  <Code2Icon className="size-3" />
                  Raw
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftState({ path: activeFile.path, text: activeFile.content });
                    setViewMode('edit');
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    effectiveViewMode === 'edit'
                      ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                      : 'text-[#7d7c82] dark:text-[#9e9e9e]'
                  }`}
                >
                  <PencilIcon className="size-3" />
                  Edit
                </button>
              </div>
            </div>

            {effectiveViewMode === 'edit' ? (
              <div className="space-y-2">
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftState({ path: activeFile.path, text: e.target.value })}
                  rows={16}
                  className="w-full rounded-xl border border-[#e8e7e7] bg-[#ffffff] p-3 font-mono text-xs leading-relaxed outline-none focus:border-[#9e9e9e] dark:border-[#343438] dark:bg-[#19191b]"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftState(null);
                      setViewMode('preview');
                    }}
                    className={pillBtn}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="rounded-full bg-[#333333] px-3.5 py-1 text-xs font-medium text-white dark:bg-[#333333] dark:text-white"
                  >
                    Save File
                  </button>
                </div>
              </div>
            ) : effectiveViewMode === 'source' ? (
              <pre className="overflow-x-auto rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap dark:border-[#303034] dark:bg-[#19191b]">
                {activeFile.content}
              </pre>
            ) : activeFile.kind === 'csv' ? (
              <CsvViewer content={activeFile.content} />
            ) : activeFile.kind === 'html' ? (
              <iframe
                sandbox="allow-scripts"
                srcDoc={activeFile.content}
                title={activeFile.path}
                className="h-[420px] w-full rounded-xl border border-[#e8e7e7] bg-white dark:border-[#343438]"
              />
            ) : activeFile.kind === 'markdown' ? (
              <InteractiveMarkdownViewer file={activeFile} />
            ) : (
              <pre className="overflow-x-auto rounded-xl border border-[#e8e7e7] bg-[#f0eff2] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap dark:border-[#303034] dark:bg-[#19191b]">
                {activeFile.content}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Bottom File Actions */}
      {activeFile && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e8e7e7] bg-[#f4f6f9] px-3.5 py-2.5 dark:border-[#343438] dark:bg-[#141416]">
          <div className="ci-button-group flex flex-wrap items-center">
            <button
              type="button"
              onClick={() => {
                workspaceStore.togglePinned(activeFile.path);
                void warmLocalPrefixCache();
              }}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                activeFile.pinned
                  ? 'border-[#333333] bg-[#333333] text-white dark:border-[#333333] dark:bg-[#333333] dark:text-white'
                  : 'border-[#e8e7e7] bg-[#ffffff] text-[#24232b] hover:bg-[#f0eff2] dark:border-[#343438] dark:bg-[#141416] dark:text-[#ebe9ee]'
              }`}
            >
              <PinIcon className="size-3" />
              {activeFile.pinned ? 'Pinned to Chat' : 'Pin to Chat'}
            </button>
            {onDraftPrompt && (
              <button
                type="button"
                onClick={() => {
                  onDraftPrompt(`Read "${activeFile.path}" from workspace and `);
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    onClose();
                  }
                }}
                className={pillBtn}
              >
                Use in Chat
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => void handleCopy()} className={pillBtn}>
              {copiedPath === activeFile.path ? (
                <CheckIcon className="size-3" />
              ) : (
                <CopyIcon className="size-3" />
              )}
              {copiedPath === activeFile.path ? 'Copied' : 'Copy'}
            </button>
            <button type="button" onClick={() => void handleShareOrExport()} className={pillBtn}>
              <Share2Icon className="size-3" />
              Export
            </button>
            <button
              type="button"
              onClick={() => {
                workspaceStore.deleteFile(activeFile.path);
                void warmLocalPrefixCache();
              }}
              aria-label={`Delete ${activeFile.path}`}
              className="inline-flex items-center justify-center rounded-full border border-[#e8e7e7] p-1.5 text-[#7d7c82] transition-colors hover:border-red-300 hover:text-red-600 dark:border-[#343438] dark:text-[#9e9e9e] dark:hover:border-red-900 dark:hover:text-red-300"
            >
              <Trash2Icon className="size-3.5" />
            </button>
          </div>
        </footer>
      )}
        </>
      )}
    </aside>
  );
};

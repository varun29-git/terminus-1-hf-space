import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';

export type WorkspaceFileKind = 'markdown' | 'csv' | 'html' | 'text';

export interface WorkspaceFile {
  path: string;
  content: string;
  kind: WorkspaceFileKind;
  pinned: boolean;
  updatedAt: string;
}

export interface CsvTableData {
  headers: string[];
  rows: string[][];
  numericSummaries: Array<{
    columnIndex: number;
    sum: number;
    avg: number;
    count: number;
  } | null>;
}

export interface WorkspaceState {
  files: WorkspaceFile[];
  activePath: string | null;
  linkedFolderName: string | null;
  folderSyncSupported: boolean;
  lastError: string | null;
}

interface LegacySavedNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
}

interface FileSystemFileHandleLike extends FileSystemHandleLike {
  kind: 'file';
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface FileSystemDirectoryHandleLike extends FileSystemHandleLike {
  kind: 'directory';
  values: () => AsyncIterable<FileSystemHandleLike>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FileSystemFileHandleLike>;
  getDirectoryHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<FileSystemDirectoryHandleLike>;
  removeEntry: (name: string) => Promise<void>;
}

const WORKSPACE_STORAGE_KEY = 'ci_workspace_files_v1';
const LEGACY_NOTES_KEY = 'ci_local_notes_v1';
const LEGACY_MIGRATED_KEY = 'ci_workspace_migrated_v1';
const MAX_WORKSPACE_FILES = 100;
const MAX_FILE_CHARS = 120_000;
const ALLOWED_FOLDER_EXTS = new Set(['md', 'txt', 'csv', 'json', 'html', 'htm', 'log', 'ics']);

/** Determines structured viewer kind from a file path extension. */
export function detectWorkspaceFileKind(path: string): WorkspaceFileKind {
  const lower = path.toLowerCase().trim();
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  return 'text';
}

/** Normalizes relative workspace paths and rejects path-traversal attempts. */
export function normalizeWorkspacePath(rawPath: string): string {
  const cleaned = rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  if (!cleaned) return 'untitled.md';
  if (!cleaned.includes('.')) return `${cleaned}.md`;
  return cleaned;
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'note';
}

function isFolderPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    !Capacitor.isNativePlatform() &&
    window.top === window.self &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

/** Parses RFC-4180 CSV content and computes numeric sums/averages for table footers. */
export function parseCsvTable(csvText: string): CsvTableData {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(field);
      field = '';
    } else if (ch === '\r') {
      if (csvText[i + 1] === '\n') i += 1;
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else if (ch === '\n') {
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [], numericSummaries: [] };
  }

  const looksNumericCell = (val: string): boolean => {
    const cleaned = val.trim().replace(/[₹$€£,\s]/g, '');
    return cleaned.length > 0 && Number.isFinite(Number(cleaned));
  };

  const firstRowHasNumber = nonEmptyRows[0]!.some((cell) => looksNumericCell(cell));
  const rawHeaders = nonEmptyRows[0]!;
  const hasExplicitHeader = !firstRowHasNumber;

  const headers = hasExplicitHeader
    ? rawHeaders.map((h, i) => h.trim() || `Col ${i + 1}`)
    : rawHeaders.map((_, i) => `Column ${i + 1}`);
  const dataSourceRows = hasExplicitHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const bodyRows = dataSourceRows.map((r) =>
    headers.map((_, colIdx) => (r[colIdx] ?? '').trim()),
  );

  const numericSummaries = headers.map((_, colIdx) => {
    let sum = 0;
    let count = 0;
    for (const row of bodyRows) {
      const raw = (row[colIdx] ?? '').replace(/[₹$€£,\s]/g, '');
      if (!raw) continue;
      const num = Number(raw);
      if (Number.isFinite(num)) {
        sum += num;
        count += 1;
      } else if (raw !== '-' && raw !== '--') {
        return null;
      }
    }
    if (count === 0) return null;
    return {
      columnIndex: colIdx,
      sum: Number(sum.toFixed(2)),
      avg: Number((sum / count).toFixed(2)),
      count,
    };
  });

  return { headers, rows: bodyRows, numericSummaries };
}

/** Toggles a GitHub-flavored Markdown checkbox item (`- [ ]` <-> `- [x]`) at a line index. */
export function toggleMarkdownChecklistLine(content: string, targetLineIndex: number): string {
  const lines = content.split('\n');
  const line = lines[targetLineIndex];
  if (line === undefined) return content;

  if (/^(\s*[-*]\s+)\[ \](.*)$/.test(line)) {
    lines[targetLineIndex] = line.replace(/^(\s*[-*]\s+)\[ \](.*)$/, '$1[x]$2');
  } else if (/^(\s*[-*]\s+)\[[xX]\](.*)$/.test(line)) {
    lines[targetLineIndex] = line.replace(/^(\s*[-*]\s+)\[[xX]\](.*)$/, '$1[ ]$2');
  }
  return lines.join('\n');
}

function loadInitialWorkspaceFiles(): WorkspaceFile[] {
  if (typeof localStorage === 'undefined') return [];
  const loaded: WorkspaceFile[] = [];

  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.path === 'string' && typeof item.content === 'string') {
            const norm = normalizeWorkspacePath(item.path);
            loaded.push({
              path: norm,
              content: item.content,
              kind: detectWorkspaceFileKind(norm),
              pinned: Boolean(item.pinned),
              updatedAt:
                typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
            });
          }
        }
      }
    }
  } catch {
    // Ignore malformed workspace storage.
  }

  // One-time non-destructive migration of legacy local notes into `notes/<slug>.md`.
  try {
    const alreadyMigrated = localStorage.getItem(LEGACY_MIGRATED_KEY) === '1';
    const legacyRaw = !alreadyMigrated ? localStorage.getItem(LEGACY_NOTES_KEY) : null;
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (Array.isArray(legacy) && legacy.length > 0 && loaded.length === 0) {
        for (const note of legacy as LegacySavedNote[]) {
          if (!note || typeof note.title !== 'string' || typeof note.content !== 'string') continue;
          const path = normalizeWorkspacePath(`notes/${slugifyTitle(note.title)}.md`);
          loaded.push({
            path,
            content: `# ${note.title}\n\n${note.content}`,
            kind: 'markdown',
            pinned: false,
            updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date().toISOString(),
          });
        }
      }
      localStorage.setItem(LEGACY_MIGRATED_KEY, '1');
    }
  } catch {
    // Ignore malformed legacy notes.
  }

  return loaded.slice(0, MAX_WORKSPACE_FILES);
}

function persistWorkspaceFiles(files: WorkspaceFile[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(files));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

class WorkspaceStore {
  private state: WorkspaceState = {
    files: loadInitialWorkspaceFiles(),
    activePath: null,
    linkedFolderName: null,
    folderSyncSupported: isFolderPickerSupported(),
    lastError: null,
  };

  private linkedDirHandle: FileSystemDirectoryHandleLike | null = null;
  private listeners = new Set<() => void>();
  private openDrawerListeners = new Set<(path?: string, tab?: 'files' | 'connections') => void>();

  constructor() {
    if (this.state.files.length > 0) {
      this.state.activePath = this.state.files[0]!.path;
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): WorkspaceState => this.state;

  /** Registers UI listener to open the Workspace drawer (e.g. from an inline Artifact or Connections pill). */
  onOpenDrawer(listener: (path?: string, tab?: 'files' | 'connections') => void): () => void {
    this.openDrawerListeners.add(listener);
    return () => this.openDrawerListeners.delete(listener);
  }

  requestOpenDrawer(path?: string, tab: 'files' | 'connections' = 'files'): void {
    if (path) {
      const norm = normalizeWorkspacePath(path);
      if (this.state.files.some((f) => f.path.toLowerCase() === norm.toLowerCase())) {
        this.state = { ...this.state, activePath: norm };
        this.emit();
      }
    }
    for (const listener of this.openDrawerListeners) {
      listener(path, tab);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private updateFiles(next: WorkspaceFile[], activePath?: string | null): void {
    const trimmed = next.slice(0, MAX_WORKSPACE_FILES);
    persistWorkspaceFiles(trimmed);
    const resolvedActive =
      activePath !== undefined
        ? activePath
        : trimmed.some((f) => f.path === this.state.activePath)
          ? this.state.activePath
          : (trimmed[0]?.path ?? null);

    this.state = {
      ...this.state,
      files: trimmed,
      activePath: resolvedActive,
      lastError: null,
    };
    this.emit();
  }

  selectFile(path: string | null): void {
    this.state = { ...this.state, activePath: path };
    this.emit();
  }

  getFile(path: string): WorkspaceFile | undefined {
    const clean = normalizeWorkspacePath(path).toLowerCase();
    return this.state.files.find((f) => f.path.toLowerCase() === clean);
  }

  saveFile(rawPath: string, content: string, options?: { pinned?: boolean }): WorkspaceFile {
    const path = normalizeWorkspacePath(rawPath);
    const capped = content.slice(0, MAX_FILE_CHARS);
    const existing = this.getFile(path);
    const record: WorkspaceFile = {
      path,
      content: capped,
      kind: detectWorkspaceFileKind(path),
      pinned: options?.pinned ?? existing?.pinned ?? false,
      updatedAt: new Date().toISOString(),
    };
    const next = [
      record,
      ...this.state.files.filter((f) => f.path.toLowerCase() !== path.toLowerCase()),
    ];
    this.updateFiles(next, record.path);
    void this.writeToLinkedFolder(record.path, record.content);
    return record;
  }

  appendToFile(rawPath: string, addition: string): WorkspaceFile {
    const path = normalizeWorkspacePath(rawPath);
    const existing = this.getFile(path);
    const nextContent = existing
      ? `${existing.content.replace(/\s+$/, '')}\n${addition}`
      : addition;
    return this.saveFile(path, nextContent);
  }

  deleteFile(rawPath: string): boolean {
    const path = normalizeWorkspacePath(rawPath);
    const exists = this.state.files.some((f) => f.path.toLowerCase() === path.toLowerCase());
    if (!exists) return false;
    const next = this.state.files.filter((f) => f.path.toLowerCase() !== path.toLowerCase());
    this.updateFiles(next);
    void this.removeFromLinkedFolder(path);
    return true;
  }

  togglePinned(rawPath: string): boolean {
    const path = normalizeWorkspacePath(rawPath);
    const target = this.getFile(path);
    if (!target) return false;
    const pinnedCount = this.state.files.filter((f) => f.pinned).length;
    if (!target.pinned && pinnedCount >= 3) {
      this.state = {
        ...this.state,
        lastError: 'Pin up to 3 files so context fits comfortably on-device.',
      };
      this.emit();
      return false;
    }
    const updated: WorkspaceFile = { ...target, pinned: !target.pinned };
    const next = this.state.files.map((f) =>
      f.path.toLowerCase() === path.toLowerCase() ? updated : f,
    );
    this.updateFiles(next);
    return true;
  }

  clearAll(): void {
    this.updateFiles([], null);
  }

  /** Returns pinned files formatted within a tight char budget suitable for 4K mobile context. */
  getPinnedContextBlock(maxTotalChars = 1600): string {
    const pinned = this.state.files.filter((f) => f.pinned);
    const allPaths = this.state.files.slice(0, 12).map((f) => f.path);
    const parts: string[] = [];

    if (allPaths.length > 0) {
      parts.push(`Workspace files: ${allPaths.join(', ')}`);
    }

    if (pinned.length > 0) {
      let remaining = maxTotalChars;
      for (const file of pinned) {
        if (remaining <= 80) break;
        const snippet =
          file.content.length > remaining
            ? `${file.content.slice(0, remaining).trimEnd()}\n…`
            : file.content;
        parts.push(`[${file.path}]\n${snippet}`);
        remaining -= snippet.length;
      }
    }

    return parts.join('\n');
  }

  /** Imports user-selected text/md/csv/html files from Android or desktop file pickers. */
  async importBrowserFiles(fileList: FileList | File[]): Promise<number> {
    let imported = 0;
    for (const file of Array.from(fileList)) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!ALLOWED_FOLDER_EXTS.has(ext) && !file.type.startsWith('text/')) continue;
      if (file.size > 512_000) continue;
      const text = await file.text();
      this.saveFile(file.name, text);
      imported += 1;
    }
    return imported;
  }

  /** Shares a file natively via Web Share API on Android/iOS or triggers browser download on Mac. */
  async exportOrShareFile(rawPath: string): Promise<'shared' | 'downloaded' | 'missing'> {
    const file = this.getFile(rawPath);
    if (!file) return 'missing';

    const fileName = file.path.split('/').pop() ?? file.path;
    const mimeType =
      file.kind === 'csv'
        ? 'text/csv;charset=utf-8'
        : file.kind === 'html'
          ? 'text/html;charset=utf-8'
          : file.kind === 'markdown'
            ? 'text/markdown;charset=utf-8'
            : 'text/plain;charset=utf-8';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const shareFile = new File([file.content], fileName, { type: mimeType });
        const navWithCanShare = navigator as Navigator & {
          canShare?: (data: { files?: File[] }) => boolean;
        };
        if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [shareFile] })) {
          await navigator.share({ title: fileName, files: [shareFile] });
          return 'shared';
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
        // Fall through to clean download fallback.
      }
    }

    if (typeof document !== 'undefined') {
      const blob = new Blob([file.content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'downloaded';
    }
    return 'missing';
  }

  /** Connects a real local Mac/desktop directory via Chromium File System Access API. */
  async connectLocalFolder(): Promise<boolean> {
    if (!isFolderPickerSupported()) {
      this.state = {
        ...this.state,
        lastError: 'Folder sync requires a desktop Chromium browser; use Import on mobile.',
      };
      this.emit();
      return false;
    }

    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (opts?: { mode?: 'readwrite' | 'read' }) => Promise<FileSystemDirectoryHandleLike>;
        }
      ).showDirectoryPicker;
      const dirHandle = await picker({ mode: 'readwrite' });
      this.linkedDirHandle = dirHandle;
      this.state = {
        ...this.state,
        linkedFolderName: dirHandle.name,
        lastError: null,
      };
      this.emit();
      await this.syncFromLinkedFolder();
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      this.state = {
        ...this.state,
        lastError: err instanceof Error ? err.message : 'Unable to link folder.',
      };
      this.emit();
      return false;
    }
  }

  disconnectLocalFolder(): void {
    this.linkedDirHandle = null;
    this.state = { ...this.state, linkedFolderName: null, lastError: null };
    this.emit();
  }

  async syncFromLinkedFolder(): Promise<number> {
    if (!this.linkedDirHandle) return 0;
    const collected: WorkspaceFile[] = [];
    const existingPinMap = new Map(
      this.state.files.map((f) => [f.path.toLowerCase(), f.pinned]),
    );

    const walk = async (dir: FileSystemDirectoryHandleLike, prefix: string, depth: number) => {
      if (depth > 2 || collected.length >= MAX_WORKSPACE_FILES) return;
      for await (const entry of dir.values()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.kind === 'directory') {
          await walk(entry as FileSystemDirectoryHandleLike, rel, depth + 1);
        } else if (entry.kind === 'file') {
          const ext = entry.name.split('.').pop()?.toLowerCase() ?? '';
          if (!ALLOWED_FOLDER_EXTS.has(ext)) continue;
          const fh = entry as FileSystemFileHandleLike;
          const file = await fh.getFile();
          if (file.size > 512_000) continue;
          const text = (await file.text()).slice(0, MAX_FILE_CHARS);
          const norm = normalizeWorkspacePath(rel);
          collected.push({
            path: norm,
            content: text,
            kind: detectWorkspaceFileKind(norm),
            pinned: existingPinMap.get(norm.toLowerCase()) ?? false,
            updatedAt: new Date(file.lastModified).toISOString(),
          });
        }
      }
    };

    try {
      await walk(this.linkedDirHandle, '', 0);
      if (collected.length > 0) {
        const collectedKeys = new Set(collected.map((c) => c.path.toLowerCase()));
        const preservedOnlyLocal = this.state.files.filter(
          (f) => !collectedKeys.has(f.path.toLowerCase()),
        );
        this.updateFiles([...collected, ...preservedOnlyLocal]);
      }
      return collected.length;
    } catch (err) {
      this.state = {
        ...this.state,
        lastError: err instanceof Error ? err.message : 'Folder sync failed.',
      };
      this.emit();
      return 0;
    }
  }

  private async writeToLinkedFolder(relPath: string, content: string): Promise<void> {
    if (!this.linkedDirHandle) return;
    try {
      const parts = relPath.split('/').filter(Boolean);
      const fileName = parts.pop();
      if (!fileName) return;
      let dir = this.linkedDirHandle;
      for (const folder of parts) {
        dir = await dir.getDirectoryHandle(folder, { create: true });
      }
      const fh = await dir.getFileHandle(fileName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(content);
      await writable.close();
    } catch {
      // Keep local workspace intact even if folder permission expired.
    }
  }

  private async removeFromLinkedFolder(relPath: string): Promise<void> {
    if (!this.linkedDirHandle) return;
    try {
      const parts = relPath.split('/').filter(Boolean);
      const fileName = parts.pop();
      if (!fileName) return;
      let dir = this.linkedDirHandle;
      for (const folder of parts) {
        dir = await dir.getDirectoryHandle(folder, { create: false });
      }
      await dir.removeEntry(fileName);
    } catch {
      // Ignore if file did not exist in linked folder.
    }
  }
}

export const workspaceStore = new WorkspaceStore();

export function useWorkspaceStore(): WorkspaceState {
  return useSyncExternalStore(
    workspaceStore.subscribe,
    workspaceStore.getState,
    workspaceStore.getState,
  );
}

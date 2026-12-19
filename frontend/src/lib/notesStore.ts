export interface SavedNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

const STORAGE_KEY = 'ci_local_notes_v1';
let memoryFallback: SavedNote[] = [];

function readNotes(): SavedNote[] {
  if (typeof localStorage === 'undefined') {
    return memoryFallback;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryFallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedNote =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedNote).title === 'string' &&
        typeof (item as SavedNote).content === 'string',
    );
  } catch {
    return memoryFallback;
  }
}

function writeNotes(notes: SavedNote[]): void {
  memoryFallback = notes;
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors while preserving in-memory session copy
  }
}

export const notesStore = {
  list(): SavedNote[] {
    return readNotes();
  },

  save(title: string, content: string): SavedNote {
    const cleanTitle = title.trim() || 'Untitled Note';
    const cleanContent = content.trim();
    const notes = readNotes();
    const existingIdx = notes.findIndex(
      (n) => n.title.toLowerCase() === cleanTitle.toLowerCase(),
    );

    const record: SavedNote = {
      id:
        existingIdx >= 0
          ? notes[existingIdx]!.id
          : typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID().slice(0, 8)
            : Math.random().toString(36).slice(2, 10),
      title: cleanTitle,
      content: cleanContent,
      updatedAt: new Date().toISOString(),
    };

    const next =
      existingIdx >= 0
        ? [record, ...notes.filter((_, i) => i !== existingIdx)]
        : [record, ...notes];

    writeNotes(next.slice(0, 100));
    return record;
  },

  search(query: string): SavedNote[] {
    const notes = readNotes();
    const q = query.trim().toLowerCase();
    if (!q || q === '*' || q === 'all' || q === 'notes') {
      return notes.slice(0, 10);
    }

    const terms = q.match(/[\p{L}\p{N}]+/gu) ?? [q];
    const scored = notes
      .map((note) => {
        const haystack = `${note.title}\n${note.content}`.toLowerCase();
        if (haystack.includes(q)) return { note, score: 100 };
        const hits = terms.reduce(
          (acc, term) => (haystack.includes(term) ? acc + 1 : acc),
          0,
        );
        return { note, score: hits };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, 10).map((s) => s.note);
  },

  clear(): void {
    writeNotes([]);
  },

  remove(titleOrId: string): boolean {
    const clean = titleOrId.trim().toLowerCase();
    if (!clean) return false;
    const notes = readNotes();
    const next = notes.filter(
      (n) => n.id.toLowerCase() !== clean && n.title.toLowerCase() !== clean,
    );
    if (next.length === notes.length) return false;
    writeNotes(next);
    return true;
  },
};

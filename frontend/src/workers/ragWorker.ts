import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const FULL_CONTEXT_MAX_WORDS = 25000;
const CHUNK_WORDS = 300;
const OVERLAP_WORDS = 50;
const TOP_K_LARGE_PDF = 8;

export interface RagMatch {
  fileName: string;
  pageNumber: number;
  text: string;
  score: number;
}

export type RagWorkerRequest =
  | { id: number; type: 'check_cache' }
  | { id: number; type: 'download_model' }
  | { id: number; type: 'index_pdf'; fileName: string; buffer: ArrayBuffer }
  | { id: number; type: 'search'; query: string }
  | { id: number; type: 'clear_pdf'; fileName?: string };

export type RagWorkerResponse =
  | {
      id: number;
      type: 'cache_status';
      cached: boolean;
      offline: boolean;
      estimatedBytes: number | null;
    }
  | {
      id: number;
      type: 'download_progress';
      progress: number;
      loaded: number;
      total: number;
      file?: string;
    }
  | { id: number; type: 'model_ready' }
  | {
      id: number;
      type: 'indexed';
      fileName: string;
      chunkCount: number;
      pageCount: number;
    }
  | { id: number; type: 'search_results'; matches: RagMatch[] }
  | { id: number; type: 'cleared' }
  | { id: number; type: 'error'; error: string };

interface StoredPage {
  fileName: string;
  pageNumber: number;
  text: string;
  wordCount: number;
}

let storedPages: StoredPage[] = [];

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function tokenizeUnicodeWords(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function chunkWordsWithOverlap(
  text: string,
  pageNumber: number,
  fileName: string,
): Array<{ fileName: string; pageNumber: number; text: string }> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (words.length <= CHUNK_WORDS) {
    return [{ fileName, pageNumber, text: words.join(' ') }];
  }

  const step = Math.max(1, CHUNK_WORDS - OVERLAP_WORDS);
  const chunks: Array<{ fileName: string; pageNumber: number; text: string }> = [];
  for (let start = 0; start < words.length; start += step) {
    const slice = words.slice(start, start + CHUNK_WORDS);
    if (slice.length === 0) break;
    chunks.push({ fileName, pageNumber, text: slice.join(' ') });
    if (start + CHUNK_WORDS >= words.length) break;
  }
  return chunks;
}

async function handleIndexPdf(
  id: number,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<void> {
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;

  const nextPages: StoredPage[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!pageText) continue;

    nextPages.push({
      fileName,
      pageNumber: pageNum,
      text: pageText,
      wordCount: countWords(pageText),
    });
  }

  storedPages = [
    ...storedPages.filter((p) => p.fileName !== fileName),
    ...nextPages,
  ];

  const msg: RagWorkerResponse = {
    id,
    type: 'indexed',
    fileName,
    chunkCount: nextPages.length,
    pageCount: pdf.numPages,
  };
  self.postMessage(msg);
}

function rankLargeCorpusBm25(query: string): RagMatch[] {
  const chunks = storedPages.flatMap((p) =>
    chunkWordsWithOverlap(p.text, p.pageNumber, p.fileName),
  );
  if (chunks.length === 0) return [];

  const queryTerms = Array.from(new Set(tokenizeUnicodeWords(query)));
  if (queryTerms.length === 0) {
    return chunks.slice(0, TOP_K_LARGE_PDF).map((c) => ({
      fileName: c.fileName,
      pageNumber: c.pageNumber,
      text: c.text,
      score: 1,
    }));
  }

  const docTerms = chunks.map((c) => tokenizeUnicodeWords(c.text));
  const avgLen =
    docTerms.reduce((sum, t) => sum + t.length, 0) / Math.max(1, docTerms.length);
  const k1 = 1.5;
  const b = 0.75;

  const df = new Map<string, number>();
  for (const terms of docTerms) {
    for (const term of new Set(terms)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const N = chunks.length;
  const scored: RagMatch[] = chunks.map((chunk, idx) => {
    const terms = docTerms[idx]!;
    const tfMap = new Map<string, number>();
    for (const term of terms) {
      tfMap.set(term, (tfMap.get(term) ?? 0) + 1);
    }

    let rawScore = 0;
    for (const qTerm of queryTerms) {
      const tf = tfMap.get(qTerm) ?? 0;
      if (tf === 0) continue;
      const docFreq = df.get(qTerm) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      rawScore +=
        idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (terms.length / avgLen))));
    }

    return {
      fileName: chunk.fileName,
      pageNumber: chunk.pageNumber,
      text: chunk.text,
      score: rawScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, TOP_K_LARGE_PDF);
  const maxScore = Math.max(...top.map((m) => m.score), 0);
  if (maxScore === 0) {
    return chunks.slice(0, TOP_K_LARGE_PDF).map((c) => ({
      fileName: c.fileName,
      pageNumber: c.pageNumber,
      text: c.text,
      score: 0.5,
    }));
  }

  return top.map((m) => ({
    ...m,
    score: Number(Math.min(0.99, Math.max(0.1, m.score / maxScore)).toFixed(2)),
  }));
}

async function handleSearch(id: number, query: string): Promise<void> {
  if (storedPages.length === 0) {
    self.postMessage({ id, type: 'search_results', matches: [] } satisfies RagWorkerResponse);
    return;
  }

  const totalWords = storedPages.reduce((sum, p) => sum + p.wordCount, 0);
  if (totalWords <= FULL_CONTEXT_MAX_WORDS) {
    const fullMatches: RagMatch[] = storedPages.map((p) => ({
      fileName: p.fileName,
      pageNumber: p.pageNumber,
      text: p.text,
      score: 1,
    }));
    self.postMessage({
      id,
      type: 'search_results',
      matches: fullMatches,
    } satisfies RagWorkerResponse);
    return;
  }

  const matches = rankLargeCorpusBm25(query);
  self.postMessage({
    id,
    type: 'search_results',
    matches,
  } satisfies RagWorkerResponse);
}

self.onmessage = async (event: MessageEvent<RagWorkerRequest>) => {
  const req = event.data;
  try {
    switch (req.type) {
      case 'check_cache':
        self.postMessage({
          id: req.id,
          type: 'cache_status',
          cached: true,
          offline: false,
          estimatedBytes: 0,
        } satisfies RagWorkerResponse);
        break;
      case 'download_model':
        self.postMessage({ id: req.id, type: 'model_ready' } satisfies RagWorkerResponse);
        break;
      case 'index_pdf':
        await handleIndexPdf(req.id, req.fileName, req.buffer);
        break;
      case 'search':
        await handleSearch(req.id, req.query);
        break;
      case 'clear_pdf':
        storedPages = req.fileName
          ? storedPages.filter((p) => p.fileName !== req.fileName)
          : [];
        self.postMessage({ id: req.id, type: 'cleared' } satisfies RagWorkerResponse);
        break;
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const response: RagWorkerResponse = {
      id: req.id,
      type: 'error',
      error: errorMsg,
    };
    self.postMessage(response);
  }
};

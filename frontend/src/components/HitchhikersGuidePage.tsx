import { type FC, type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  CheckIcon,
  FolderPlusIcon,
  GlobeIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from 'lucide-react';
import {
  detectDefaultGuideLanguage,
  exportGuideToMarkdown,
  getCachedGuideLocale,
  loadGuideLocale,
  persistGuideLanguage,
} from '@/lib/guide/guideLoader';
import {
  GUIDE_LANGUAGES,
  type GuideChapter,
  type GuideContent,
  type GuideLanguageCode,
} from '@/lib/guide/guideTypes';
import { GUIDE_EN } from '@/lib/guide/locales/en';
import { registerBackDismissHandler } from '@/lib/platform/bridge';
import { workspaceStore } from '@/lib/workspaceStore';

interface HitchhikersGuidePageProps {
  onClose: () => void;
  onTryPrompt: (promptText: string) => void;
}

/** Renders inline backtick spans cleanly as monospace pills without HTML injection. */
function renderFormattedText(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#f0eff2] px-1.5 py-0.5 font-mono text-[11px] text-[#24232b] dark:bg-[#141416] dark:text-[#ebe9ee]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function chapterMatchesQuery(chapter: GuideChapter, q: string): boolean {
  if (!q) return true;
  const hay = [
    chapter.title,
    chapter.summary,
    chapter.callout ?? '',
    ...chapter.sections.flatMap((s) => [s.heading, s.body ?? '', ...(s.bullets ?? [])]),
    ...(chapter.safetyRows ?? []).flatMap((r) => [r.capability, r.detail]),
    ...(chapter.recipes ?? []).flatMap((r) => [r.title, r.tag, r.prompt, r.explanation]),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

export const HitchhikersGuidePage: FC<HitchhikersGuidePageProps> = ({ onClose, onTryPrompt }) => {
  const [lang, setLang] = useState<GuideLanguageCode>(() => detectDefaultGuideLanguage());
  const [loadedMap, setLoadedMap] = useState<Partial<Record<GuideLanguageCode, GuideContent>>>(() => {
    const initial = detectDefaultGuideLanguage();
    const cached = getCachedGuideLocale(initial);
    return cached ? { [initial]: cached, en: GUIDE_EN } : { en: GUIDE_EN };
  });
  const [activeChapterId, setActiveChapterId] = useState<'all' | GuideChapter['id']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    const unregisterBack = registerBackDismissHandler(() => {
      onClose();
      return true;
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    if (loadedMap[lang]) return;
    let cancelled = false;
    void loadGuideLocale(lang).then((loaded) => {
      if (cancelled) return;
      setLoadedMap((prev) => ({ ...prev, [lang]: loaded }));
    });
    return () => {
      cancelled = true;
    };
  }, [lang, loadedMap]);

  const isLoadingLang = !loadedMap[lang];
  const content = loadedMap[lang] ?? GUIDE_EN;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleChapters = useMemo(() => {
    const filtered = normalizedQuery
      ? content.chapters.filter((ch) => chapterMatchesQuery(ch, normalizedQuery))
      : content.chapters;
    if (activeChapterId === 'all' || normalizedQuery) {
      return filtered;
    }
    return filtered.filter((ch) => ch.id === activeChapterId);
  }, [content.chapters, activeChapterId, normalizedQuery]);

  const handleSelectLanguage = (nextLang: GuideLanguageCode) => {
    setLang(nextLang);
    persistGuideLanguage(nextLang);
    setSavedNotice(false);
    const cached = getCachedGuideLocale(nextLang);
    if (cached && !loadedMap[nextLang]) {
      setLoadedMap((prev) => ({ ...prev, [nextLang]: cached }));
    }
  };

  const handleSaveToWorkspace = () => {
    const filePath = `hitchhikers-guide-${content.code}.md`;
    workspaceStore.saveFile(filePath, exportGuideToMarkdown(content));
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  const cardClass =
    'ci-glass-card rounded-2xl border border-[#e8e7e7] bg-[#ffffff] p-4 sm:p-5 dark:border-[#343438] dark:bg-[#19191b]';

  return (
    <div
      data-slot="hitchhikers-guide-page"
      dir={content.dir}
      lang={content.code}
      className="ci-chat-surface flex h-full flex-col overflow-hidden bg-[#ffffff] text-[#24232b] dark:bg-[#0f0f10] dark:text-[#f6f8fc]"
    >
      {/* Top Bar */}
      <header className="ci-glass flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#e8e7e7] bg-[#ffffff] px-4 pt-[calc(0.75rem+var(--ci-safe-top))] pb-3 sm:px-6 dark:border-[#26374a] dark:bg-[#141416]/90">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            data-slot="guide-back-button"
            onClick={onClose}
            aria-label={content.labels.backToChat}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-3 py-1.5 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#f6f8fc] dark:hover:bg-[#25232c]"
          >
            <ArrowLeftIcon className={`size-3.5 ${content.dir === 'rtl' ? 'rotate-180' : ''}`} />
            <span>{content.labels.backToChat}</span>
          </button>

          <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-base leading-snug font-semibold tracking-[-0.02em]">
                {content.guideName}
              </h1>
              <span className="ci-brand-gold rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase">
                {content.epigraph}
              </span>
            </div>
            <p className="text-[11px] leading-snug text-[#7d7c82] dark:text-[#9e9e9e]">
              {content.tagline}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-slot="guide-save-workspace"
          onClick={handleSaveToWorkspace}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e8e7e7] bg-[#f0eff2] px-3 py-1.5 text-xs font-medium text-[#24232b] transition-colors hover:bg-[#e8e7e7] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#f6f8fc] dark:hover:bg-[#25232c]"
        >
          {savedNotice ? (
            <>
              <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{content.labels.savedToWorkspace}</span>
            </>
          ) : (
            <>
              <FolderPlusIcon className="size-3.5" />
              <span>{content.labels.saveToWorkspace}</span>
            </>
          )}
        </button>
      </header>

      <p className="shrink-0 border-b border-[#e8e7e7] px-4 py-2 text-xs text-[#7d7c82] sm:px-6">
        Web demo: chat uses hosted inference. Files are stored in this browser; relevant excerpts are sent when used.
        This guide also describes Android features, which need the Android app.
      </p>
      {/* Multilingual Language Switcher Bar */}
      <div
        dir="ltr"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e8e7e7] bg-[#f4f6f9] px-4 py-2 sm:px-6 dark:border-[#26374a] dark:bg-[#141416]"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#7d7c82] dark:text-[#9e9e9e]">
          <GlobeIcon className="size-3.5 shrink-0" />
          <span>{content.labels.languageLabel}:</span>
        </div>

        <div
          role="group"
          aria-label="Guide language selector"
          className="ci-button-group flex min-w-0 flex-1 flex-wrap items-center overflow-x-auto pb-0.5 sm:overflow-visible sm:pb-0"
        >
          {GUIDE_LANGUAGES.map((item) => {
            const active = lang === item.code;
            return (
              <button
                key={item.code}
                type="button"
                data-guide-lang={item.code}
                aria-pressed={active}
                onClick={() => handleSelectLanguage(item.code)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#333333] bg-[#333333] text-white dark:border-[#333333] dark:bg-[#333333] dark:text-white'
                    : 'border-[#e8e7e7] bg-[#ffffff] text-[#55545e] hover:bg-[#f0eff2] hover:text-[#24232b] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#c9c6d1] dark:hover:bg-[#25232c] dark:hover:text-[#f6f8fc]'
                }`}
              >
                <span>{item.nativeName}</span>
                <span className="font-mono text-[10px] opacity-65">{item.shortCode}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Navigation + Content */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="Guide chapters"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#e8e7e7] bg-[#f0eff2] px-4 py-2.5 md:w-60 md:flex-col md:border-r md:border-b-0 md:p-4 dark:border-[#26374a] dark:bg-[#141416]"
        >
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveChapterId('all');
            }}
            className={`rounded-xl px-3 py-2 text-start text-xs font-medium whitespace-nowrap transition-colors ${
              activeChapterId === 'all' && !normalizedQuery
                ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                : 'text-[#55545e] hover:bg-[#e8e7e7] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]'
            }`}
          >
            {content.labels.allChapters}
          </button>

          {content.chapters.map((chapter) => {
            const active = activeChapterId === chapter.id && !normalizedQuery;
            return (
              <button
                key={chapter.id}
                type="button"
                data-guide-chapter={chapter.id}
                onClick={() => {
                  setSearchQuery('');
                  setActiveChapterId(chapter.id);
                }}
                className={`rounded-xl px-3 py-2 text-start text-xs font-medium whitespace-nowrap transition-colors md:whitespace-normal ${
                  active
                    ? 'bg-[#333333] text-white dark:bg-[#333333] dark:text-white'
                    : 'text-[#55545e] hover:bg-[#e8e7e7] dark:text-[#c9c6d1] dark:hover:bg-[#25232c]'
                }`}
              >
                {chapter.navLabel}
              </button>
            );
          })}
        </nav>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[calc(1.5rem+var(--ci-safe-bottom))] sm:px-6">
          <div className="mx-auto max-w-4xl space-y-4">
            {/* Search Input */}
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 start-3.5 size-3.5 -translate-y-1/2 text-[#7d7c82] dark:text-[#9e9e9e]" />
              <input
                type="search"
                data-slot="guide-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={content.labels.searchPlaceholder}
                className="w-full rounded-xl border border-[#e8e7e7] bg-[#f0eff2] py-2 ps-9 pe-9 text-xs text-[#24232b] outline-none focus:border-[#9e9e9e] dark:border-[#343438] dark:bg-[#141416] dark:text-[#f6f8fc] dark:focus:border-[#b9a98f]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 end-2.5 -translate-y-1/2 rounded-full p-1 text-[#7d7c82] hover:text-[#24232b] dark:text-[#9e9e9e] dark:hover:text-[#f6f8fc]"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>

            {isLoadingLang && (
              <div className="rounded-xl border border-[#e8e7e7] bg-[#f4f6f9] px-4 py-2.5 text-xs text-[#7d7c82] dark:border-[#343438] dark:bg-[#141416] dark:text-[#9e9e9e]">
                {content.labels.loadingLocale}
              </div>
            )}

            {visibleChapters.length === 0 ? (
              <div className={cardClass}>
                <p className="text-xs text-[#7d7c82] dark:text-[#9e9e9e]">
                  {content.labels.noMatches}
                </p>
              </div>
            ) : (
              visibleChapters.map((chapter) => (
                <section key={chapter.id} data-chapter-section={chapter.id} className={cardClass}>
                  <div className="flex items-start gap-2.5">
                    <BookOpenIcon className="mt-0.5 size-4 shrink-0 text-[#55545e] dark:text-[#c9c6d1]" />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-sm font-semibold tracking-[-0.01em] sm:text-base">
                        {chapter.title}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                        {renderFormattedText(chapter.summary)}
                      </p>
                    </div>
                  </div>

                  {chapter.callout && (
                    <div className="mt-3 rounded-xl border border-[#e8e7e7] bg-[#f0eff2] px-3.5 py-2.5 text-xs leading-relaxed text-[#69aff5] dark:border-[#303034] dark:bg-[#141416] dark:text-[#e8e7e7]">
                      <div className="flex items-start gap-2">
                        <SparklesIcon className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{renderFormattedText(chapter.callout)}</span>
                      </div>
                    </div>
                  )}

                  {chapter.safetyRows && chapter.safetyRows.length > 0 && (
                    <div className="mt-3 overflow-x-auto rounded-xl border border-[#e8e7e7] dark:border-[#303034]">
                      <table className="w-full border-collapse text-start text-xs">
                        <thead className="bg-[#f0eff2] text-[#24232b] dark:bg-[#141416] dark:text-[#f6f8fc]">
                          <tr>
                            <th className="border-b border-[#e8e7e7] px-3 py-2 font-semibold dark:border-[#303034]">
                              {content.labels.capabilityCol}
                            </th>
                            <th className="border-b border-[#e8e7e7] px-3 py-2 font-semibold whitespace-nowrap dark:border-[#303034]">
                              {content.labels.gateCol}
                            </th>
                            <th className="border-b border-[#e8e7e7] px-3 py-2 font-semibold dark:border-[#303034]">
                              {content.labels.behaviorCol}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {chapter.safetyRows.map((row) => (
                            <tr
                              key={row.capability}
                              className="odd:bg-[#ffffff] even:bg-[#f4f6f9] dark:odd:bg-[#19191b] dark:even:bg-[#141416]"
                            >
                              <td className="border-b border-[#e8e7e7]/70 px-3 py-2 font-medium dark:border-[#303034]/70">
                                {renderFormattedText(row.capability)}
                              </td>
                              <td className="border-b border-[#e8e7e7]/70 px-3 py-2 whitespace-nowrap dark:border-[#303034]/70">
                                {row.mode === 'auto' ? (
                                  <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                                    {content.labels.autoBadge}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                                    <ShieldCheckIcon className="size-3" />
                                    {content.labels.confirmBadge}
                                  </span>
                                )}
                              </td>
                              <td className="border-b border-[#e8e7e7]/70 px-3 py-2 text-[#55545e] dark:border-[#303034]/70 dark:text-[#c9c6d1]">
                                {renderFormattedText(row.detail)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {chapter.recipes && chapter.recipes.length > 0 && (
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      {chapter.recipes.map((recipe) => (
                        <div
                          key={recipe.title}
                          className="flex flex-col justify-between rounded-xl border border-[#e8e7e7] bg-[#f4f6f9] p-3 dark:border-[#303034] dark:bg-[#141416]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold">{recipe.title}</span>
                              <span className="shrink-0 rounded-full border border-[#e8e7e7] bg-[#ffffff] px-2 py-0.5 text-[10px] text-[#7d7c82] dark:border-[#343438] dark:bg-[#19191b] dark:text-[#9e9e9e]">
                                {recipe.tag}
                              </span>
                            </div>
                            <p className="mt-1.5 rounded-lg bg-[#ffffff] p-2 font-mono text-[11px] leading-relaxed text-[#24232b] dark:bg-[#19191b] dark:text-[#ebe9ee]">
                              {recipe.prompt}
                            </p>
                            <p className="mt-1.5 text-[11px] leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                              {renderFormattedText(recipe.explanation)}
                            </p>
                          </div>

                          <div className="mt-2.5 flex justify-end">
                            <button
                              type="button"
                              data-slot="guide-try-prompt"
                              onClick={() => onTryPrompt(recipe.prompt)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#333333] px-3 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#505050] dark:bg-[#333333] dark:text-white dark:hover:bg-[#505050]"
                            >
                              <span>{content.labels.tryPrompt}</span>
                              <ArrowUpRightIcon className="size-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 space-y-3">
                    {chapter.sections.map((section) => (
                      <div key={section.heading} className="space-y-1.5">
                        <h3 className="text-xs font-semibold text-[#24232b] dark:text-[#f6f8fc]">
                          {section.heading}
                        </h3>
                        {section.body && (
                          <p className="text-xs leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                            {renderFormattedText(section.body)}
                          </p>
                        )}
                        {section.bullets && section.bullets.length > 0 && (
                          <ul className="list-inside list-disc space-y-1 text-xs leading-relaxed text-[#55545e] dark:text-[#c9c6d1]">
                            {section.bullets.map((bullet, bIdx) => (
                              <li key={bIdx}>{renderFormattedText(bullet)}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))
            )}

            <footer className="pb-2 text-center text-[11px] text-[#7d7c82] dark:text-[#9e9e9e]">
              {content.labels.footerNote}
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
};

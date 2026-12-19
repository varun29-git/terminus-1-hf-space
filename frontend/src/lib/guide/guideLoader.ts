import type { GuideContent, GuideLanguageCode } from '@/lib/guide/guideTypes';
import { GUIDE_EN } from '@/lib/guide/locales/en';

const STORAGE_KEY = 'ci_guide_lang_v1';

const LOCALE_CACHE = new Map<GuideLanguageCode, GuideContent>([['en', GUIDE_EN]]);

const SUPPORTED_CODES = new Set<GuideLanguageCode>([
  'en',
  'hi',
  'es',
  'fr',
  'de',
  'zh',
  'ja',
  'ar',
]);

export function detectDefaultGuideLanguage(): GuideLanguageCode {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY) as GuideLanguageCode | null;
      if (saved && SUPPORTED_CODES.has(saved)) return saved;
    }
  } catch {
    // ignore storage errors
  }

  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    const primary = navigator.language.toLowerCase().split('-')[0] as GuideLanguageCode;
    if (SUPPORTED_CODES.has(primary)) return primary;
  }

  return 'en';
}

export function persistGuideLanguage(code: GuideLanguageCode): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, code);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedGuideLocale(code: GuideLanguageCode): GuideContent | null {
  return LOCALE_CACHE.get(code) ?? null;
}

export async function loadGuideLocale(code: GuideLanguageCode): Promise<GuideContent> {
  const cached = LOCALE_CACHE.get(code);
  if (cached) return cached;

  let loaded: GuideContent;
  switch (code) {
    case 'hi': {
      loaded = (await import('@/lib/guide/locales/hi')).GUIDE_HI;
      break;
    }
    case 'es': {
      loaded = (await import('@/lib/guide/locales/es')).GUIDE_ES;
      break;
    }
    case 'fr': {
      loaded = (await import('@/lib/guide/locales/fr')).GUIDE_FR;
      break;
    }
    case 'de': {
      loaded = (await import('@/lib/guide/locales/de')).GUIDE_DE;
      break;
    }
    case 'zh': {
      loaded = (await import('@/lib/guide/locales/zh')).GUIDE_ZH;
      break;
    }
    case 'ja': {
      loaded = (await import('@/lib/guide/locales/ja')).GUIDE_JA;
      break;
    }
    case 'ar': {
      loaded = (await import('@/lib/guide/locales/ar')).GUIDE_AR;
      break;
    }
    default: {
      loaded = GUIDE_EN;
      break;
    }
  }

  LOCALE_CACHE.set(code, loaded);
  return loaded;
}

export function exportGuideToMarkdown(guide: GuideContent): string {
  const lines: string[] = [
    `# ${guide.guideName}`,
    '',
    `> **${guide.epigraph}** — ${guide.tagline}`,
    '',
  ];

  for (const ch of guide.chapters) {
    lines.push(`## ${ch.title}`);
    lines.push('');
    lines.push(ch.summary);
    lines.push('');
    if (ch.callout) {
      lines.push(`> ${ch.callout}`);
      lines.push('');
    }
    for (const sec of ch.sections) {
      lines.push(`### ${sec.heading}`);
      if (sec.body) lines.push(sec.body);
      if (sec.bullets) {
        for (const bullet of sec.bullets) {
          lines.push(`- ${bullet}`);
        }
      }
      lines.push('');
    }
    if (ch.safetyRows && ch.safetyRows.length > 0) {
      lines.push(`| ${guide.labels.capabilityCol} | ${guide.labels.gateCol} | ${guide.labels.behaviorCol} |`);
      lines.push('| --- | --- | --- |');
      for (const row of ch.safetyRows) {
        const badge = row.mode === 'auto' ? guide.labels.autoBadge : guide.labels.confirmBadge;
        lines.push(`| ${row.capability} | ${badge} | ${row.detail} |`);
      }
      lines.push('');
    }
    if (ch.recipes && ch.recipes.length > 0) {
      for (const r of ch.recipes) {
        lines.push(`- **${r.title}** (${r.tag}): \`${r.prompt}\` — ${r.explanation}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

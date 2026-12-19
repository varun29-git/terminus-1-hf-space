export type GuideLanguageCode = 'en' | 'hi' | 'es' | 'fr' | 'de' | 'zh' | 'ja' | 'ar';

export interface GuideLanguageMeta {
  code: GuideLanguageCode;
  nativeName: string;
  englishName: string;
  shortCode: string;
  dir: 'ltr' | 'rtl';
}

export const GUIDE_LANGUAGES: readonly GuideLanguageMeta[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', shortCode: 'EN', dir: 'ltr' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortCode: 'HI', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', shortCode: 'ES', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', shortCode: 'FR', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', shortCode: 'DE', dir: 'ltr' },
  { code: 'zh', nativeName: '中文', englishName: 'Chinese', shortCode: 'ZH', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', shortCode: 'JA', dir: 'ltr' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', shortCode: 'AR', dir: 'rtl' },
] as const;

export interface GuideBulletSection {
  heading: string;
  body?: string;
  bullets?: readonly string[];
}

export interface GuideSafetyRow {
  capability: string;
  mode: 'auto' | 'confirm';
  detail: string;
}

export interface GuidePromptRecipe {
  title: string;
  tag: string;
  prompt: string;
  explanation: string;
}

export interface GuideChapter {
  id: 'overview' | 'quickstart' | 'connections' | 'safety' | 'workspace' | 'prompts' | 'fieldguide';
  navLabel: string;
  title: string;
  summary: string;
  callout?: string;
  sections: readonly GuideBulletSection[];
  safetyRows?: readonly GuideSafetyRow[];
  recipes?: readonly GuidePromptRecipe[];
}

export interface GuideContent {
  code: GuideLanguageCode;
  dir: 'ltr' | 'rtl';
  guideName: string;
  tagline: string;
  epigraph: string;
  labels: {
    backToChat: string;
    languageLabel: string;
    searchPlaceholder: string;
    allChapters: string;
    saveToWorkspace: string;
    savedToWorkspace: string;
    tryPrompt: string;
    autoBadge: string;
    confirmBadge: string;
    capabilityCol: string;
    gateCol: string;
    behaviorCol: string;
    noMatches: string;
    loadingLocale: string;
    footerNote: string;
  };
  chapters: readonly GuideChapter[];
}

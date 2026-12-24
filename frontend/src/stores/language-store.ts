import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeLocalStorage } from '@/stores/storage';

export const LANGUAGES = ['vi', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = 'vi';

interface LanguageState {
  language: Language;
  switchLanguage: (language: Language) => void;
  reset: () => void;
}

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language === value);
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      language: DEFAULT_LANGUAGE,
      switchLanguage: (language) => set({ language }),
      reset: () => set({ language: DEFAULT_LANGUAGE }),
    }),
    {
      name: 'qlac.language',
      version: 1,
      storage: safeLocalStorage,
      partialize: (state) => ({ language: state.language }),
      merge: (persisted, current) => {
        const stored = (persisted as Partial<LanguageState> | undefined)?.language;
        return isLanguage(stored) ? { ...current, language: stored } : current;
      },
    },
  ),
);

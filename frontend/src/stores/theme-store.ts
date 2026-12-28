import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeLocalStorage } from '@/stores/storage';

export type Theme = 'light' | 'dark';

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
  reset: () => void;
}

function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'light',
      toggleTheme: () => set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' })),
      reset: () => set({ theme: 'light' }),
    }),
    {
      name: 'qlac.theme',
      version: 1,
      storage: safeLocalStorage,
      partialize: (state) => ({ theme: state.theme }),
      merge: (persisted, current) => {
        const stored = (persisted as Partial<ThemeState> | undefined)?.theme;
        return isTheme(stored) ? { ...current, theme: stored } : current;
      },
    },
  ),
);

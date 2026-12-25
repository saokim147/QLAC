import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeLocalStorage } from '@/stores/storage';

interface LayoutState {
  isSidebarHidden: boolean;
  toggleSidebar: () => void;
  reset: () => void;
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set) => ({
      isSidebarHidden: false,
      toggleSidebar: () => set((state) => ({ isSidebarHidden: !state.isSidebarHidden })),
      reset: () => set({ isSidebarHidden: false }),
    }),
    {
      name: 'qlac.layout',
      version: 1,
      storage: safeLocalStorage,
      partialize: (state) => ({ isSidebarHidden: state.isSidebarHidden }),
    },
  ),
);

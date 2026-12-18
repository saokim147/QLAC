import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeLocalStorage } from '@/stores/storage';

export interface AllocateDraftPrefill {
  templateId: number;
  serialFrom?: string;
  serialTo?: string;
  fromCustodianId: number;
}

interface WorkspaceState {
  selectedCustodianId: number | null;
  allocatePrefill: AllocateDraftPrefill | null;
  selectCustodian: (id: number) => void;
  setAllocatePrefill: (prefill: AllocateDraftPrefill | null) => void;
  consumeAllocatePrefill: () => AllocateDraftPrefill | null;
  reset: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      selectedCustodianId: null,
      allocatePrefill: null,
      selectCustodian: (id) => {
        if (!Number.isInteger(id) || id <= 0 || get().selectedCustodianId === id) {
          return;
        }
        set({ selectedCustodianId: id, allocatePrefill: null });
      },
      setAllocatePrefill: (prefill) => set({ allocatePrefill: prefill }),
      consumeAllocatePrefill: () => {
        const draft = get().allocatePrefill;
        if (draft) {
          set({ allocatePrefill: null });
        }
        return draft;
      },
      reset: () => set({ selectedCustodianId: null, allocatePrefill: null }),
    }),
    {
      name: 'qlac.workspace',
      version: 1,
      storage: safeLocalStorage,
      partialize: (state) => ({ selectedCustodianId: state.selectedCustodianId }),
    },
  ),
);

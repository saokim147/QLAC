import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '@/lib/api';
import { CUSTODIANS } from '@/lib/reference-data';

export type RoleMode = 'entry' | 'leadership';

export interface AllocateDraftPrefill {
  templateId: number;
  serialFrom?: string;
  serialTo?: string;
  fromCustodianId: number;
}

interface WorkspaceContextValue {
  activeCustodianId: number;
  setActiveCustodianId: (id: number) => void;
  activeUser: string;
  setActiveUser: (username: string) => void;
  roleMode: RoleMode;
  setRoleMode: (mode: RoleMode) => void;
  isEntryMode: boolean;
  pendingConfirmCount: number;
  refreshPendingCount: () => Promise<void>;
  allocatePrefill: AllocateDraftPrefill | null;
  setAllocatePrefill: (prefill: AllocateDraftPrefill | null) => void;
}

const STORAGE_CUSTODIAN_KEY = 'qlac.activeCustodianId';
const STORAGE_USER_KEY = 'qlac.activeUser';
const STORAGE_ROLE_KEY = 'qlac.roleMode';

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readInitialCustodian(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTODIAN_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return 1;
}

function readInitialUser(custodianId: number): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_USER_KEY);
    if (raw && raw.trim().length > 0) return raw;
  } catch {
    // ignore storage errors
  }
  return CUSTODIANS.find((c) => c.id === custodianId)?.defaultUser ?? 'kt.tsc';
}

function readInitialRole(): RoleMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_ROLE_KEY);
    if (raw === 'entry' || raw === 'leadership') return raw;
  } catch {
    // ignore storage errors
  }
  return 'entry';
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [activeCustodianId, setActiveCustodianIdState] = useState<number>(readInitialCustodian);
  const [activeUser, setActiveUserState] = useState<string>(() =>
    readInitialUser(readInitialCustodian()),
  );
  const [roleMode, setRoleModeState] = useState<RoleMode>(readInitialRole);
  const [pendingConfirmCount, setPendingConfirmCount] = useState<number>(0);
  const [allocatePrefill, setAllocatePrefill] = useState<AllocateDraftPrefill | null>(null);

  const setActiveCustodianId = useCallback((id: number) => {
    setActiveCustodianIdState(id);
    try {
      window.localStorage.setItem(STORAGE_CUSTODIAN_KEY, String(id));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setActiveUser = useCallback((username: string) => {
    setActiveUserState(username);
    try {
      window.localStorage.setItem(STORAGE_USER_KEY, username);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setRoleMode = useCallback((mode: RoleMode) => {
    setRoleModeState(mode);
    try {
      window.localStorage.setItem(STORAGE_ROLE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    try {
      const pending = await api.listAllocations({
        toCustodianId: activeCustodianId,
        status: 'PENDING_CONFIRMATION',
      });
      setPendingConfirmCount(pending.length);
    } catch {
      // Keep previous badge count on transient errors
    }
  }, [activeCustodianId]);

  useEffect(() => {
    void refreshPendingCount();
  }, [refreshPendingCount]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      activeCustodianId,
      setActiveCustodianId,
      activeUser,
      setActiveUser,
      roleMode,
      setRoleMode,
      isEntryMode: roleMode === 'entry',
      pendingConfirmCount,
      refreshPendingCount,
      allocatePrefill,
      setAllocatePrefill,
    }),
    [
      activeCustodianId,
      setActiveCustodianId,
      activeUser,
      setActiveUser,
      roleMode,
      setRoleMode,
      pendingConfirmCount,
      refreshPendingCount,
      allocatePrefill,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}

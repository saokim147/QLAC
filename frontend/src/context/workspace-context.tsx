import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLogout } from '@/hooks/auth';
import type { CurrentUser } from '@/types/auth';

export interface AllocateDraftPrefill {
  templateId: number;
  serialFrom?: string;
  serialTo?: string;
  fromCustodianId: number;
}

interface WorkspaceContextValue {
  activeCustodianId: number;
  setActiveCustodianId: (id: number) => void;
  allowedCustodianIds: readonly number[];
  activeUser: string;
  displayName: string;
  canEditCatalog: boolean;
  canOperateCustody: boolean;
  accessTokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  logout: () => void;
  isLoggingOut: boolean;
  allocatePrefill: AllocateDraftPrefill | null;
  setAllocatePrefill: (prefill: AllocateDraftPrefill | null) => void;
}

const STORAGE_CUSTODIAN_KEY = 'qlac.activeCustodianId';

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function resolveInitialCustodian(user: CurrentUser): number {
  const allowed = user.allowedCustodianIds;
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTODIAN_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isInteger(parsed) && allowed.includes(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return user.primaryCustodianId ?? allowed[0] ?? 1;
}

export function WorkspaceProvider({
  user,
  children,
}: {
  user: CurrentUser;
  children: ReactNode;
}) {
  const [selectedCustodianId, setSelectedCustodianId] = useState<number>(() =>
    resolveInitialCustodian(user),
  );
  const [allocatePrefill, setAllocatePrefill] = useState<AllocateDraftPrefill | null>(null);
  const logoutMutation = useLogout();

  const activeCustodianId = useMemo(() => {
    if (user.allowedCustodianIds.includes(selectedCustodianId)) {
      return selectedCustodianId;
    }
    return user.primaryCustodianId ?? user.allowedCustodianIds[0] ?? 1;
  }, [selectedCustodianId, user.allowedCustodianIds, user.primaryCustodianId]);

  const setActiveCustodianId = useCallback(
    (id: number) => {
      if (!user.allowedCustodianIds.includes(id)) {
        return;
      }
      setSelectedCustodianId(id);
      try {
        window.localStorage.setItem(STORAGE_CUSTODIAN_KEY, String(id));
      } catch {
        // ignore storage errors
      }
    },
    [user.allowedCustodianIds],
  );

  const logout = useCallback(() => {
    logoutMutation.mutate();
  }, [logoutMutation]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      activeCustodianId,
      setActiveCustodianId,
      allowedCustodianIds: user.allowedCustodianIds,
      activeUser: user.username ?? '',
      displayName: user.displayName ?? user.username ?? '',
      canEditCatalog: user.canEditCatalog,
      canOperateCustody: user.canOperateCustody,
      accessTokenExpiresAt: user.accessTokenExpiresAt,
      refreshTokenExpiresAt: user.refreshTokenExpiresAt,
      logout,
      isLoggingOut: logoutMutation.isPending,
      allocatePrefill,
      setAllocatePrefill,
    }),
    [
      activeCustodianId,
      setActiveCustodianId,
      user.allowedCustodianIds,
      user.username,
      user.displayName,
      user.canEditCatalog,
      user.canOperateCustody,
      user.accessTokenExpiresAt,
      user.refreshTokenExpiresAt,
      logout,
      logoutMutation.isPending,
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

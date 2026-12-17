import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, logoutSession } from '@/api/auth';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;

export function useCurrentUser() {
  return useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: getCurrentUser,
    staleTime: 30_000,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logoutSession('/'),
    onSuccess: (res) => {
      queryClient.clear();
      if (res.logoutUrl) {
        window.location.assign(res.logoutUrl);
      } else {
        window.location.reload();
      }
    },
  });
}

import { API_BASE, request, setCsrfToken } from '@/api/client';
import type { CurrentUser, LogoutResponse } from '@/types/auth';

export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await request<CurrentUser>({ url: '/auth/me' });
  setCsrfToken(user.csrfToken ?? null);
  return user;
}

export function buildLoginUrl(returnUrl = '/'): string {
  const params = new URLSearchParams({ returnUrl });
  return `${API_BASE}/auth/login?${params.toString()}`;
}

export function buildRegisterUrl(returnUrl = '/'): string {
  const params = new URLSearchParams({ returnUrl });
  return `${API_BASE}/auth/register?${params.toString()}`;
}

export async function logoutSession(returnUrl = '/'): Promise<LogoutResponse> {
  const res = await request<LogoutResponse>({
    url: '/auth/logout',
    method: 'POST',
    params: { returnUrl },
  });
  setCsrfToken(null);
  return res;
}

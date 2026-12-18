import { request, setCsrfToken } from '@/api/client';
import type {
  CurrentUser,
  LoginRequest,
  LogoutResponse,
  RegisterRequest,
} from '@/types/auth';

export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await request<CurrentUser>({ url: '/auth/me' });
  setCsrfToken(user.csrfToken ?? null);
  return user;
}

export async function loginWithCredentials(payload: LoginRequest): Promise<CurrentUser> {
  const user = await request<CurrentUser>({
    url: '/auth/login',
    method: 'POST',
    data: {
      username: payload.username.trim(),
      password: payload.password,
    },
  });
  setCsrfToken(user.csrfToken ?? null);
  return user;
}

export async function registerAccount(payload: RegisterRequest): Promise<CurrentUser> {
  const user = await request<CurrentUser>({
    url: '/auth/register',
    method: 'POST',
    data: {
      firstName: payload.firstName.trim(),
      lastName: payload.lastName.trim(),
      email: payload.email.trim(),
      username: payload.username.trim(),
      password: payload.password,
      confirmPassword: payload.confirmPassword,
    },
  });
  setCsrfToken(user.csrfToken ?? null);
  return user;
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

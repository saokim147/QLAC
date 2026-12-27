import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import { messageKey, translate, type PlainMessageKey } from '@/i18n/translate';
import type { ApiError, ApiResponse } from '@/types/api';

const API_BASE = '/api/v1';

const SERVER_MESSAGE_KEYS: Partial<Record<string, PlainMessageKey>> = {
  'This print batch cannot be edited or deleted because its stock has already been received.': messageKey(
    'Không thể sửa hoặc xóa lô in này vì ấn chỉ của lô đã được nhập kho.',
  ),
  'This role was changed by someone else. Reload and try again.': messageKey(
    'Vai trò đã được người khác thay đổi. Hãy đóng cửa sổ và thử lại.',
  ),
  'This role code is already in use.': messageKey('Mã vai trò đã được sử dụng.'),
  'This role still has users. Remove it from them first.': messageKey(
    'Vai trò vẫn còn người dùng. Hãy gỡ vai trò khỏi họ trước.',
  ),
};

let currentCsrfToken: string | null = null;
const unauthorizedListeners = new Set<() => void>();

export function setCsrfToken(token: string | null): void {
  currentCsrfToken = token;
}

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export const httpClient = axios.create({
  baseURL: API_BASE,
  headers: { Accept: 'application/json' },
  adapter: 'fetch',
});

httpClient.interceptors.request.use((config) => {
  const method = (config.method ?? 'get').toUpperCase();
  if (
    currentCsrfToken &&
    method !== 'GET' &&
    method !== 'HEAD' &&
    method !== 'OPTIONS'
  ) {
    config.headers.set('X-CSRF-TOKEN', currentCsrfToken);
  }
  return config;
});

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly errors: ApiError[];
  readonly fieldErrors: Record<string, string>;

  constructor(statusCode: number, message: string, errors: ApiError[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.errors = errors;
    this.fieldErrors = buildFieldErrorMap(errors);
  }
}

export function normalizeErrorField(rawField: string): string {
  const stripped = rawField.replace(/^(Template|Batch|Printer)\./, '');
  return stripped
    .split('.')
    .map((segment) => {
      if (!segment) return segment;
      return segment.charAt(0).toLowerCase() + segment.slice(1);
    })
    .join('.');
}

export function buildFieldErrorMap(errors: readonly ApiError[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const err of errors) {
    if (!err.field) continue;
    const key = normalizeErrorField(err.field);
    if (!map[key]) {
      map[key] = err.message;
    }
  }
  return map;
}

export function normalizeOptionalString(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function toApiClientError(error: unknown): unknown {
  if (!(error instanceof AxiosError)) return error;

  const response = error.response;
  if (!response) {
    return new ApiClientError(0, translate('Không thể kết nối tới máy chủ.'));
  }

  const record: Record<string, unknown> | null =
    response.data && typeof response.data === 'object'
      ? (response.data as Record<string, unknown>)
      : null;
  const serverMessage =
    (typeof record?.message === 'string' && record.message) ||
    (typeof record?.detail === 'string' && record.detail) ||
    (typeof record?.title === 'string' && record.title) ||
    translate('Yêu cầu thất bại (HTTP {status}).', { status: response.status });
  const knownKey = SERVER_MESSAGE_KEYS[serverMessage];
  const message = knownKey ? translate(knownKey) : serverMessage;
  const errors = Array.isArray(record?.errors) ? (record.errors as ApiError[]) : [];
  return new ApiClientError(response.status, message, errors);
}

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const response = await httpClient.request<ApiResponse<T>>(config);

    if (response.status === 204) {
      return undefined as T;
    }

    const payload = response.data;
    if (payload && typeof payload === 'object' && 'data' in payload) {
      return payload.data as T;
    }

    return undefined as T;
  } catch (error) {
    const mapped = toApiClientError(error);
    if (mapped instanceof ApiClientError && mapped.statusCode === 401) {
      currentCsrfToken = null;
      for (const listener of unauthorizedListeners) {
        listener();
      }
    }
    throw mapped;
  }
}

export { API_BASE, request };

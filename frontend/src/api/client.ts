import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import type { ApiError, ApiResponse } from '@/types/api';

const API_BASE = '/api/v1';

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

/**
 * Single configured Axios instance every API call goes through (service-layer entry point).
 *
 * Uses the fetch adapter: since axios >= 1.21 dispatchRequest force-sets
 * `Content-Type: application/x-www-form-urlencoded` on body-carrying requests without an
 * explicit content type, FormData uploads need the fetch adapter's boundary-less
 * multipart header stripping (see axios PR #11351) combined with an explicit
 * `multipart/form-data` header on the upload call below.
 */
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

/**
 * Strips PUT command wrapper prefixes ("Template.", "Batch.") and converts PascalCase
 * FluentValidation property names ("Lines[0].SerialFrom", "Code") to camelCase keys
 * ("lines[0].serialFrom", "code") so forms can highlight exact fields.
 */
export function normalizeErrorField(rawField: string): string {
  const stripped = rawField.replace(/^(Template|Batch)\./, '');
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

/**
 * Normalizes blank strings to null so backend validators never see "" where null is required
 * (e.g., QUANTITY templates must send serialFrom/serialTo as null).
 */
export function normalizeOptionalString(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function toApiClientError(error: unknown): unknown {
  if (!(error instanceof AxiosError)) return error;

  const response = error.response;
  if (!response) {
    return new ApiClientError(0, 'Không thể kết nối tới máy chủ.');
  }

  const record: Record<string, unknown> | null =
    response.data && typeof response.data === 'object'
      ? (response.data as Record<string, unknown>)
      : null;
  const message =
    (typeof record?.message === 'string' && record.message) ||
    (typeof record?.detail === 'string' && record.detail) ||
    (typeof record?.title === 'string' && record.title) ||
    `Yêu cầu thất bại (HTTP ${response.status}).`;
  const errors = Array.isArray(record?.errors) ? (record.errors as ApiError[]) : [];
  return new ApiClientError(response.status, message, errors);
}

/** Sends the request, unwraps the ApiResponse envelope, and maps failures to ApiClientError. */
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
    if (
      mapped instanceof ApiClientError &&
      mapped.statusCode === 401 &&
      config.url !== '/auth/login'
    ) {
      currentCsrfToken = null;
      for (const listener of unauthorizedListeners) {
        listener();
      }
    }
    throw mapped;
  }
}

export { API_BASE, request };

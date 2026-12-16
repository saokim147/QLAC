import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

/** `lines[0].serialFrom` → `lines.0.serialFrom` (react-hook-form array paths). */
export function toRhfPath(key: string): string {
  return key.replace(/\[(\d+)\]/g, '.$1');
}

/**
 * Maps server-side field errors (`ApiClientError.fieldErrors`, PascalCase-stripped
 * camelCase keys) onto react-hook-form fields so both client and server failures render
 * through the same `formState.errors` channel.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fieldErrors: Record<string, string>,
): void {
  for (const [key, message] of Object.entries(fieldErrors)) {
    setError(toRhfPath(key) as Path<T>, { message });
  }
}

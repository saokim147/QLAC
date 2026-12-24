import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

export function toRhfPath(key: string): string {
  return key.replace(/\[(\d+)\]/g, '.$1');
}

export function applyServerFieldErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fieldErrors: Record<string, string>,
): void {
  for (const [key, message] of Object.entries(fieldErrors)) {
    setError(toRhfPath(key) as Path<T>, { message });
  }
}

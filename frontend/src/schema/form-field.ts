import { z } from 'zod';

/**
 * String-based field primitives shared by the form schemas. Form inputs keep every
 * value as a string (matches the DOM); payload coercion to numbers happens in each
 * form's submit handler, so these rules only validate.
 */

/** Required free-text value; trims on parse. */
export const requiredText = (message: string) => z.string().trim().min(1, { message });

/** Required `<Select>` id value: non-empty and a positive number. */
export const idValue = (message: string) =>
  z.string().refine((v) => v.trim() !== '' && Number(v) > 0, { message });

/** Required positive integer (e.g. version, quantity, ply count). */
export const positiveIntText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isInteger(n) && n > 0;
  }, { message });

/** Required non-negative number (costs, prices). */
export const nonNegativeNumberText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isFinite(n) && n >= 0;
  }, { message });

/** Optional field that must be a positive integer when filled. */
export const optionalPositiveIntText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() === '' || (Number.isInteger(n) && n > 0);
  }, { message });

/** ISO calendar date (`YYYY-MM-DD`) as produced by the DatePicker. */
export const isoDateText = (message: string) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message });

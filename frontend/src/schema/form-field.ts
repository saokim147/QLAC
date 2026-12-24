import { z } from 'zod';

export const requiredText = (message: string) => z.string().trim().min(1, { message });

export const idValue = (message: string) =>
  z.string().refine((v) => v.trim() !== '' && Number(v) > 0, { message });

export const positiveIntText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isInteger(n) && n > 0;
  }, { message });

export const nonNegativeNumberText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isFinite(n) && n >= 0;
  }, { message });

export const optionalPositiveIntText = (message: string) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() === '' || (Number.isInteger(n) && n > 0);
  }, { message });

export const isoDateText = (message: string) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message });

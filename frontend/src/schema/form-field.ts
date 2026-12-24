import { z } from 'zod';
import type { PlainMessageKey } from '@/i18n/translate';

export const requiredText = (message: PlainMessageKey) => z.string().trim().min(1, { message });

export const idValue = (message: PlainMessageKey) =>
  z.string().refine((v) => v.trim() !== '' && Number(v) > 0, { message });

export const positiveIntText = (message: PlainMessageKey) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isInteger(n) && n > 0;
  }, { message });

export const nonNegativeNumberText = (message: PlainMessageKey) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() !== '' && Number.isFinite(n) && n >= 0;
  }, { message });

export const optionalPositiveIntText = (message: PlainMessageKey) =>
  z.string().refine((v) => {
    const n = Number(v.trim());
    return v.trim() === '' || (Number.isInteger(n) && n > 0);
  }, { message });

export const isoDateText = (message: PlainMessageKey) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message });

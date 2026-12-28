import { beforeEach, describe, expect, it } from 'vitest';
import { en } from '@/i18n/en';
import { getLocale, translate, translateIfKnown } from '@/i18n/translate';
import { recallRequestFormSchema } from '@/schema/recallFormSchema';
import { useLanguageStore } from '@/stores/language-store';
import { formatNumber } from '@/utils/format';
import { parseSerialRange } from '@/utils/serial-range';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe('translate', () => {
  beforeEach(() => {
    useLanguageStore.getState().reset();
  });

  it('shows the Vietnamese text without its context suffix by default', () => {
    expect(translate('Từ chối|status')).toBe('Từ chối');
    expect(translate('Đã xóa lô in #{id}.', { id: 5 })).toBe('Đã xóa lô in #5.');
  });

  it('shows the English text and tells apart meanings that share a Vietnamese word', () => {
    useLanguageStore.getState().switchLanguage('en');

    expect(translate('Từ chối')).toBe('Reject');
    expect(translate('Từ chối|status')).toBe('Rejected');
  });

  it('picks the English singular or plural from the count', () => {
    useLanguageStore.getState().switchLanguage('en');

    expect(translate('{count} dòng', { count: 1 })).toBe('1 line');
    expect(translate('{count} dòng', { count: 0 })).toBe('0 lines');
    expect(translate('{count} dòng', { count: 12 })).toBe('12 lines');
  });

  it('keeps the same placeholders in every English message', () => {
    for (const [key, message] of Object.entries(en)) {
      const variants = typeof message === 'string' ? [message] : [message.one, message.other];
      for (const variant of variants) {
        expect(placeholders(variant), key).toEqual(placeholders(key));
      }
    }
  });

  it('translates form schema messages and leaves server messages unchanged', () => {
    useLanguageStore.getState().switchLanguage('en');
    const result = recallRequestFormSchema.safeParse({
      code: '',
      subordinateCustodianId: '2',
      requestedOn: '2026-01-01',
      dueOn: '',
      reason: '',
      lines: [{ templateId: '1', quantity: '1' }],
    });

    expect(result.error?.issues.map((issue) => translateIfKnown(issue.message))).toEqual(['Enter a recall reason.']);
    expect(translateIfKnown('Serial range overlaps.')).toBe('Serial range overlaps.');
  });

  it('switches number formats and helper messages with the language', () => {
    const schema = { prefix: null, suffix: null, sequenceLength: 3 };
    expect(formatNumber(1234567)).toBe('1.234.567');

    useLanguageStore.getState().switchLanguage('en');

    expect(getLocale()).toBe('en-GB');
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(parseSerialRange('005', '001', schema)).toEqual({
      ok: false,
      error: 'Serial from cannot be greater than Serial to.',
    });
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { useLanguageStore } from '@/stores/language-store';

describe('useLanguageStore', () => {
  beforeEach(() => {
    useLanguageStore.getState().reset();
  });

  it('starts in Vietnamese, switches to English and resets', () => {
    expect(useLanguageStore.getState().language).toBe('vi');

    useLanguageStore.getState().switchLanguage('en');
    expect(useLanguageStore.getState().language).toBe('en');

    useLanguageStore.getState().reset();
    expect(useLanguageStore.getState().language).toBe('vi');
  });

  it('persists only the language', () => {
    useLanguageStore.getState().switchLanguage('en');

    const partialize = useLanguageStore.persist.getOptions().partialize;
    expect(partialize!(useLanguageStore.getState())).toEqual({ language: 'en' });
  });

  it('ignores a stored language the app does not support', () => {
    const merge = useLanguageStore.persist.getOptions().merge!;
    const current = useLanguageStore.getState();

    expect(merge({ language: 'en' }, current).language).toBe('en');
    expect(merge({ language: 'fr' }, current).language).toBe('vi');
    expect(merge(undefined, current).language).toBe('vi');
  });
});

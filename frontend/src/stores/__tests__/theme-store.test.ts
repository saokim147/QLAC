import { beforeEach, describe, expect, it } from 'vitest';
import { useThemeStore } from '@/stores/theme-store';

describe('useThemeStore', () => {
  beforeEach(() => {
    useThemeStore.getState().reset();
  });

  it('starts light, switches to dark and back, and resets', () => {
    expect(useThemeStore.getState().theme).toBe('light');

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('dark');

    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe('light');

    useThemeStore.getState().toggleTheme();
    useThemeStore.getState().reset();
    expect(useThemeStore.getState().theme).toBe('light');
  });

  it('persists only the theme', () => {
    useThemeStore.getState().toggleTheme();

    const partialize = useThemeStore.persist.getOptions().partialize;
    expect(partialize!(useThemeStore.getState())).toEqual({ theme: 'dark' });
  });

  it('ignores a stored theme the app does not support', () => {
    const merge = useThemeStore.persist.getOptions().merge!;
    const current = useThemeStore.getState();

    expect(merge({ theme: 'dark' }, current).theme).toBe('dark');
    expect(merge({ theme: 'sepia' }, current).theme).toBe('light');
    expect(merge(undefined, current).theme).toBe('light');
  });
});

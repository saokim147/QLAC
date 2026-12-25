import { beforeEach, describe, expect, it } from 'vitest';
import { useLayoutStore } from '@/stores/layout-store';

describe('useLayoutStore', () => {
  beforeEach(() => {
    useLayoutStore.getState().reset();
  });

  it('shows the sidebar at first, hides it, shows it again and resets', () => {
    expect(useLayoutStore.getState().isSidebarHidden).toBe(false);

    useLayoutStore.getState().toggleSidebar();
    expect(useLayoutStore.getState().isSidebarHidden).toBe(true);

    useLayoutStore.getState().toggleSidebar();
    expect(useLayoutStore.getState().isSidebarHidden).toBe(false);

    useLayoutStore.getState().toggleSidebar();
    useLayoutStore.getState().reset();
    expect(useLayoutStore.getState().isSidebarHidden).toBe(false);
  });

  it('persists only whether the sidebar is hidden', () => {
    useLayoutStore.getState().toggleSidebar();

    const partialize = useLayoutStore.persist.getOptions().partialize;
    expect(partialize!(useLayoutStore.getState())).toEqual({ isSidebarHidden: true });
  });
});

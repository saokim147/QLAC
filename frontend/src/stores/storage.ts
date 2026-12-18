import { createJSONStorage, type StateStorage } from 'zustand/middleware';

function createMemoryStorage(): StateStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

export const safeLocalStorage = createJSONStorage(() => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : createMemoryStorage();
  } catch {
    return createMemoryStorage();
  }
});

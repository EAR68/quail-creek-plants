/**
 * Saved plants live on the device. No account.
 * A later version can swap the storage for a remote list.
 */

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export type FavoritesStore = {
  load(): Promise<string[]>;
  save(ids: readonly string[]): Promise<void>;
};

export const FAVORITES_KEY = "quail-creek-plants.saved";

export function createFavoritesStore(
  storage: KeyValueStore,
  key = FAVORITES_KEY,
): FavoritesStore {
  return {
    async load() {
      const raw = await storage.getItem(key);
      if (!raw) return [];
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
      } catch {
        return [];
      }
    },
    async save(ids) {
      const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
      await storage.setItem(key, JSON.stringify(unique));
    },
  };
}

export function createMemoryStore(seed: Record<string, string> = {}): KeyValueStore & {
  snapshot(): Record<string, string>;
} {
  const data = { ...seed };
  return {
    async getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    async setItem(key, value) {
      data[key] = value;
    },
    snapshot() {
      return { ...data };
    },
  };
}

import type { WalletProviderId } from "./types.ts";

export const WALLET_STORAGE_KEY = "azure-desk";

const PROVIDERS = new Set<WalletProviderId>(["xaman", "joey", "gemwallet", "crossmark"]);
const ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export type StorageLike = {
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function isForbiddenStorageKey(key: string): boolean {
  return key.startsWith("wc@2:");
}

function cleanState(value: unknown): { provider: WalletProviderId | null; address: string | null } {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const provider = PROVIDERS.has(record.provider as WalletProviderId)
    ? (record.provider as WalletProviderId)
    : null;
  const address = typeof record.address === "string" && ADDRESS.test(record.address) ? record.address : null;
  return { provider, address };
}

/** Keep provider and address. Drop every other field, including leftover secrets. */
export function scrubWalletStorage(storage: StorageLike): void {
  const raw = storage.getItem(WALLET_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const state = cleanState(parsed.state ?? parsed);
      const version = typeof parsed.version === "number" ? parsed.version : 0;
      storage.setItem(WALLET_STORAGE_KEY, JSON.stringify({ state, version }));
    } catch {
      storage.removeItem(WALLET_STORAGE_KEY);
    }
  }
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && isForbiddenStorageKey(key)) doomed.push(key);
  }
  for (const key of doomed) storage.removeItem(key);
}

export class MemoryKeyValueStorage {
  private map = new Map<string, unknown>();

  async getKeys(): Promise<string[]> {
    return [...this.map.keys()];
  }

  async getEntries<T = unknown>(): Promise<[string, T][]> {
    return [...this.map.entries()] as [string, T][];
  }

  async getItem<T = unknown>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }

  async setItem<T = unknown>(key: string, value: T): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
}

let guardInstalled = false;

/** WalletConnect must not land `wc@2:` keys in localStorage, even if a build bypasses the adapter. */
export function installSecretStorageGuards(): void {
  if (guardInstalled || typeof window === "undefined") return;
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function guardedSetItem(key: string, value: string) {
    if (isForbiddenStorageKey(key)) return;
    return original.call(this, key, value);
  };
  guardInstalled = true;
}

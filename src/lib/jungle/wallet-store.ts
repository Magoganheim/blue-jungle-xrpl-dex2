import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { installSecretStorageGuards, scrubWalletStorage } from "./storage-migration.ts";
import type { WalletProviderId } from "./types.ts";

const memoryStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

if (typeof window !== "undefined") {
  scrubWalletStorage(window.localStorage);
  installSecretStorageGuards();
}

type WalletState = {
  provider: WalletProviderId | null;
  address: string | null;
  setSession: (provider: WalletProviderId, address: string) => void;
  clear: () => void;
};

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      provider: null,
      address: null,
      setSession: (provider, address) => set({ provider, address }),
      clear: () => set({ provider: null, address: null }),
    }),
    {
      name: "azure-desk",
      storage: createJSONStorage(() => (typeof window === "undefined" ? memoryStorage : localStorage)),
      partialize: (state) => ({ provider: state.provider, address: state.address }),
    },
  ),
);

type DialogState = { open: boolean; setOpen: (open: boolean) => void };
export const useWalletDialog = create<DialogState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

type SearchState = { q: string; setQ: (q: string) => void };
export const useDeskSearch = create<SearchState>((set) => ({
  q: "",
  setQ: (q) => set({ q }),
}));

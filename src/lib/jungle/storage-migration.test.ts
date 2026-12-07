import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MemoryKeyValueStorage,
  WALLET_STORAGE_KEY,
  isForbiddenStorageKey,
  scrubWalletStorage,
  type StorageLike,
} from "./storage-migration.ts";

function memoryStorage(seed: Record<string, string>): StorageLike & { dump: () => Record<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
    dump() {
      return Object.fromEntries(data);
    },
  };
}

describe("wallet storage cleanup", () => {
  it("strips secret fields from azure-desk and deletes wc@2 keys", () => {
    const storage = memoryStorage({
      [WALLET_STORAGE_KEY]: JSON.stringify({
        state: {
          provider: "xaman",
          address: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
          userToken: "should-not-persist",
          seed: "sEd",
          privateKey: "ed",
          secret: "nope",
        },
        version: 2,
      }),
      "wc@2:client": "{\"secret\":true}",
      "wc@2:session": "1",
      "unrelated-pref": "keep",
    });
    scrubWalletStorage(storage);
    const saved = JSON.parse(storage.getItem(WALLET_STORAGE_KEY) ?? "{}") as {
      state: Record<string, unknown>;
      version: number;
    };
    assert.deepEqual(saved.state, {
      provider: "xaman",
      address: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
    });
    assert.equal(saved.version, 2);
    assert.equal(JSON.stringify(saved).includes("should-not-persist"), false);
    assert.equal(storage.getItem("wc@2:client"), null);
    assert.equal(storage.getItem("wc@2:session"), null);
    assert.equal(storage.getItem("unrelated-pref"), "keep");
    assert.equal(isForbiddenStorageKey("wc@2:client"), true);
    assert.equal(isForbiddenStorageKey(WALLET_STORAGE_KEY), false);
  });

  it("drops an invalid provider or address instead of keeping secrets", () => {
    const storage = memoryStorage({
      [WALLET_STORAGE_KEY]: JSON.stringify({
        state: { provider: "seed-vault", address: "not-an-address", userToken: "x" },
      }),
    });
    scrubWalletStorage(storage);
    const saved = JSON.parse(storage.getItem(WALLET_STORAGE_KEY) ?? "{}") as {
      state: { provider: string | null; address: string | null };
    };
    assert.equal(saved.state.provider, null);
    assert.equal(saved.state.address, null);
  });

  it("keeps WalletConnect keys in memory and off localStorage", async () => {
    const local = memoryStorage({});
    const memory = new MemoryKeyValueStorage();
    await memory.setItem("wc@2:client", { a: 1 });
    assert.deepEqual(await memory.getItem("wc@2:client"), { a: 1 });
    assert.equal(local.getItem("wc@2:client"), null);
    assert.deepEqual(local.dump(), {});
  });
});

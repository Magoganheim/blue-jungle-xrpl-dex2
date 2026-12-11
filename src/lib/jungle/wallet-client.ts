import { DESK_MESSAGES, DeskError } from "./messages.ts";
import { MemoryKeyValueStorage } from "./storage-migration.ts";
import type { JsonValue, WalletProviderId } from "./types.ts";

type TxJson = { [key: string]: JsonValue };

let joeyTopic: string | null = null;
let joeyClient: Promise<import("@walletconnect/sign-client").default> | null = null;

export function hasJoeySession(): boolean {
  return joeyTopic != null;
}

function walk(value: unknown, take: (text: string) => boolean, depth = 0): string | null {
  if (depth > 6 || value == null) return null;
  if (typeof value === "string") return take(value) ? value : null;
  if (typeof value !== "object") return null;
  for (const nested of Object.values(value as Record<string, unknown>)) {
    const found = walk(nested, take, depth + 1);
    if (found) return found;
  }
  return null;
}

function digAddress(value: unknown): string | null {
  return walk(value, (text) => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(text));
}

function digHash(value: unknown): string | null {
  return walk(value, (text) => /^[A-Fa-f0-9]{64}$/.test(text));
}

function assertMainnetBlob(value: unknown) {
  const blob = JSON.stringify(value ?? "").toLowerCase();
  if (blob.includes("testnet") || blob.includes("devnet")) throw new DeskError(DESK_MESSAGES.wallet);
}

export async function connectGemWallet(): Promise<string> {
  const api = await import("@gemwallet/api");
  const installed = await api.isInstalled();
  if (!installed.result?.isInstalled) throw new DeskError(DESK_MESSAGES.wallet);
  const network = await api.getNetwork();
  if (network.type !== "response" || network.result?.network !== "Mainnet") {
    throw new DeskError(DESK_MESSAGES.wallet);
  }
  const address = await api.getAddress();
  if (address.type !== "response" || !address.result?.address) throw new DeskError();
  return address.result.address;
}

export async function submitGemWallet(tx: TxJson): Promise<string> {
  const api = await import("@gemwallet/api");
  const result = await api.submitTransaction({ transaction: tx as never });
  if (result.type !== "response") throw new DeskError(DESK_MESSAGES.rejected);
  const hash = result.result?.hash;
  if (!hash) throw new DeskError();
  return hash;
}

type CrossmarkMethods = Record<string, (arg?: unknown) => Promise<unknown>>;

function crossmarkMethods(): CrossmarkMethods {
  const sdk = (window as unknown as { crossmark?: { methods?: CrossmarkMethods } }).crossmark;
  if (!sdk?.methods) throw new DeskError(DESK_MESSAGES.wallet);
  return sdk.methods;
}

export async function connectCrossmark(): Promise<string> {
  const methods = crossmarkMethods();
  const signIn = methods.signInAndWait ?? methods.signIn;
  if (!signIn) throw new DeskError(DESK_MESSAGES.wallet);
  const result = await signIn();
  assertMainnetBlob(result);
  const address = digAddress(result);
  if (!address) throw new DeskError();
  return address;
}

export async function submitCrossmark(tx: TxJson): Promise<string> {
  const methods = crossmarkMethods();
  const submit = methods.signAndSubmitAndWait ?? methods.signAndSubmit;
  if (!submit) throw new DeskError(DESK_MESSAGES.wallet);
  const result = await submit(tx);
  assertMainnetBlob(result);
  const hash = digHash(result);
  if (!hash) throw new DeskError();
  return hash;
}

async function joey(projectId: string) {
  if (!projectId) throw new DeskError(DESK_MESSAGES.unconfigured);
  if (!joeyClient) {
    const { default: SignClient } = await import("@walletconnect/sign-client");
    joeyClient = SignClient.init({
      projectId,
      storage: new MemoryKeyValueStorage(),
      logger: "error",
      metadata: {
        name: "XRPL Jungle Dex",
        description: "Trade without monkey business",
        url: window.location.origin,
        icons: [`${window.location.origin}/favicon.svg`],
      },
    }).catch((error: unknown) => {
      joeyClient = null;
      console.error("walletconnect", error instanceof Error ? error.name : "error");
      throw new DeskError();
    });
  }
  return joeyClient;
}

export async function connectJoey(projectId: string): Promise<{ uri: string; done: Promise<string> }> {
  const client = await joey(projectId);
  const { uri, approval } = await client.connect({
    requiredNamespaces: {
      xrpl: {
        chains: ["xrpl:0"],
        methods: ["xrpl_signTransaction"],
        events: ["accountsChanged"],
      },
    },
  });
  if (!uri) throw new DeskError();
  const done = approval().then((session) => {
    const account = session.namespaces.xrpl?.accounts?.[0] ?? "";
    const address = account.split(":")[2] ?? "";
    if (!address.startsWith("r") || !account.startsWith("xrpl:0:")) {
      throw new DeskError(DESK_MESSAGES.wallet);
    }
    joeyTopic = session.topic;
    return address;
  });
  return { uri, done };
}

export async function submitJoey(projectId: string, tx: TxJson): Promise<string> {
  if (!joeyTopic) throw new DeskError(DESK_MESSAGES.wallet);
  const client = await joey(projectId);
  const result = await client.request({
    topic: joeyTopic,
    chainId: "xrpl:0",
    request: {
      method: "xrpl_signTransaction",
      params: { tx_json: tx, submit: true },
    },
  });
  const hash = digHash(result);
  if (!hash) throw new DeskError();
  return hash;
}

export async function submitWithWallet(
  provider: WalletProviderId,
  projectId: string | null,
  tx: TxJson,
): Promise<string> {
  if (provider === "gemwallet") return submitGemWallet(tx);
  if (provider === "crossmark") return submitCrossmark(tx);
  if (provider === "joey") return submitJoey(projectId ?? "", tx);
  throw new DeskError(DESK_MESSAGES.wallet);
}

export async function qrDataUrl(value: string): Promise<string> {
  const { toDataURL } = await import("qrcode");
  return toDataURL(value, {
    margin: 1,
    width: 280,
    color: { dark: "#101612", light: "#e7f0e4" },
  });
}

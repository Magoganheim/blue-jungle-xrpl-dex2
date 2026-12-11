import { Client, type SubmittableTransaction } from "xrpl";
import type { BuiltTx } from "./sign-allowlist.ts";

const ENDPOINTS = ["wss://xrplcluster.com", "wss://s1.ripple.com"];

async function withLedger<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const url of ENDPOINTS) {
    const client = new Client(url);
    try {
      await client.connect();
      const result = await fn(client);
      await client.disconnect().catch(() => undefined);
      return result;
    } catch (error) {
      last = error;
      await client.disconnect().catch(() => undefined);
    }
  }
  console.error("xrpl ledger");
  throw last instanceof Error ? last : new Error("ledger");
}

function missingAccount(error: unknown): boolean {
  const record = error as { data?: { error?: string }; message?: string };
  return record?.data?.error === "actNotFound" || record?.message?.includes("actNotFound") === true;
}

export async function hasTrustline(
  account: string,
  currency: string,
  issuer: string,
): Promise<boolean> {
  return withLedger(async (client) => {
    try {
      const response = await client.request({
        command: "account_lines",
        account,
        peer: issuer,
        ledger_index: "validated",
      });
      return (response.result.lines ?? []).some(
        (line) => line.currency.toUpperCase() === currency.toUpperCase() && line.account === issuer,
      );
    } catch (error) {
      if (missingAccount(error)) return false;
      throw error;
    }
  });
}

export async function autofillTx(tx: BuiltTx): Promise<BuiltTx> {
  return withLedger(async (client) => {
    const filled = await client.autofill(tx as unknown as SubmittableTransaction);
    return JSON.parse(JSON.stringify(filled)) as BuiltTx;
  });
}

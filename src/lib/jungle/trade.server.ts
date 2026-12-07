import { isValidClassicAddress } from "xrpl";
import { dropsToXrpString, numberToDecimal } from "./decimal.ts";
import { autofillTx, hasTrustline } from "./ledger.server.ts";
import { loadToken } from "./markets.server.ts";
import { DESK_MESSAGES, DeskError } from "./messages.ts";
import { quoteTrade } from "./quote.ts";
import type { TradeInput } from "./schemas.ts";
import { assertAutofillPreserved, transactionsFromQuote, type BuiltTx } from "./sign-allowlist.ts";
import type { DeskConfig, JsonValue, PreparedTrade, SignStep, TradeSummary } from "./types.ts";

export function readDeskConfig(): DeskConfig {
  const deskFeeAddress = process.env.DESK_FEE_ADDRESS ?? "";
  const projectId = process.env.WALLETCONNECT_PROJECT_ID?.trim() || null;
  return {
    walletConnectProjectId: projectId,
    xamanConfigured: Boolean(process.env.XAMAN_API_KEY && process.env.XAMAN_API_SECRET),
    tradingConfigured: isValidClassicAddress(deskFeeAddress),
    deskFeeAddress: isValidClassicAddress(deskFeeAddress) ? deskFeeAddress : null,
  };
}

function requireFeeAddress(): string {
  const address = readDeskConfig().deskFeeAddress;
  if (!address) throw new DeskError(DESK_MESSAGES.unconfigured);
  return address;
}

async function quoted(input: TradeInput) {
  const payload = await loadToken(input.md5);
  const token = payload.token;
  if (!token) throw new DeskError(payload.error ? DESK_MESSAGES.unavailable : DESK_MESSAGES.amount);
  const quote = quoteTrade({
    side: input.side,
    amountMode: input.amountMode,
    amount: input.amount,
    orderType: input.orderType,
    limitPriceXrp: input.limitPriceXrp,
    slippageBps: input.slippageBps,
    priceXrp: numberToDecimal(token.priceXrp),
  });
  return { token, quote };
}

function summaryOf(
  input: TradeInput,
  token: { ticker: string; md5: string },
  quote: { tokenValue: string; xrpDrops: string; feeDrops: bigint; priceUsed: string },
  steps: SignStep[],
): TradeSummary {
  return {
    side: input.side,
    orderType: input.orderType,
    amountMode: input.amountMode,
    ticker: token.ticker,
    md5: token.md5,
    tokenValue: quote.tokenValue,
    xrp: dropsToXrpString(BigInt(quote.xrpDrops)),
    feeXrp: dropsToXrpString(quote.feeDrops),
    priceUsed: quote.priceUsed,
    steps,
  };
}

/** Server-computed fee and size. No ledger call, so the ticket can refresh as the user types. */
export async function previewTrade(input: TradeInput): Promise<TradeSummary> {
  const { token, quote } = await quoted(input);
  const steps: SignStep[] = [];
  if (quote.feeDrops > 0n) steps.push("fee");
  if (input.side === "buy") steps.push("trust");
  steps.push("offer");
  return summaryOf(input, token, quote, steps);
}

async function fill(tx: BuiltTx, ctx: { account: string; feeAddress: string }): Promise<BuiltTx> {
  try {
    const filled = await autofillTx(tx);
    assertAutofillPreserved(tx, filled, ctx);
    return filled;
  } catch (error) {
    if (error instanceof DeskError) throw error;
    console.error("autofill");
    throw new DeskError();
  }
}

export async function buildTrade(input: TradeInput, account: string): Promise<PreparedTrade> {
  if (!isValidClassicAddress(account)) throw new DeskError(DESK_MESSAGES.wallet);
  const { token, quote } = await quoted(input);
  const ctx = { account, feeAddress: requireFeeAddress() };
  let needsTrust = false;
  if (input.side === "buy") {
    try {
      needsTrust = !(await hasTrustline(account, token.currency, token.issuer));
    } catch {
      console.error("trustline");
      throw new DeskError();
    }
  }
  const built = transactionsFromQuote(
    quote,
    {
      side: input.side,
      orderType: input.orderType,
      currency: token.currency,
      issuer: token.issuer,
      needsTrust,
    },
    ctx,
  );
  return {
    summary: summaryOf(input, token, quote, built.steps),
    trust: built.trust ? await fill(built.trust, ctx) : null,
    fee: built.fee ? await fill(built.fee, ctx) : null,
    offer: await fill(built.offer, ctx),
  };
}

/** Xaman autofills sequence at signing time. Browser wallets receive the autofilled copy. */
export function forXaman(tx: BuiltTx): BuiltTx {
  const copy: { [key: string]: JsonValue | undefined } = { ...tx };
  delete copy.Fee;
  delete copy.Sequence;
  delete copy.LastLedgerSequence;
  delete copy.SigningPubKey;
  delete copy.TxnSignature;
  return JSON.parse(JSON.stringify(copy)) as BuiltTx;
}

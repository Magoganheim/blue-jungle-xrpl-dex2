import { createServerFn } from "@tanstack/react-start";
import { FEE_DEST } from "@/lib/fees";

const HOSTS = ["https://xrplcluster.com", "https://s1.ripple.com:51234"];

const lsfRequireAuth = 0x00040000;
const lsfGlobalFreeze = 0x00400000;
const lsfAllowTrustLineClawback = 0x80000000;

export type IssuerLink = { code: string; currency: string; issuer: string; why: string };

export type IssuerReport = {
  flagged: boolean;
  reasons: string[];
  links: IssuerLink[];
};

export type Tradable = {
  code: string;
  currency: string;
  issuer: string;
  launch: boolean;
};

export type WalletLine = { currency: string; issuer: string; balance: number; raw: string };

export type WalletAssets = {
  address: string;
  xrp: number;
  reserve: number;
  total: number;
  lines: WalletLine[];
};

type SwapStep = { currency?: string; issuer?: string; account?: string };
type SwapSource = string | { currency: string; issuer: string; value: string } | null;
type Issued = { code: string; currency: string; issuer: string; warning: string };

export const latestOwnTx = createServerFn({ method: "POST" })
  .validator((input: { account?: string; type?: string }) => {
    const account = (input?.account ?? "").trim();
    const type = (input?.type ?? "").trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) throw new Error("Bad account.");
    if (!/^[A-Za-z]+$/.test(type)) throw new Error("Bad transaction.");
    return { account, type };
  })
  .handler(async ({ data }) => {
    const json = await rpc({
      method: "account_tx",
      params: [{ account: data.account, binary: false, limit: 20, forward: false }],
    });
    const rows = json?.result?.transactions;
    if (!Array.isArray(rows)) return { hash: "" };
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const source = ((row.tx_json ?? row.tx ?? row) as Record<string, unknown>) ?? {};
      if (source.TransactionType !== data.type || source.Account !== data.account) continue;
      const meta = row.meta && typeof row.meta === "object" ? (row.meta as Record<string, unknown>) : undefined;
      if (typeof meta?.TransactionResult === "string" && meta.TransactionResult !== "tesSUCCESS") continue;
      const hash = typeof row.hash === "string" ? row.hash : typeof source.hash === "string" ? source.hash : "";
      if (hash) return { hash };
    }
    return { hash: "" };
  });

export const verifyFeePayment = createServerFn({ method: "POST" })
  .validator((input: { hash?: string; tag?: number; drops?: string; from?: string }) => {
    const hash = (input?.hash ?? "").trim().toUpperCase();
    const from = (input?.from ?? "").trim();
    const drops = (input?.drops ?? "").trim();
    const tag = Number(input?.tag ?? 0);
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(from)) throw new Error("Bad account.");
    if (!/^\d+$/.test(drops)) throw new Error("Bad amount.");
    if (!Number.isInteger(tag) || tag < 0) throw new Error("Bad tag.");
    if (hash && !/^[A-F0-9]{64}$/.test(hash)) throw new Error("Bad hash.");
    return { hash, from, drops, tag };
  })
  .handler(async ({ data }) => {
    if (data.hash) {
      const checked = await feeMatches(data.hash, data.from, data.drops, data.tag);
      return checked ? { ok: true as const, hash: data.hash } : { ok: false as const, hash: "" };
    }
    const json = await rpc({
      method: "account_tx",
      params: [{ account: data.from, binary: false, limit: 20, forward: false }],
    });
    const rows = Array.isArray(json?.result?.transactions) ? json.result.transactions : [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const source = ((row.tx_json ?? row.tx ?? row) as Record<string, unknown>) ?? {};
      if (source.TransactionType !== "Payment" || source.Account !== data.from) continue;
      if (source.Destination !== FEE_DEST) continue;
      if (Number(source.DestinationTag) !== data.tag) continue;
      if (String(source.Amount) !== data.drops) continue;
      const meta = row.meta && typeof row.meta === "object" ? (row.meta as Record<string, unknown>) : undefined;
      if (typeof meta?.TransactionResult === "string" && meta.TransactionResult !== "tesSUCCESS") continue;
      const hash = typeof row.hash === "string" ? row.hash : typeof source.hash === "string" ? source.hash : "";
      if (hash) return { ok: true as const, hash };
    }
    return { ok: false as const, hash: "" };
  });

export const nextSequence = createServerFn({ method: "POST" })
  .validator((input: { account?: string }) => {
    const account = (input?.account ?? "").trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) throw new Error("Bad account.");
    return { account };
  })
  .handler(async ({ data }) => {
    const json = await rpcAny({ method: "account_info", params: [{ account: data.account, ledger_index: "current" }] });
    const sequence = Number((asResult(json).account_data as { Sequence?: number } | undefined)?.Sequence);
    if (!Number.isInteger(sequence) || sequence <= 0) throw new Error("Could not read the wallet sequence.");
    return { sequence };
  });

export const submitSigned = createServerFn({ method: "POST" })
  .validator((input: { txBlob?: string }) => {
    const txBlob = (input?.txBlob ?? "").trim().toUpperCase();
    if (!/^[A-F0-9]+$/.test(txBlob) || txBlob.length < 32 || txBlob.length > 20000) throw new Error("Bad signed transaction.");
    return { txBlob };
  })
  .handler(async ({ data }) => {
    const json = await rpcAny({ method: "submit", params: [{ tx_blob: data.txBlob }] });
    const result = asResult(json);
    if (typeof result.error === "string") {
      throw new Error(typeof result.error_message === "string" ? result.error_message : "The ledger refused that transaction.");
    }
    const engine = typeof result.engine_result === "string" ? result.engine_result : "";
    const txJson = result.tx_json as { hash?: string } | undefined;
    const hash = (typeof txJson?.hash === "string" ? txJson.hash : "").toUpperCase();
    const ok = engine === "tesSUCCESS" || engine.startsWith("ter") || engine === "tefPAST_SEQ" || engine === "tefALREADY";
    if (!ok) throw new Error(typeof result.engine_result_message === "string" ? result.engine_result_message : engine || "The ledger refused that transaction.");
    return { hash };
  });

export const tradeSettled = createServerFn({ method: "POST" })
  .validator((input: { hash?: string }) => {
    const hash = (input?.hash ?? "").trim().toUpperCase();
    if (!/^[A-F0-9]{64}$/.test(hash)) throw new Error("Bad hash.");
    return { hash };
  })
  .handler(async ({ data }) => {
    const json = await rpcAny({ method: "tx", params: [{ transaction: data.hash, binary: false }] });
    const result = asResult(json);
    if (result.error) return { ok: false as const };
    const meta = (result.meta ?? result.metaData) as { TransactionResult?: string; AffectedNodes?: unknown[] } | undefined;
    if (meta?.TransactionResult && meta.TransactionResult !== "tesSUCCESS") return { ok: false as const };
    if (!result.validated || meta?.TransactionResult !== "tesSUCCESS") return { ok: false as const };
    if (result.TransactionType === "Batch" || result.TransactionType === "OfferCreate" || result.TransactionType === "Payment") {
      return { ok: true as const };
    }
    return { ok: balancesMoved(meta?.AffectedNodes) };
  });

export const inspectIssuer = createServerFn({ method: "POST" })
  .validator((input: { issuer?: string }): { issuer: string } => {
    const issuer = (input?.issuer ?? "").trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) throw new Error("Bad issuer.");
    return { issuer };
  })
  .handler(async ({ data }): Promise<IssuerReport> => {
    const hit = issuerCache.get(data.issuer);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.report;
    const report = await buildIssuerReport(data.issuer);
    issuerCache.set(data.issuer, { at: Date.now(), report });
    return report;
  });

export const liveMarket = createServerFn({ method: "POST" })
  .validator((input: { currency?: string; issuer?: string; account?: string }) => {
    const currency = (input?.currency ?? "").trim();
    const issuer = (input?.issuer ?? "").trim();
    const account = (input?.account ?? "").trim();
    if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-Fa-f0-9]{40}$/.test(currency)) throw new Error("Bad currency.");
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) throw new Error("Bad issuer.");
    if (account && !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) throw new Error("Bad account.");
    return { currency: currency.toUpperCase(), issuer, account };
  })
  .handler(async ({ data }) => {
    const asset = { currency: data.currency, issuer: data.issuer };
    const [askBook, bidBook, info, lines, account, own] = await Promise.all([
      rpcAny({ method: "book_offers", params: [{ taker_pays: { currency: "XRP" }, taker_gets: asset, limit: 14, ledger_index: "validated" }] }),
      rpcAny({ method: "book_offers", params: [{ taker_gets: { currency: "XRP" }, taker_pays: asset, limit: 14, ledger_index: "validated" }] }),
      rpcAny({ method: "amm_info", params: [{ asset: { currency: "XRP" }, asset2: asset, ledger_index: "validated" }] }),
      data.account ? rpcAny({ method: "account_lines", params: [{ account: data.account, ledger_index: "validated", limit: 400 }] }) : Promise.resolve(null),
      data.account ? rpcAny({ method: "account_info", params: [{ account: data.account, ledger_index: "validated" }] }) : Promise.resolve(null),
      data.account ? rpcAny({ method: "account_offers", params: [{ account: data.account, ledger_index: "validated", limit: 100 }] }) : Promise.resolve(null),
    ]);
    const askOffer = asArray(asResult(askBook).offers)[0] as Record<string, unknown> | undefined;
    const bidOffer = asArray(asResult(bidBook).offers)[0] as Record<string, unknown> | undefined;
    const amm = readAmm(asResult(info));
    let ask = askOffer ? priceFromOffer(askOffer, true) : 0;
    let bid = bidOffer ? priceFromOffer(bidOffer, false) : 0;
    if (amm && amm.token > 0) {
      const mid = amm.xrp / amm.token;
      if (!(ask > 0)) ask = mid;
      if (!(bid > 0)) bid = mid;
    }
    return {
      askXrp: ask,
      bidXrp: bid,
      amm,
      lines: readLines(lines),
      xrp: readXrp(account),
      asks: bookLevels(askBook, true),
      bids: bookLevels(bidBook, false),
      offers: ownOffers(own, data.currency, data.issuer),
    };
  });

export const walletHoldings = createServerFn({ method: "POST" })
  .validator((input: { account?: string }) => {
    const account = (input?.account ?? "").trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) throw new Error("Bad account.");
    return { account };
  })
  .handler(async ({ data }): Promise<WalletAssets> => {
    const [account, lines] = await Promise.all([
      rpcAny({ method: "account_info", params: [{ account: data.account, ledger_index: "validated" }] }),
      allLines(data.account),
    ]);
    const info = asResult(account);
    if (info.error === "actNotFound") return { address: data.account, xrp: 0, reserve: 0, total: 0, lines: [] };
    const row = info.account_data as { Balance?: string; OwnerCount?: number } | undefined;
    const drops = Number(row?.Balance ?? 0);
    const owners = Number(row?.OwnerCount ?? 0);
    const reserveDrops = (1 + owners * 0.2) * 1_000_000;
    return {
      address: data.account,
      xrp: Math.max(0, (drops - reserveDrops) / 1_000_000),
      reserve: reserveDrops / 1_000_000,
      total: Number.isFinite(drops) ? drops / 1_000_000 : 0,
      lines,
    };
  });

export const findSwap = createServerFn({ method: "POST" })
  .validator((input: { from?: string; currency?: string; issuer?: string; side?: string; amount?: string }) => {
    const from = (input?.from ?? "").trim();
    const currency = (input?.currency ?? "").trim().toUpperCase();
    const issuer = (input?.issuer ?? "").trim();
    const side = input?.side === "sell" ? "sell" : "buy";
    const amount = (input?.amount ?? "").trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(from)) throw new Error("Bad account.");
    if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) throw new Error("Bad currency.");
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) throw new Error("Bad issuer.");
    if (!/^\d+(\.\d+)?$/.test(amount)) throw new Error("Bad amount.");
    return { from, currency, issuer, side, amount };
  })
  .handler(async ({ data }): Promise<{ paths: SwapStep[][]; source: SwapSource }> => {
    const empty = { paths: [] as SwapStep[][], source: null as SwapSource };
    const destination_amount = data.side === "buy" ? { currency: data.currency, issuer: data.issuer, value: data.amount } : data.amount;
    const source_currencies = data.side === "buy" ? [{ currency: "XRP" }] : [{ currency: data.currency, issuer: data.issuer }];
    try {
      const json = await rpcAny({
        method: "ripple_path_find",
        params: [{ source_account: data.from, destination_account: data.from, destination_amount, source_currencies, ledger_index: "validated" }],
      });
      const alt = asArray(asResult(json).alternatives)[0] as Record<string, unknown> | undefined;
      if (!alt) return empty;
      const paths = asArray(alt.paths_computed).map((path) =>
        asArray(path).map((step) => {
          const row = step && typeof step === "object" ? (step as Record<string, unknown>) : {};
          const next: SwapStep = {};
          if (typeof row.currency === "string") next.currency = row.currency;
          if (typeof row.issuer === "string") next.issuer = row.issuer;
          if (typeof row.account === "string") next.account = row.account;
          return next;
        }),
      );
      return { paths, source: swapSource(alt.source_amount) };
    } catch {
      return empty;
    }
  });

export const inspectPair = createServerFn({ method: "POST" })
  .validator((input: { currency?: string; issuer?: string }) => {
    const currency = (input?.currency ?? "").trim().toUpperCase();
    const issuer = (input?.issuer ?? "").trim();
    if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) throw new Error("Bad currency.");
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) throw new Error("Bad issuer.");
    return { currency, issuer };
  })
  .handler(async ({ data }) => {
    const [info, amm] = await Promise.all([
      rpcAny({ method: "account_info", params: [{ account: data.issuer, ledger_index: "validated" }] }),
      rpcAny({ method: "amm_info", params: [{ asset: { currency: "XRP" }, asset2: { currency: data.currency, issuer: data.issuer }, ledger_index: "validated" }] }),
    ]);
    return { ok: true as const, warning: pairNotes(asResult(info), asResult(amm)) };
  });

export const findIssued = createServerFn({ method: "POST" })
  .validator((input: { ticker?: string; issuer?: string }) => {
    const ticker = (input?.ticker ?? "").trim();
    const issuer = (input?.issuer ?? "").trim();
    if (issuer && !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) throw new Error("Bad issuer.");
    if (ticker && !/^[A-Za-z0-9]{2,40}$/.test(ticker)) throw new Error("Bad ticker.");
    return { ticker, issuer };
  })
  .handler(async ({ data }) => {
    if (!data.issuer) return { ok: false as const, reason: "Add the issuer address.", tokens: [] as Issued[] };
    if (data.ticker.toUpperCase() === "XRP") return { ok: false as const, reason: "XRP is the base asset, not an issued token.", tokens: [] as Issued[] };
    const gate = await rpcAny({ method: "gateway_balances", params: [{ account: data.issuer, ledger_index: "validated" }] });
    const raw = asResult(gate).obligations;
    const tokens: Issued[] = [];
    if (raw && typeof raw === "object") {
      for (const [currency, amount] of Object.entries(raw as Record<string, unknown>)) {
        if (tokens.length >= 12) break;
        const code = currencyLabel(currency);
        if (data.ticker) {
          const want = data.ticker.toUpperCase();
          const hex = safeCanonical(data.ticker);
          if (code.toUpperCase() !== want && currency.toUpperCase() !== want && currency.toUpperCase() !== hex) continue;
        }
        if (Number(amount) < 0) continue;
        tokens.push({ code, currency: currency.toUpperCase(), issuer: data.issuer, warning: "" });
      }
    }
    if (!tokens.length) return { ok: false as const, reason: "That issuer has no matching token.", tokens };
    return { ok: true as const, reason: "", tokens };
  });

const issuerCache = new Map<string, { at: number; report: IssuerReport }>();
const bookCache = { at: 0, tokens: [] as Tradable[] };

export const tradableTokens = createServerFn({ method: "GET" }).handler(async () => {
  if (bookCache.tokens.length && Date.now() - bookCache.at < 60_000) return { tokens: bookCache.tokens };
  try {
    const res = await fetch("https://api.xrpl.to/api/tokens?limit=40&sortBy=vol24hxrp", {
      headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return { tokens: bookCache.tokens };
    const json = (await res.json()) as { tokens?: unknown };
    const tokens: Tradable[] = [];
    for (const row of asArray(json.tokens)) {
      if (!row || typeof row !== "object") continue;
      const raw = row as { issuer?: unknown; currency?: unknown; name?: unknown };
      const issuer = typeof raw.issuer === "string" ? raw.issuer : "";
      const currency = typeof raw.currency === "string" ? raw.currency.toUpperCase() : "";
      if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) continue;
      if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) continue;
      const label = typeof raw.name === "string" ? raw.name.trim() : "";
      const code = /^[A-Za-z0-9]{2,12}$/.test(label) ? label.toUpperCase() : currencyLabel(currency);
      tokens.push({ code, currency, issuer, launch: false });
    }
    if (tokens.length) {
      bookCache.at = Date.now();
      bookCache.tokens = tokens;
    }
    return { tokens };
  } catch {
    return { tokens: bookCache.tokens };
  }
});

export function launchPairs(tx: unknown): Tradable[] {
  if (!tx || typeof tx !== "object") return [];
  const row = tx as Record<string, unknown>;
  if (row.TransactionType !== "AMMCreate") return [];
  const out: Tradable[] = [];
  for (const field of [row.Amount, row.Amount2]) {
    if (!field || typeof field !== "object") continue;
    const iou = field as { currency?: unknown; issuer?: unknown };
    if (typeof iou.currency !== "string" || typeof iou.issuer !== "string" || iou.currency === "XRP") continue;
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(iou.issuer)) continue;
    const currency = iou.currency.toUpperCase();
    out.push({ code: currencyLabel(currency), currency, issuer: iou.issuer, launch: true });
  }
  return out;
}

export const recentPoolCreates = createServerFn({ method: "GET" }).handler(async () => {
  const found: { currency: string; issuer: string; code: string; ledger: number }[] = [];
  const seen = new Set<string>();
  let start = 0;
  for (let page = 0; page < 30; page++) {
    const body = asResult(await rpcAny({ method: "tx_history", params: [{ start }] }));
    if (body.error) break;
    const txs = asArray(body.txs);
    if (!txs.length) break;
    for (const tx of txs) {
      if (!tx || typeof tx !== "object") continue;
      const row = tx as Record<string, unknown>;
      const ledger = Number(row.ledger_index || row.inLedger || 0);
      for (const pair of launchPairs(row)) {
        const key = `${pair.currency}:${pair.issuer}`;
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ currency: pair.currency, issuer: pair.issuer, code: pair.code, ledger });
      }
    }
    start += txs.length;
    if (txs.length < 20) break;
  }
  const ledgerBody = asResult(await rpcAny({ method: "ledger", params: [{ ledger_index: "validated" }] }));
  const ledger = ledgerBody.ledger as { ledger_index?: string | number; close_time?: number } | undefined;
  return { found, index: Number(ledger?.ledger_index || 0), close: Number(ledger?.close_time || 0) };
});

const gateCache = new Map<string, { at: number; obligations: Record<string, string> }>();

function cleanPairs(input: { pairs?: { currency?: string; issuer?: string }[] } | undefined, limit: number) {
  return (input?.pairs ?? [])
    .slice(0, limit)
    .map((pair) => ({ currency: (pair?.currency ?? "").trim().toUpperCase(), issuer: (pair?.issuer ?? "").trim() }))
    .filter((pair) => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(pair.issuer) && (/^[A-Z0-9]{3}$/.test(pair.currency) || /^[A-F0-9]{40}$/.test(pair.currency)));
}

export const tokenPrices = createServerFn({ method: "POST" })
  .validator((input: { pairs?: { currency?: string; issuer?: string }[] }) => ({ pairs: cleanPairs(input, 24) }))
  .handler(async ({ data }) => {
    const rows: { currency: string; issuer: string; priceXrp: number; liquidityXrp: number }[] = [];
    await Promise.all(
      data.pairs.map(async (pair) => {
        try {
          rows.push(await spotPrice(pair));
        } catch {
          /* the next pass retries this pool */
        }
      }),
    );
    return { rows };
  });

async function spotPrice(pair: { currency: string; issuer: string }) {
  const asset = { currency: pair.currency, issuer: pair.issuer };
  const info = await rpcAny({
    method: "amm_info",
    params: [{ asset: { currency: "XRP" }, asset2: asset, ledger_index: "validated" }],
  });
  const amm = readAmm(asResult(info));
  if (amm && amm.token > 0 && amm.xrp > 0) {
    return { ...pair, priceXrp: amm.xrp / amm.token, liquidityXrp: amm.xrp * 2 };
  }
  const book = await rpcAny({
    method: "book_offers",
    params: [{ taker_pays: { currency: "XRP" }, taker_gets: asset, limit: 1, ledger_index: "validated" }],
  });
  const offer = asArray(asResult(book).offers)[0];
  const ask = offer && typeof offer === "object" ? priceFromOffer(offer as Record<string, unknown>, true) : 0;
  return { ...pair, priceXrp: ask, liquidityXrp: 0 };
}

export const tokenFigures = createServerFn({ method: "POST" })
  .validator((input: { pairs?: { currency?: string; issuer?: string }[] }) => {
    const pairs = (input?.pairs ?? [])
      .slice(0, 8)
      .map((pair) => ({ currency: (pair?.currency ?? "").trim().toUpperCase(), issuer: (pair?.issuer ?? "").trim() }))
      .filter((pair) => /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(pair.issuer) && (/^[A-Z0-9]{3}$/.test(pair.currency) || /^[A-F0-9]{40}$/.test(pair.currency)));
    return { pairs };
  })
  .handler(async ({ data }) => {
    const rows: { currency: string; issuer: string; priceXrp: number; liquidityXrp: number; supply: number; volumeXrp: number; volumePartial: boolean }[] = [];
    for (const pair of data.pairs) {
      try {
        rows.push(await oneFigure(pair));
      } catch {
        /* next pass */
      }
    }
    return { rows };
  });

async function oneFigure(pair: { currency: string; issuer: string }) {
  const asset = { currency: pair.currency, issuer: pair.issuer };
  const [info, obligations] = await Promise.all([
    rpcAny({ method: "amm_info", params: [{ asset: { currency: "XRP" }, asset2: asset, ledger_index: "validated" }] }),
    issuedSupply(pair.issuer),
  ]);
  const amm = readAmm(asResult(info));
  let volumeXrp = 0;
  let volumePartial = true;
  if (amm?.account) {
    const tx = await rpcAny({ method: "account_tx", params: [{ account: amm.account, binary: false, limit: 20, forward: false }] });
    const sized = recentVolume(asArray(asResult(tx).transactions));
    volumeXrp = sized.volumeXrp;
    volumePartial = sized.partial;
  }
  const supply = Number(obligations[pair.currency] ?? 0);
  let priceXrp = amm && amm.token > 0 && amm.xrp > 0 ? amm.xrp / amm.token : 0;
  if (!(priceXrp > 0)) {
    const book = await rpcAny({
      method: "book_offers",
      params: [{ taker_pays: { currency: "XRP" }, taker_gets: asset, limit: 1, ledger_index: "validated" }],
    });
    const offer = asArray(asResult(book).offers)[0];
    if (offer && typeof offer === "object") priceXrp = priceFromOffer(offer as Record<string, unknown>, true);
  }
  return {
    ...pair,
    priceXrp,
    liquidityXrp: amm && amm.xrp > 0 ? amm.xrp * 2 : 0,
    supply: Number.isFinite(supply) ? supply : 0,
    volumeXrp,
    volumePartial,
  };
}

async function issuedSupply(issuer: string) {
  const hit = gateCache.get(issuer);
  if (hit && Date.now() - hit.at < 60_000) return hit.obligations;
  const gate = await rpcAny({ method: "gateway_balances", params: [{ account: issuer, ledger_index: "validated" }] });
  const raw = asResult(gate).obligations;
  const obligations: Record<string, string> = {};
  if (raw && typeof raw === "object") {
    for (const [currency, amount] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof amount === "string" || typeof amount === "number") obligations[currency.toUpperCase()] = String(amount);
    }
  }
  gateCache.set(issuer, { at: Date.now(), obligations });
  return obligations;
}

function recentVolume(rows: unknown[]) {
  const now = Math.floor(Date.now() / 1000) - 946684800;
  let volumeXrp = 0;
  let seenOld = false;
  let count = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const body = row as Record<string, unknown>;
    const tx = (body.tx_json ?? body.tx ?? body) as Record<string, unknown>;
    if (tx.TransactionType !== "Payment" && tx.TransactionType !== "OfferCreate") continue;
    const date = Number(tx.date ?? 0);
    count += 1;
    if (date > 0 && now - date > 86_400) {
      seenOld = true;
      continue;
    }
    volumeXrp += xrpSize(tx);
  }
  return { volumeXrp, partial: !seenOld && count >= 20 };
}

function xrpSize(tx: Record<string, unknown>) {
  let drops = 0;
  for (const field of [tx.Amount, tx.SendMax, tx.DeliverMax, tx.TakerPays, tx.TakerGets]) {
    if (typeof field === "string" && /^\d+$/.test(field)) drops = Math.max(drops, Number(field));
  }
  return drops > 0 ? drops / 1_000_000 : 0;
}

async function allLines(account: string) {
  const out: WalletLine[] = [];
  let marker: unknown;
  for (let page = 0; page < 6; page++) {
    const json = await rpcAny({
      method: "account_lines",
      params: [{ account, ledger_index: "validated", limit: 400, ...(marker ? { marker } : {}) }],
    });
    const result = asResult(json);
    if (result.error) break;
    for (const row of asArray(result.lines)) {
      const line = row as Record<string, unknown>;
      if (typeof line.currency !== "string" || typeof line.account !== "string") continue;
      const raw = typeof line.balance === "string" ? line.balance : String(line.balance ?? "");
      const balance = Number(raw);
      if (!Number.isFinite(balance) || balance <= 0) continue;
      out.push({ currency: line.currency.toUpperCase(), issuer: line.account, balance, raw });
    }
    marker = result.marker;
    if (!marker) break;
  }
  return out;
}

async function buildIssuerReport(issuer: string): Promise<IssuerReport> {
  const [info, obligations] = await Promise.all([
    rpcAny({ method: "account_info", params: [{ account: issuer, ledger_index: "validated" }] }),
    issuedSupply(issuer),
  ]);
  const flags = Number((asResult(info).account_data as { Flags?: number } | undefined)?.Flags ?? 0);
  const reasons: string[] = [];
  if (flags & lsfGlobalFreeze) reasons.push("This issuer has frozen every trust line.");
  if (flags & lsfRequireAuth) reasons.push("This issuer must approve every trust line.");
  if (flags & lsfAllowTrustLineClawback) reasons.push("This issuer can claw tokens back.");
  const links: IssuerLink[] = [];
  let tiny = 0;
  for (const [currency, amount] of Object.entries(obligations)) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n >= 1000) continue;
    tiny += 1;
    links.push({ code: currencyLabel(currency), currency, issuer, why: "Almost no supply left." });
  }
  if (tiny >= 3) reasons.push("This wallet issued several tokens that each have almost no supply left.");
  return { flagged: reasons.length > 0, reasons, links: links.slice(0, 8) };
}

async function feeMatches(hash: string, from: string, drops: string, tag: number) {
  const json = await rpcAny({ method: "tx", params: [{ transaction: hash, binary: false }] });
  const result = asResult(json);
  if (result.error) return false;
  const tx = (result.tx_json ?? result) as Record<string, unknown>;
  const meta = (result.meta ?? result.metaData) as { TransactionResult?: string } | undefined;
  if (meta?.TransactionResult && meta.TransactionResult !== "tesSUCCESS") return false;
  if (!result.validated && !meta?.TransactionResult) return false;
  return tx.TransactionType === "Payment" && tx.Account === from && tx.Destination === FEE_DEST && String(tx.Amount) === drops && Number(tx.DestinationTag) === tag;
}

function balancesMoved(nodes: unknown) {
  if (!Array.isArray(nodes)) return false;
  for (const entry of nodes) {
    if (!entry || typeof entry !== "object") continue;
    const wrap = entry as Record<string, unknown>;
    const node = (wrap.ModifiedNode ?? wrap.CreatedNode ?? wrap.DeletedNode) as Record<string, unknown> | undefined;
    if (!node) continue;
    const kind = node.LedgerEntryType;
    if (kind !== "RippleState" && kind !== "AMM") continue;
    const prev = (node.PreviousFields as { Balance?: unknown } | undefined)?.Balance;
    const next = (node.FinalFields as { Balance?: unknown } | undefined)?.Balance;
    if (prev !== undefined && next !== undefined && JSON.stringify(prev) !== JSON.stringify(next)) return true;
    if (wrap.CreatedNode && kind === "RippleState") return true;
  }
  return false;
}

function pairNotes(info: Record<string, unknown>, amm: Record<string, unknown>) {
  const flags = Number((info.account_data as { Flags?: number } | undefined)?.Flags ?? 0);
  const notes: string[] = [];
  if (flags & lsfGlobalFreeze) notes.push("The issuer has frozen every trust line.");
  if (flags & lsfRequireAuth) notes.push("The issuer must approve the trust line.");
  if (flags & lsfAllowTrustLineClawback) notes.push("The issuer can claw tokens back.");
  if (!readAmm(amm)) notes.push("There is no XRP pool yet.");
  return notes.join(" ");
}

function readAmm(result: Record<string, unknown>) {
  const amm = result.amm as Record<string, unknown> | undefined;
  if (!amm || typeof amm.account !== "string") return null;
  const amount = dropsOf(amm.amount);
  const amount2 = iouOf(amm.amount2);
  const lp = iouOf(amm.lp_token);
  return {
    account: amm.account,
    xrp: amount,
    token: amount2.value,
    tokenCurrency: amount2.currency,
    lpCurrency: lp.currency,
    lpSupply: lp.value,
    tradingFee: Number(amm.trading_fee ?? 0),
  };
}

function readLines(json: Record<string, unknown> | null) {
  if (!json) return [] as { currency: string; issuer: string; balance: number }[];
  const out: { currency: string; issuer: string; balance: number }[] = [];
  for (const row of asArray(asResult(json).lines)) {
    const line = row as Record<string, unknown>;
    if (typeof line.currency !== "string" || typeof line.account !== "string") continue;
    const balance = Number(line.balance);
    if (!Number.isFinite(balance)) continue;
    out.push({ currency: line.currency.toUpperCase(), issuer: line.account, balance });
  }
  return out;
}

function readXrp(json: Record<string, unknown> | null) {
  if (!json) return 0;
  const data = asResult(json).account_data as { Balance?: string; OwnerCount?: number } | undefined;
  const drops = Number(data?.Balance ?? 0);
  const owners = Number(data?.OwnerCount ?? 0);
  const reserve = (1 + owners * 0.2) * 1_000_000;
  return Math.max(0, (drops - reserve) / 1_000_000);
}

function priceFromOffer(offer: Record<string, unknown>, buyingToken: boolean) {
  const size = offerSize(offer, buyingToken);
  if (!size) return 0;
  return size.xrp / size.token;
}

function bookLevels(json: Record<string, unknown> | null, buyingToken: boolean) {
  const out: { priceXrp: number; token: number; xrp: number }[] = [];
  if (!json) return out;
  for (const raw of asArray(asResult(json).offers)) {
    if (!raw || typeof raw !== "object") continue;
    const size = offerSize(raw as Record<string, unknown>, buyingToken);
    if (!size) continue;
    out.push({ priceXrp: size.xrp / size.token, token: size.token, xrp: size.xrp });
    if (out.length >= 12) break;
  }
  return out;
}

function ownOffers(json: Record<string, unknown> | null, currency: string, issuer: string) {
  const out: { seq: number; side: "buy" | "sell"; priceXrp: number; token: number; xrp: number }[] = [];
  if (!json) return out;
  for (const raw of asArray(asResult(json).offers)) {
    if (!raw || typeof raw !== "object") continue;
    const offer = raw as Record<string, unknown>;
    const seq = Number(offer.seq);
    if (!Number.isFinite(seq)) continue;
    const pays = offer.taker_pays ?? offer.TakerPays;
    const gets = offer.taker_gets ?? offer.TakerGets;
    if (typeof gets === "string" && sameIou(pays, currency, issuer)) {
      const size = offerSize({ taker_pays_funded: pays, taker_gets_funded: gets, TakerPays: pays, TakerGets: gets }, false);
      if (size) out.push({ seq, side: "buy", priceXrp: size.xrp / size.token, token: size.token, xrp: size.xrp });
    } else if (typeof pays === "string" && sameIou(gets, currency, issuer)) {
      const size = offerSize({ taker_pays_funded: pays, taker_gets_funded: gets, TakerPays: pays, TakerGets: gets }, true);
      if (size) out.push({ seq, side: "sell", priceXrp: size.xrp / size.token, token: size.token, xrp: size.xrp });
    }
  }
  return out;
}

function offerSize(offer: Record<string, unknown>, buyingToken: boolean) {
  const pays = offer.taker_pays_funded ?? offer.TakerPays;
  const gets = offer.taker_gets_funded ?? offer.TakerGets;
  const xrp = dropsOf(buyingToken ? pays : gets);
  const token = (buyingToken ? iouOf(gets) : iouOf(pays)).value;
  if (!(xrp > 0) || !(token > 0)) return null;
  return { xrp, token };
}

function sameIou(value: unknown, currency: string, issuer: string) {
  if (!value || typeof value !== "object") return false;
  const row = value as { currency?: string; issuer?: string };
  return (row.currency ?? "").toUpperCase() === currency && row.issuer === issuer;
}

function dropsOf(value: unknown) {
  return typeof value === "string" ? Number(value) / 1_000_000 : 0;
}

function iouOf(value: unknown) {
  if (!value || typeof value !== "object") return { currency: "", value: 0 };
  const row = value as { currency?: string; value?: string };
  return { currency: (row.currency ?? "").toUpperCase(), value: Number(row.value ?? 0) };
}

export function currencyLabel(code: string) {
  if (/^[A-Z0-9]{3}$/.test(code)) return code;
  if (/^[A-Fa-f0-9]{40}$/.test(code)) {
    let text = "";
    for (let i = 0; i < code.length; i += 2) text += String.fromCharCode(parseInt(code.slice(i, i + 2), 16));
    const trimmed = text.replace(/\0/g, "").trim();
    if (/^[A-Za-z0-9]{2,12}$/.test(trimmed)) return trimmed.toUpperCase();
  }
  return code.length > 8 ? `${code.slice(0, 4)}…${code.slice(-4)}` : code;
}

export function canonicalCurrency(input: string) {
  const raw = input.trim();
  if (/^[A-Z0-9]{3}$/.test(raw)) return raw;
  if (/^[A-Fa-f0-9]{40}$/.test(raw)) return raw.toUpperCase();
  if (!/^[A-Za-z0-9]{3,12}$/.test(raw)) throw new Error("Use a currency code or 40-character hex.");
  const bytes = Array.from({ length: 20 }, (_, i) => raw.toUpperCase().charCodeAt(i) || 0);
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function safeCanonical(input: string) {
  try {
    return canonicalCurrency(input);
  } catch {
    return "";
  }
}

function swapSource(value: unknown): SwapSource {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return null;
  const row = value as { currency?: unknown; issuer?: unknown; value?: unknown };
  if (typeof row.value !== "string") return null;
  return { currency: typeof row.currency === "string" ? row.currency : "", issuer: typeof row.issuer === "string" ? row.issuer : "", value: row.value };
}

function asResult(json: Record<string, unknown>) {
  const result = json.result;
  return result && typeof result === "object" ? (result as Record<string, unknown>) : {};
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

async function rpc(payload: unknown) {
  return (await rpcAny(payload)) as { result?: { transactions?: { hash?: string; tx?: Record<string, unknown>; tx_json?: Record<string, unknown>; meta?: Record<string, unknown> }[] } };
}

async function rpcAny(payload: unknown): Promise<Record<string, unknown>> {
  let last = "Ledger lookup failed.";
  for (const host of HOSTS) {
    try {
      const res = await fetch(host, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        last = `Ledger lookup failed (${res.status}).`;
        continue;
      }
      return (await res.json()) as Record<string, unknown>;
    } catch {
      last = "Ledger lookup failed.";
    }
  }
  throw new Error(last);
}

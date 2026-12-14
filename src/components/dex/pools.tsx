import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { tokenIconSrc, SlipControl } from "@/components/dex/bits";
import { formatAmt, shortAddr } from "@/lib/format";
import { slipKeep } from "@/lib/fees";
import { ammSwapOut, findTokenPool, quotePoolPath, tokenPools, type LpPool, type PoolPathStep } from "@/lib/pools";
import { allTokens } from "@/lib/market";
import { refreshHoldings, useWalletAssets } from "@/lib/wallet-assets";
import { submitConnectedList } from "@/lib/wallets";

const TF_LP = 0x00010000;
const TF_WITHDRAW_ALL = 0x00020000;
const TF_SINGLE = 0x00080000;
const TF_TWO = 0x00100000;

type Mode = "swap" | "deposit" | "withdraw" | "vote";

export function PoolBoard() {
  const [pools, setPools] = useState<LpPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string>("");
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [found, setFound] = useState<LpPool | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    void tokenPools()
      .then((res) => {
        if (on) setPools(res.pools);
      })
      .catch(() => undefined)
      .finally(() => {
        if (on) setLoading(false);
      });
    return () => {
      on = false;
    };
  }, []);

  const shown = useMemo(() => {
    const rows = pools.filter((pool) => pairHit(pool, left, right));
    if (!found) return rows;
    return [found, ...rows.filter((pool) => pool.account !== found.account)];
  }, [pools, left, right, found]);

  async function search(event: FormEvent) {
    event.preventDefault();
    const a = left.trim();
    const b = right.trim();
    if (a.length < 2 || b.length < 2) {
      toast.error("Enter two tickers or two CAs.");
      return;
    }
    setBusy(true);
    try {
      const res = await findTokenPool({ data: { left: a, right: b, leftHits: localHits(a), rightHits: localHits(b) } });
      if (!res.ok) {
        setFound(null);
        toast.error(res.reason);
        return;
      }
      setFound(res.pool);
      setOpen(res.pool.account);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That pair cannot be opened.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <form onSubmit={(event) => void search(event)} className="grid gap-2 border border-line bg-paper p-3 sm:grid-cols-[1fr_1fr_auto]">
        <input
          value={left}
          onChange={(e) => setLeft(e.target.value)}
          placeholder="ticker or CA"
          aria-label="First ticker or CA"
          className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
        />
        <input
          value={right}
          onChange={(e) => setRight(e.target.value)}
          placeholder="ticker or CA"
          aria-label="Second ticker or CA"
          className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Searching…" : "Find pair"}
        </Button>
      </form>
      {loading && shown.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Pulling token-to-token pools…</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">No pool matches those two tokens.</p>
      ) : (
        <div className="mt-3 overflow-hidden border border-line bg-paper">
          <div className="hidden grid-cols-[minmax(0,1.4fr)_0.6fr_0.8fr_0.8fr_0.5fr] border-b border-line px-2 text-2xs font-medium tracking-wide text-faint md:grid">
            <span className="px-2 py-2">Pool</span>
            <span className="px-2 py-2 text-right">Fee</span>
            <span className="px-2 py-2 text-right">Side A</span>
            <span className="px-2 py-2 text-right">Side B</span>
            <span className="px-2 py-2 text-right">LPs</span>
          </div>
          <ul className="divide-y divide-line">
            {shown.map((pool) => (
              <li key={pool.account}>
                <button
                  type="button"
                  onClick={() => setOpen((cur) => (cur === pool.account ? "" : pool.account))}
                  className="grid w-full gap-1 px-3 py-3 text-left hover:bg-canvas md:grid-cols-[minmax(0,1.4fr)_0.6fr_0.8fr_0.8fr_0.5fr] md:items-center"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="flex shrink-0 -space-x-2">
                      <PoolLogo currency={pool.c1} issuer={pool.i1} name={pool.n1} />
                      <PoolLogo currency={pool.c2} issuer={pool.i2} name={pool.n2} />
                    </span>
                    <span className="min-w-0">
                      {pool.n1} / {pool.n2}
                      <span className="mt-0.5 block truncate text-2xs font-normal text-mist">{shortAddr(pool.account)}</span>
                    </span>
                  </span>
                  <span className="num text-sm md:text-right">{(pool.feeUnits / 1000).toFixed(3)}%</span>
                  <span className="num text-xs text-mist md:text-right">
                    {formatAmt(pool.amt1)} {pool.n1}
                  </span>
                  <span className="num text-xs text-mist md:text-right">
                    {formatAmt(pool.amt2)} {pool.n2}
                  </span>
                  <span className="num text-xs text-mist md:text-right">{pool.holders > 0 ? pool.holders.toLocaleString("en-US") : "—"}</span>
                </button>
                {open === pool.account ? <PoolDesk pool={pool} /> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PoolLogo({ currency, issuer, name }: { currency: string; issuer: string; name: string }) {
  const src = tokenIconSrc(issuer, currency);
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative grid size-8 place-items-center overflow-hidden rounded-sm border border-line bg-ice text-2xs font-semibold text-azure">
      {name.slice(0, 2)}
      {src && !failed ? (
        <img src={src} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={() => setFailed(true)} />
      ) : null}
    </span>
  );
}

function localHits(query: string) {
  const text = query.trim();
  const lower = text.toLowerCase();
  const addr = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(text);
  return allTokens()
    .filter((token) => {
      if (!token.currency || !token.issuer) return false;
      if (addr) return token.issuer === text;
      return token.symbol.toLowerCase() === lower || token.name.toLowerCase() === lower;
    })
    .slice(0, 4)
    .map((token) => ({ currency: token.currency, issuer: token.issuer }));
}

function pairHit(pool: LpPool, left: string, right: string) {
  const a = left.trim();
  const b = right.trim();
  if (!a && !b) return true;
  if (a && b) return (sideHit(pool, a, 1) && sideHit(pool, b, 2)) || (sideHit(pool, a, 2) && sideHit(pool, b, 1));
  const q = a || b;
  return sideHit(pool, q, 1) || sideHit(pool, q, 2);
}

function sideHit(pool: LpPool, query: string, side: 1 | 2) {
  const name = (side === 1 ? pool.n1 : pool.n2).toLowerCase();
  const currency = (side === 1 ? pool.c1 : pool.c2).toLowerCase();
  const issuer = (side === 1 ? pool.i1 : pool.i2).toLowerCase();
  const q = query.trim().toLowerCase();
  return issuer === q || name === q || name.startsWith(q) || currency === q || currency.startsWith(q);
}

function PoolDesk({ pool }: { pool: LpPool }) {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const assets = useWalletAssets();
  const [mode, setMode] = useState<Mode>("swap");
  const [paySide, setPaySide] = useState<1 | 2>(1);
  const [slipPct, setSlipPct] = useState(2);
  const [bookOnly, setBookOnly] = useState(false);
  const [paths, setPaths] = useState<PoolPathStep[][]>([]);
  const [amount, setAmount] = useState("");
  const [single, setSingle] = useState<"1" | "2">("1");
  const [both, setBoth] = useState(true);
  const [feePct, setFeePct] = useState(String(pool.feeUnits / 1000));
  const [busy, setBusy] = useState(false);
  const live = assets.at > 0 && assets.address === linked?.address;
  const lp = live
    ? assets.lines.find((line) => line.issuer === pool.account && (!pool.lpCurrency || line.currency === pool.lpCurrency.toUpperCase()))
    : undefined;
  const pay = paySide === 1 ? { currency: pool.c1, issuer: pool.i1, name: pool.n1, reserve: pool.amt1 } : { currency: pool.c2, issuer: pool.i2, name: pool.n2, reserve: pool.amt2 };
  const recv = paySide === 1 ? { currency: pool.c2, issuer: pool.i2, name: pool.n2, reserve: pool.amt2 } : { currency: pool.c1, issuer: pool.i1, name: pool.n1, reserve: pool.amt1 };
  const spendN = Number(amount);
  const quote = ammSwapOut(pay.reserve, recv.reserve, spendN, pool.feeUnits);
  const heldPay = balanceOf(live, assets, pay.currency, pay.issuer, assets.xrp);

  useEffect(() => {
    if (!linked || !(quote.out > 0)) {
      setPaths([]);
      setBookOnly(false);
      return;
    }
    let on = true;
    const timer = setTimeout(() => {
      void quotePoolPath({
        data: {
          account: linked.address,
          amm: pool.account,
          payCurrency: pay.currency,
          payIssuer: pay.issuer,
          receive: amountText(quote.out),
          receiveCurrency: recv.currency,
          receiveIssuer: recv.issuer,
        },
      })
        .then((row) => {
          if (!on) return;
          setPaths(row.paths);
          setBookOnly(row.bookOnly);
        })
        .catch(() => {
          if (!on) return;
          setPaths([]);
          setBookOnly(false);
        });
    }, 400);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [linked, pool.account, pay.currency, pay.issuer, recv.currency, recv.issuer, quote.out]);

  async function send(
    tx: ({ TransactionType: string } & Record<string, unknown>) | Array<{ TransactionType: string } & Record<string, unknown>>,
    done: string,
  ) {
    const steps = Array.isArray(tx) ? tx : [tx];
    if (!linked) {
      setSignIn(true);
      return;
    }
    setBusy(true);
    try {
      toast("Open your wallet and approve this pool transaction.");
      await submitConnectedList(linked.provider, linked.address, steps, {
        userToken: linked.userToken,
        appId: linked.appId,
        topic: linked.topic,
      });
      refreshHoldings();
      toast.success(done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The pool transaction was not submitted.");
    } finally {
      setBusy(false);
    }
  }

  function swap() {
    if (!(spendN > 0)) {
      toast.error("Enter an amount.");
      return;
    }
    if (!(quote.out > 0)) {
      toast.error("This pool cannot quote that size.");
      return;
    }
    if (live && spendN > heldPay + 1e-8) {
      toast.error(`This wallet holds ${formatAmt(heldPay)} ${pay.name}.`);
      return;
    }
    const minOut = quote.out * slipKeep(slipPct);
    if (!(minOut > 0)) {
      toast.error("That amount is too small to swap.");
      return;
    }
    const route = paths.length ? paths : [ammHop(pool.account, recv.currency, recv.issuer)];
    const tx = {
      TransactionType: "Payment",
      Account: linked?.address,
      Destination: linked?.address,
      Amount: amountOf(recv.currency, recv.issuer, minOut),
      SendMax: amountOf(pay.currency, pay.issuer, spendN),
      Paths: route,
    };
    const steps: Array<{ TransactionType: string } & Record<string, unknown>> = [];
    if (live && recv.currency !== "XRP" && !hasLine(live, assets, recv.currency, recv.issuer)) {
      steps.push({
        TransactionType: "TrustSet",
        Account: linked?.address,
        Flags: 131072,
        LimitAmount: { currency: recv.currency, issuer: recv.issuer, value: "1000000000000000" },
      });
    }
    steps.push(tx);
    void send(steps, "Swap is in your wallet.");
  }

  function deposit() {
    const n = Number(amount);
    if (!(n > 0)) {
      toast.error("Enter an amount.");
      return;
    }
    if (both) {
      if (!(pool.amt1 > 0)) {
        toast.error("This pool has no reserves to match.");
        return;
      }
      const other = (n * pool.amt2) / pool.amt1;
      void send(
        {
          TransactionType: "AMMDeposit",
          Account: linked?.address,
          Asset: asset(pool.c1, pool.i1),
          Asset2: asset(pool.c2, pool.i2),
          Amount: amountOf(pool.c1, pool.i1, n),
          Amount2: amountOf(pool.c2, pool.i2, other),
          Flags: TF_TWO,
        },
        "Deposit is in your wallet.",
      );
      return;
    }
    const currency = single === "1" ? pool.c1 : pool.c2;
    const issuer = single === "1" ? pool.i1 : pool.i2;
    void send(
      {
        TransactionType: "AMMDeposit",
        Account: linked?.address,
        Asset: asset(pool.c1, pool.i1),
        Asset2: asset(pool.c2, pool.i2),
        Amount: amountOf(currency, issuer, n),
        Flags: TF_SINGLE,
      },
      "Deposit is in your wallet.",
    );
  }

  function withdraw() {
    if (both) {
      const n = Number(amount);
      if (!(n > 0)) {
        toast.error("Enter how many LP tokens to redeem.");
        return;
      }
      if (!pool.lpCurrency) {
        toast.error("This pool did not publish an LP currency.");
        return;
      }
      void send(
        {
          TransactionType: "AMMWithdraw",
          Account: linked?.address,
          Asset: asset(pool.c1, pool.i1),
          Asset2: asset(pool.c2, pool.i2),
          LPTokenIn: { currency: pool.lpCurrency, issuer: pool.account, value: amountText(n) },
          Flags: TF_LP,
        },
        "Withdrawal is in your wallet.",
      );
      return;
    }
    void send(
      {
        TransactionType: "AMMWithdraw",
        Account: linked?.address,
        Asset: asset(pool.c1, pool.i1),
        Asset2: asset(pool.c2, pool.i2),
        Flags: TF_WITHDRAW_ALL,
      },
      "Full withdrawal is in your wallet.",
    );
  }

  function vote() {
    const pct = Number(feePct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 1) {
      toast.error("A pool vote is between 0% and 1%.");
      return;
    }
    void send(
      {
        TransactionType: "AMMVote",
        Account: linked?.address,
        Asset: asset(pool.c1, pool.i1),
        Asset2: asset(pool.c2, pool.i2),
        TradingFee: Math.round(pct * 1000),
      },
      "Fee vote is in your wallet.",
    );
  }

  return (
    <div className="border-t border-line bg-canvas px-3 py-3">
      <p className="text-xs text-mist">
        You hold {lp ? formatAmt(lp.balance) : "0"} LP. Swap, deposit, withdraw, and the fee vote each need your approval. No desk fee. The pool keeps its own trading fee.
      </p>
      <div className="mt-3 grid grid-cols-4 gap-1">
        {(
          [
            ["swap", "Swap"],
            ["deposit", "Deposit"],
            ["withdraw", "Withdraw"],
            ["vote", "Vote"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={cn("h-9 text-sm font-semibold", mode === id ? "bg-azure text-ink" : "bg-ice text-mist")}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "swap" ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-1">
            <button type="button" onClick={() => setPaySide(1)} className={cn("h-8 text-xs font-semibold", paySide === 1 ? "bg-azure text-ink" : "bg-ice text-mist")}>
              Pay {pool.n1}
            </button>
            <button type="button" onClick={() => setPaySide(2)} className={cn("h-8 text-xs font-semibold", paySide === 2 ? "bg-azure text-ink" : "bg-ice text-mist")}>
              Pay {pool.n2}
            </button>
          </div>
          <label className="mt-3 block text-xs text-mist">
            Send {pay.name}
            {live ? <span className="float-right">Balance {formatAmt(heldPay)}</span> : null}
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              className="num mt-1 h-11 w-full border border-line bg-paper px-3 text-base outline-none focus:border-azure"
            />
          </label>
          <div className="mt-3 border border-line bg-paper px-3 py-2 text-xs text-mist">
            <div className="flex items-center justify-between">
              <span>Receive</span>
              <span className="num text-sm font-semibold text-ink">{quote.out > 0 ? `${formatAmt(quote.out)} ${recv.name}` : "—"}</span>
            </div>
            {quote.out > 0 ? (
              <>
                <p className="mt-1">1 {recv.name} = {formatAmt(quote.rate)} {pay.name}</p>
                <p className="mt-2">Slippage tolerance {Number.isInteger(slipPct) ? slipPct : slipPct.toFixed(1)}%</p>
                <p>Minimum received {formatAmt(quote.out * slipKeep(slipPct))} {recv.name}</p>
                <p>From order book {formatAmt(bookOnly ? quote.out : 0)} {recv.name}</p>
                <p>From AMM pool {formatAmt(bookOnly ? 0 : quote.out)} {recv.name}</p>
                <p>Price impact {(quote.impact * 100).toFixed(2)}%</p>
                <p>AMM pool fee {formatAmt(quote.feePaid)} {pay.name}</p>
              </>
            ) : null}
          </div>
          <SlipControl pct={slipPct} onChange={setSlipPct} />
        </>
      ) : mode === "vote" ? (
        <label className="mt-3 block text-xs text-mist">
          Trading fee, percent (max 1)
          <input
            inputMode="decimal"
            value={feePct}
            onChange={(e) => setFeePct(e.target.value.replace(/[^0-9.]/g, ""))}
            className="num mt-1 h-11 w-full border border-line bg-paper px-3 text-base outline-none focus:border-azure"
          />
        </label>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-1">
            <button type="button" onClick={() => setBoth(true)} className={cn("h-8 text-xs font-semibold", both ? "bg-azure text-ink" : "bg-ice text-mist")}>
              {mode === "deposit" ? "Both tokens" : "LP amount"}
            </button>
            <button type="button" onClick={() => setBoth(false)} className={cn("h-8 text-xs font-semibold", !both ? "bg-azure text-ink" : "bg-ice text-mist")}>
              {mode === "deposit" ? "One token" : "Withdraw all"}
            </button>
          </div>
          {mode === "deposit" && !both ? (
            <div className="mt-2 grid grid-cols-2 gap-1">
              <button type="button" onClick={() => setSingle("1")} className={cn("h-8 text-xs font-semibold", single === "1" ? "bg-ice text-ink" : "text-mist")}>
                {pool.n1}
              </button>
              <button type="button" onClick={() => setSingle("2")} className={cn("h-8 text-xs font-semibold", single === "2" ? "bg-ice text-ink" : "text-mist")}>
                {pool.n2}
              </button>
            </div>
          ) : null}
          {(mode === "deposit" || both) && (
            <label className="mt-3 block text-xs text-mist">
              {mode === "deposit" ? (both ? `${pool.n1} amount` : "Amount") : "LP tokens"}
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="num mt-1 h-11 w-full border border-line bg-paper px-3 text-base outline-none focus:border-azure"
              />
            </label>
          )}
          {mode === "deposit" && both && Number(amount) > 0 && pool.amt1 > 0 ? (
            <p className="mt-1 text-2xs text-faint">
              Matches about {formatAmt((Number(amount) * pool.amt2) / pool.amt1)} {pool.n2}.
            </p>
          ) : null}
        </>
      )}
      <Button
        className="mt-3 w-full"
        disabled={busy}
        onClick={() => {
          if (mode === "swap") swap();
          else if (mode === "deposit") deposit();
          else if (mode === "withdraw") withdraw();
          else vote();
        }}
      >
        {busy ? "Waiting for your wallet…" : !linked ? "Connect wallet" : mode === "swap" ? "Sign swap" : mode === "deposit" ? "Sign deposit" : mode === "withdraw" ? "Sign withdrawal" : "Sign vote"}
      </Button>
    </div>
  );
}

function ammHop(account: string, currency: string, issuer: string) {
  return currency === "XRP" ? [{ account, currency: "XRP" }] : [{ account, currency, issuer }];
}

function balanceOf(
  live: boolean,
  assets: { xrp: number; lines: { currency: string; issuer: string; balance: number }[] },
  currency: string,
  issuer: string,
  xrp: number,
) {
  if (!live) return 0;
  if (currency === "XRP") return xrp;
  return assets.lines.find((line) => line.currency === currency.toUpperCase() && line.issuer === issuer)?.balance ?? 0;
}

function hasLine(
  live: boolean,
  assets: { lines: { currency: string; issuer: string }[] },
  currency: string,
  issuer: string,
) {
  if (!live) return false;
  return assets.lines.some((line) => line.currency === currency.toUpperCase() && line.issuer === issuer);
}

function asset(currency: string, issuer: string) {
  return currency === "XRP" ? { currency: "XRP" } : { currency, issuer };
}

function amountOf(currency: string, issuer: string, n: number) {
  if (currency === "XRP") return String(Math.round(n * 1_000_000));
  return { currency, issuer, value: amountText(n) };
}

function amountText(n: number) {
  const raw = n.toPrecision(12);
  const match = /^(\d+(?:\.\d+)?)e([+-]?\d+)$/i.exec(raw);
  if (!match) return raw.replace(/\.?0+$/, "");
  const digits = match[1].replace(".", "");
  const exp = Number(match[2]);
  const dot = match[1].includes(".") ? match[1].indexOf(".") : match[1].length;
  const shift = exp + dot - 1;
  if (shift >= digits.length - 1) return digits + "0".repeat(shift - (digits.length - 1));
  if (shift < 0) return `0.${"0".repeat(-shift - 1)}${digits}`;
  return `${digits.slice(0, shift + 1)}.${digits.slice(shift + 1)}`;
}

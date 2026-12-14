import { create } from "zustand";
import { persist } from "zustand/middleware";
import { pushTape, rAddress, hash } from "@/lib/market";
import { feeDueNow, orderFeeXrp } from "@/lib/fees";
import type { WalletKind, WalletSession } from "@/lib/wallets";

export const FEE = 0.000012;
export const LINE = 0.2;
export const BASE_RESERVE = 1;
export const START_XRP = 2500;

export type Order = {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  tokenAmount: number;
  escrowXrp: number;
  limitXrp: number;
  ts: number;
  awaitingFee?: boolean;
};

export type Fill = {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  tokenAmount: number;
  xrpAmount: number;
  priceXrp: number;
  mode: "market" | "limit";
  ts: number;
};

export type Holding = { amount: number; costXrp: number };

type Wallet = { address: string; xrp: number; reserve: number };

type PlaceInput = {
  symbol: string;
  side: "buy" | "sell";
  mode: "market" | "limit";
  spend: number;
  execPrice: number;
  limitXrp: number;
  marketPrice: number;
  deskFee: number;
  feeHash?: string;
};

export type PlaceResult = { ok: true; fill?: Fill } | { ok: false; error: string };

type Persisted = {
  wallet: Wallet | null;
  trust: string[];
  holdings: Record<string, Holding>;
  orders: Order[];
  fills: Fill[];
  watch: string[];
  follows: string[];
  likes: string[];
  replies: { id: string; postId: string; text: string; ts: number }[];
  blur: boolean;
  launchWatch: boolean;
  deposits: { id: string; amount: number; ts: number; label: string }[];
  linked: ({ provider: WalletKind; address: string } & WalletSession) | null;
  paidFees: string[];
};

type Desk = Persisted & {
  hydrated: boolean;
  signInOpen: boolean;
  depositOpen: boolean;
  searchOpen: boolean;
  setSignIn: (v: boolean) => void;
  setDeposit: (v: boolean) => void;
  setSearch: (v: boolean) => void;
  createWallet: () => void;
  linkWallet: (provider: WalletKind, address: string, session?: WalletSession) => void;
  signOut: () => void;
  deposit: (amount: number) => void;
  toggleWatch: (symbol: string) => void;
  toggleFollow: (handle: string) => void;
  toggleLike: (id: string) => void;
  toggleBlur: () => void;
  setLaunchWatch: (on: boolean) => void;
  addReply: (postId: string, text: string) => void;
  place: (input: PlaceInput) => PlaceResult;
  settle: (id: string, feeHash: string) => PlaceResult;
  cancel: (id: string) => void;
  match: (prices: Record<string, number>) => { symbol: string; side: "buy" | "sell"; feeXrp: number }[];
};

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function forgetXaman() {
  void import("@/lib/qr-connect")
    .then((mod) => mod.closeXamanSession({ data: {} }))
    .catch(() => undefined);
}

function ensureLine(state: Persisted, symbol: string): { ok: true; next: Persisted } | { ok: false; error: string } {
  if (state.trust.includes(symbol) || !state.wallet) return { ok: true, next: state };
  if (state.wallet.xrp < LINE) {
    return { ok: false, error: "Not enough XRP for the 0.2 XRP token approval." };
  }
  return {
    ok: true,
    next: {
      ...state,
      trust: [...state.trust, symbol],
      wallet: { ...state.wallet, xrp: state.wallet.xrp - LINE, reserve: state.wallet.reserve + LINE },
    },
  };
}

function maybeDropLine(state: Persisted, symbol: string): Persisted {
  const held = state.holdings[symbol]?.amount ?? 0;
  const working = state.orders.some((o) => o.symbol === symbol);
  if (held > 1e-8 || working || !state.trust.includes(symbol) || !state.wallet) return state;
  return {
    ...state,
    trust: state.trust.filter((s) => s !== symbol),
    wallet: { ...state.wallet, xrp: state.wallet.xrp + LINE, reserve: Math.max(BASE_RESERVE, state.wallet.reserve - LINE) },
  };
}

function addHolding(holdings: Record<string, Holding>, symbol: string, amount: number, costXrp: number) {
  const prev = holdings[symbol] ?? { amount: 0, costXrp: 0 };
  return { ...holdings, [symbol]: { amount: prev.amount + amount, costXrp: prev.costXrp + costXrp } };
}

export const useDesk = create<Desk>()(
  persist(
    (set, get) => ({
      wallet: null,
      trust: [],
      holdings: {},
      orders: [],
      fills: [],
      watch: [],
      follows: [],
      likes: [],
      replies: [],
      blur: false,
      launchWatch: false,
      deposits: [],
      linked: null,
      paidFees: [],
      hydrated: false,
      signInOpen: false,
      depositOpen: false,
      searchOpen: false,
      setSignIn: (v) => set({ signInOpen: v }),
      setDeposit: (v) => set({ depositOpen: v }),
      setSearch: (v) => set({ searchOpen: v }),
      createWallet: () => {
        if (get().wallet) return;
        const address = rAddress(hash(`azure-${Date.now()}-${Math.random()}`));
        const ts = Date.now();
        set({
          wallet: { address, xrp: START_XRP - BASE_RESERVE, reserve: BASE_RESERVE },
          trust: [],
          holdings: {},
          orders: [],
          fills: [],
          deposits: [{ id: uid(), amount: START_XRP, ts, label: "Activation" }],
          signInOpen: false,
        });
      },
      linkWallet: (provider, address, session) => {
        const cur = get();
        const linked = {
          provider,
          address,
          appId: session?.appId,
          topic: session?.topic,
        };
        if (!cur.wallet) {
          set({
            wallet: { address, xrp: 0, reserve: 0 },
            deposits: [],
            linked,
            signInOpen: false,
          });
        } else {
          set({
            wallet: { ...cur.wallet, address, xrp: 0, reserve: 0 },
            deposits: cur.deposits.filter((row) => row.label !== "Activation"),
            linked,
            signInOpen: false,
          });
        }
        if (provider !== "xaman") void forgetXaman();
      },
      signOut: () => {
        set({
          wallet: null,
          trust: [],
          holdings: {},
          orders: [],
          fills: [],
          deposits: [],
          linked: null,
          paidFees: [],
          signInOpen: false,
          depositOpen: false,
        });
        void forgetXaman();
      },
      deposit: (amount) => {
        const { wallet, deposits } = get();
        if (!wallet || !(amount > 0)) return;
        set({
          wallet: { ...wallet, xrp: wallet.xrp + amount },
          deposits: [{ id: uid(), amount, ts: Date.now(), label: "Deposit" }, ...deposits],
          depositOpen: false,
        });
      },
      toggleWatch: (symbol) => {
        const s = symbol.toUpperCase();
        const watch = get().watch;
        set({ watch: watch.includes(s) ? watch.filter((x) => x !== s) : [...watch, s] });
      },
      toggleFollow: (handle) => {
        const h = handle.toLowerCase();
        const follows = get().follows;
        set({ follows: follows.includes(h) ? follows.filter((x) => x !== h) : [...follows, h] });
      },
      toggleLike: (id) => {
        const likes = get().likes;
        set({ likes: likes.includes(id) ? likes.filter((x) => x !== id) : [...likes, id] });
      },
      toggleBlur: () => set({ blur: !get().blur }),
      setLaunchWatch: (on) => set({ launchWatch: on }),
      addReply: (postId, text) => {
        const clean = text.trim();
        if (!clean || !get().wallet) return;
        set({ replies: [{ id: uid(), postId, text: clean.slice(0, 280), ts: Date.now() }, ...get().replies] });
      },
      place: (input) => {
        const cur = get();
        if (!cur.wallet) return { ok: false, error: "Sign in to get a wallet." };
        if (!(input.spend > 0) || !Number.isFinite(input.spend)) return { ok: false, error: "Enter an amount." };
        if (input.mode === "limit" && !(input.limitXrp > 0)) return { ok: false, error: "Enter a limit price." };

        let wallet = { ...cur.wallet };
        let holdings = { ...cur.holdings };
        let trust = [...cur.trust];
        let orders = [...cur.orders];
        const fills = [...cur.fills];

        const takeFee = () => {
          if (wallet.xrp < FEE) return false;
          wallet = { ...wallet, xrp: wallet.xrp - FEE };
          return true;
        };

        const snapshot = (): Persisted => ({
          wallet,
          trust,
          holdings,
          orders,
          fills,
          watch: cur.watch,
          follows: cur.follows,
          likes: cur.likes,
          replies: cur.replies,
          blur: cur.blur,
          launchWatch: cur.launchWatch,
          deposits: cur.deposits,
          linked: cur.linked,
          paidFees: cur.paidFees,
        });

        const expectedFee = feeDueNow(input);
        if (Math.abs((input.deskFee ?? 0) - expectedFee) > 5e-7) {
          return { ok: false, error: "Desk fee does not match 0.18%, capped at 4 XRP. Buys under 5 XRP are free." };
        }
        const feeHash = input.feeHash?.toUpperCase();
        if (expectedFee > 0) {
          if (!feeHash) return { ok: false, error: "Pay the desk fee in Joey or Xaman before this trade." };
          if (cur.paidFees.includes(feeHash)) return { ok: false, error: "That desk fee was already used." };
        }
        const paidFees = feeHash && expectedFee > 0 ? [...cur.paidFees, feeHash].slice(-40) : cur.paidFees;

        if (input.side === "buy") {
          const cross = input.mode === "market" || input.limitXrp >= input.marketPrice - 1e-12;
          const px = input.execPrice;
          const tokens = input.spend / px;
          const needLine = !trust.includes(input.symbol);
          const reserveNeed = needLine ? LINE : 0;
          if (wallet.xrp < input.spend + FEE + reserveNeed + expectedFee) {
            if (needLine && wallet.xrp < LINE + FEE) {
              return { ok: false, error: "Not enough XRP for the 0.2 XRP token approval." };
            }
            return { ok: false, error: "Not enough paper XRP for this order and the desk fee." };
          }
          if (!takeFee()) return { ok: false, error: "Not enough XRP to pay the network fee." };
          wallet = { ...wallet, xrp: wallet.xrp - input.spend };

          if (!cross) {
            orders = [
              {
                id: uid(),
                symbol: input.symbol,
                side: "buy",
                tokenAmount: input.spend / input.limitXrp,
                escrowXrp: input.spend,
                limitXrp: input.limitXrp,
                ts: Date.now(),
              },
              ...orders,
            ];
            set({ wallet, orders });
            return { ok: true };
          }

          const lined = ensureLine(snapshot(), input.symbol);
          if (!lined.ok) {
            wallet = { ...wallet, xrp: wallet.xrp + input.spend + FEE };
            return lined;
          }
          wallet = lined.next.wallet!;
          trust = lined.next.trust;
          if (expectedFee > 0) wallet = { ...wallet, xrp: wallet.xrp - expectedFee };
          holdings = addHolding(holdings, input.symbol, tokens, input.spend);
          const fill: Fill = {
            id: uid(),
            symbol: input.symbol,
            side: "buy",
            tokenAmount: tokens,
            xrpAmount: input.spend,
            priceXrp: px,
            mode: input.mode,
            ts: Date.now(),
          };
          fills.unshift(fill);
          set({ wallet, trust, holdings, fills, paidFees });
          pushTape({
            id: fill.id,
            symbol: fill.symbol,
            side: "buy",
            xrp: fill.xrpAmount,
            tokenAmt: fill.tokenAmount,
            ts: fill.ts,
            who: wallet.address,
          });
          return { ok: true, fill };
        }

        const held = holdings[input.symbol]?.amount ?? 0;
        if (input.spend > held + 1e-9) {
          return { ok: false, error: "Nothing to sell beyond what's free in this wallet." };
        }
        const cross = input.mode === "market" || input.limitXrp <= input.marketPrice + 1e-12;
        const px = input.execPrice;
        const recvPreview = input.spend * px;
        if (cross && wallet.xrp + recvPreview < FEE + expectedFee) {
          return { ok: false, error: "Not enough paper XRP to cover the desk fee." };
        }
        if (!takeFee()) return { ok: false, error: "Not enough XRP to pay the network fee." };
        const prev = holdings[input.symbol] ?? { amount: 0, costXrp: 0 };
        const costOut = prev.amount > 0 ? (prev.costXrp * input.spend) / prev.amount : 0;
        holdings = {
          ...holdings,
          [input.symbol]: { amount: prev.amount - input.spend, costXrp: Math.max(0, prev.costXrp - costOut) },
        };

        if (!cross) {
          orders = [
            {
              id: uid(),
              symbol: input.symbol,
              side: "sell",
              tokenAmount: input.spend,
              escrowXrp: 0,
              limitXrp: input.limitXrp,
              ts: Date.now(),
            },
            ...orders,
          ];
          set({ wallet, holdings, orders });
          return { ok: true };
        }

        const recv = input.spend * px;
        wallet = { ...wallet, xrp: wallet.xrp + recv - expectedFee };
        let next: Persisted = { ...snapshot(), wallet, holdings, paidFees };
        next = maybeDropLine(next, input.symbol);
        const fill: Fill = {
          id: uid(),
          symbol: input.symbol,
          side: "sell",
          tokenAmount: input.spend,
          xrpAmount: recv,
          priceXrp: px,
          mode: input.mode,
          ts: Date.now(),
        };
        next.fills = [fill, ...next.fills];
        set({ wallet: next.wallet, trust: next.trust, holdings: next.holdings, fills: next.fills, paidFees: next.paidFees });
        pushTape({
          id: fill.id,
          symbol: fill.symbol,
          side: "sell",
          xrp: fill.xrpAmount,
          tokenAmt: fill.tokenAmount,
          ts: fill.ts,
          who: wallet.address,
        });
        return { ok: true, fill };
      },
      cancel: (id) => {
        const cur = get();
        const order = cur.orders.find((o) => o.id === id);
        if (!order || !cur.wallet) return;
        let wallet = { ...cur.wallet };
        let holdings = { ...cur.holdings };
        if (order.side === "buy") {
          wallet = { ...wallet, xrp: wallet.xrp + order.escrowXrp };
        } else {
          holdings = addHolding(holdings, order.symbol, order.tokenAmount, 0);
        }
        let next: Persisted = {
          ...cur,
          wallet,
          holdings,
          orders: cur.orders.filter((o) => o.id !== id),
        };
        next = maybeDropLine(next, order.symbol);
        set({ wallet: next.wallet, holdings: next.holdings, orders: next.orders, trust: next.trust });
      },
      settle: (id, feeHash) => {
        const cur = get();
        const order = cur.orders.find((o) => o.id === id && o.awaitingFee);
        if (!order || !cur.wallet) return { ok: false, error: "Nothing to settle." };
        const hash = feeHash.toUpperCase();
        if (cur.paidFees.includes(hash)) return { ok: false, error: "That desk fee was already used." };
        const fee = orderFeeXrp(order);
        let wallet = { ...cur.wallet };
        let holdings = { ...cur.holdings };
        let trust = [...cur.trust];
        if (order.side === "buy") {
          if (wallet.xrp < fee) return { ok: false, error: "Not enough paper XRP for the desk fee." };
          const draft: Persisted = { ...cur, wallet, holdings, trust };
          const lined = ensureLine(draft, order.symbol);
          if (!lined.ok) return lined;
          wallet = { ...lined.next.wallet!, xrp: lined.next.wallet!.xrp - fee };
          trust = lined.next.trust;
          holdings = addHolding(holdings, order.symbol, order.tokenAmount, order.escrowXrp);
        } else {
          const recv = order.tokenAmount * order.limitXrp;
          if (wallet.xrp + recv < fee) return { ok: false, error: "Not enough paper XRP for the desk fee." };
          wallet = { ...wallet, xrp: wallet.xrp + recv - fee };
        }
        const fill: Fill = {
          id: uid(),
          symbol: order.symbol,
          side: order.side,
          tokenAmount: order.tokenAmount,
          xrpAmount: order.side === "buy" ? order.escrowXrp : order.tokenAmount * order.limitXrp,
          priceXrp: order.limitXrp,
          mode: "limit",
          ts: Date.now(),
        };
        let next: Persisted = {
          ...cur,
          wallet,
          trust,
          holdings,
          orders: cur.orders.filter((o) => o.id !== id),
          fills: [fill, ...cur.fills],
          paidFees: [...cur.paidFees, hash].slice(-40),
        };
        next = maybeDropLine(next, order.symbol);
        set({
          wallet: next.wallet,
          trust: next.trust,
          holdings: next.holdings,
          orders: next.orders,
          fills: next.fills,
          paidFees: next.paidFees,
        });
        pushTape({
          id: fill.id,
          symbol: fill.symbol,
          side: fill.side,
          xrp: fill.xrpAmount,
          tokenAmt: fill.tokenAmount,
          ts: fill.ts,
          who: wallet.address,
        });
        return { ok: true, fill };
      },
      match: (prices) => {
        const cur = get();
        if (!cur.wallet || cur.orders.length === 0) return [];
        const due: { symbol: string; side: "buy" | "sell"; feeXrp: number }[] = [];
        let changed = false;
        const orders = cur.orders.map((order) => {
          if (order.awaitingFee) return order;
          const mkt = prices[order.symbol];
          if (mkt == null) return order;
          const hit = order.side === "buy" ? mkt <= order.limitXrp : mkt >= order.limitXrp;
          if (!hit) return order;
          changed = true;
          due.push({ symbol: order.symbol, side: order.side, feeXrp: orderFeeXrp(order) });
          return { ...order, awaitingFee: true };
        });
        if (changed) set({ orders });
        return due;
      },
    }),
    {
      name: "azure-desk",
      skipHydration: true,
      onRehydrateStorage: () => () => {
        const cur = useDesk.getState();
        const linked = cur.linked
          ? { provider: cur.linked.provider, address: cur.linked.address, appId: cur.linked.appId, topic: cur.linked.topic }
          : null;
        const mapSym = (s: string) => (s === "AZURE" ? "BLUE" : s);
        const needs =
          Boolean(cur.holdings.AZURE) ||
          cur.trust.includes("AZURE") ||
          cur.watch.includes("AZURE") ||
          cur.orders.some((o) => o.symbol === "AZURE") ||
          cur.fills.some((f) => f.symbol === "AZURE");
        if (!needs) {
          useDesk.setState({ linked });
          return;
        }
        const holdings = { ...cur.holdings };
        if (holdings.AZURE) {
          const next = holdings.BLUE;
          holdings.BLUE = next
            ? { amount: next.amount + holdings.AZURE.amount, costXrp: next.costXrp + holdings.AZURE.costXrp }
            : holdings.AZURE;
          delete holdings.AZURE;
        }
        useDesk.setState({
          holdings,
          trust: cur.trust.map(mapSym),
          watch: [...new Set(cur.watch.map(mapSym))],
          orders: cur.orders.map((o) => (o.symbol === "AZURE" ? { ...o, symbol: "BLUE" } : o)),
          fills: cur.fills.map((f) => (f.symbol === "AZURE" ? { ...f, symbol: "BLUE" } : f)),
          linked,
        });
      },
      partialize: (s) => ({
        wallet: s.wallet,
        trust: s.trust,
        holdings: s.holdings,
        orders: s.orders,
        fills: s.fills,
        watch: s.watch,
        follows: s.follows,
        likes: s.likes,
        replies: s.replies,
        blur: s.blur,
        launchWatch: s.launchWatch,
        deposits: s.deposits,
        linked: s.linked
          ? { provider: s.linked.provider, address: s.linked.address, appId: s.linked.appId, topic: s.linked.topic }
          : null,
        paidFees: s.paidFees,
      }),
    },
  ),
);

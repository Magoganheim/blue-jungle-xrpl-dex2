import type { Fill } from "@/lib/desk";
import { deskFeeXrp } from "@/lib/fees";

export type TokenPnl = {
  symbol: string;
  amount: number;
  costXrp: number;
  valueXrp: number;
  realizedXrp: number;
  unrealizedXrp: number;
  totalXrp: number;
  boughtXrp: number;
  pct: number;
};

export function pnlByToken(fills: Fill[], marks: Record<string, number>): TokenPnl[] {
  const book = new Map<string, { amount: number; cost: number; realized: number; bought: number }>();
  const ordered = [...fills].sort((a, b) => a.ts - b.ts);
  for (const fill of ordered) {
    const fee = deskFeeXrp(fill.xrpAmount, fill.side);
    const row = book.get(fill.symbol) ?? { amount: 0, cost: 0, realized: 0, bought: 0 };
    if (fill.side === "buy") {
      row.amount += fill.tokenAmount;
      row.cost += fill.xrpAmount + fee;
      row.bought += fill.xrpAmount + fee;
    } else if (row.amount > 1e-12) {
      const qty = Math.min(fill.tokenAmount, row.amount);
      const avg = row.cost / row.amount;
      const costOut = avg * qty;
      const proceeds = fill.tokenAmount > 0 ? (fill.xrpAmount - fee) * (qty / fill.tokenAmount) : 0;
      row.realized += proceeds - costOut;
      row.amount -= qty;
      row.cost = Math.max(0, row.cost - costOut);
      if (row.amount < 1e-8) {
        row.amount = 0;
        row.cost = 0;
      }
    }
    book.set(fill.symbol, row);
  }

  const rows: TokenPnl[] = [];
  for (const [symbol, row] of book) {
    const valueXrp = row.amount * (marks[symbol] ?? 0);
    const unrealizedXrp = row.amount > 1e-8 ? valueXrp - row.cost : 0;
    const totalXrp = row.realized + unrealizedXrp;
    if (row.bought <= 0 && Math.abs(totalXrp) < 1e-9) continue;
    rows.push({
      symbol,
      amount: row.amount,
      costXrp: row.cost,
      valueXrp,
      realizedXrp: row.realized,
      unrealizedXrp,
      totalXrp,
      boughtXrp: row.bought,
      pct: row.bought > 0 ? (totalXrp / row.bought) * 100 : 0,
    });
  }
  return rows.sort((a, b) => Math.abs(b.totalXrp) - Math.abs(a.totalXrp));
}

export function sumPnl(rows: TokenPnl[]) {
  const realizedXrp = rows.reduce((s, r) => s + r.realizedXrp, 0);
  const unrealizedXrp = rows.reduce((s, r) => s + r.unrealizedXrp, 0);
  const totalXrp = realizedXrp + unrealizedXrp;
  const boughtXrp = rows.reduce((s, r) => s + r.boughtXrp, 0);
  return {
    realizedXrp,
    unrealizedXrp,
    totalXrp,
    boughtXrp,
    pct: boughtXrp > 0 ? (totalXrp / boughtXrp) * 100 : 0,
  };
}

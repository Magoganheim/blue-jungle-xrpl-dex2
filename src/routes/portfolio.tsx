import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { DeskShell } from "@/components/jungle/shell";
import { formatXrp } from "@/lib/jungle/format";
import { useWalletDialog, useWalletStore } from "@/lib/jungle/wallet-store";

export const Route = createFileRoute("/portfolio")({
  component: Portfolio,
});

type Line = { currency: string; balance: string; issuer: string };

function Portfolio() {
  const address = useWalletStore((state) => state.address);
  const provider = useWalletStore((state) => state.provider);
  const setOpen = useWalletDialog((state) => state.setOpen);
  const [xrp, setXrp] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!address) return;
    let stop = false;
    setReading(true);
    const socket = new WebSocket("wss://xrplcluster.com");
    socket.onopen = () => {
      socket.send(JSON.stringify({ id: 1, command: "account_info", account: address, ledger_index: "validated" }));
      socket.send(JSON.stringify({ id: 2, command: "account_lines", account: address, ledger_index: "validated" }));
    };
    socket.onmessage = (event) => {
      if (stop) return;
      const body = JSON.parse(String(event.data)) as {
        id?: number;
        result?: { account_data?: { Balance?: string }; lines?: { currency?: string; balance?: string; account?: string }[] };
      };
      if (body.id === 1 && body.result?.account_data?.Balance) setXrp(Number(body.result.account_data.Balance) / 1_000_000);
      if (body.id === 2) {
        setLines(
          (body.result?.lines ?? [])
            .filter((line) => line.currency && line.balance && Number(line.balance) !== 0)
            .map((line) => ({ currency: line.currency ?? "", balance: line.balance ?? "", issuer: line.account ?? "" })),
        );
        setReading(false);
        socket.close();
      }
    };
    socket.onerror = () => setReading(false);
    return () => {
      stop = true;
      socket.close();
    };
  }, [address]);

  return (
    <DeskShell>
      <div className="mx-auto max-w-3xl px-3 py-5 sm:px-4">
        {!address ? (
          <div className="border border-line bg-paper px-4 py-10 text-center">
            <p className="font-semibold">Sign in to get a wallet</p>
            <p className="mt-1 text-sm text-mist">Your XRP, trust lines and working orders show up here.</p>
            <button type="button" onClick={() => setOpen(true)} className="mt-4 h-11 bg-azure px-4 text-sm font-semibold text-ink">
              Sign in
            </button>
          </div>
        ) : (
          <>
            <p className="text-xs font-semibold tracking-brand text-azure">PORTFOLIO</p>
            <h1 className="mt-1 text-2xl font-semibold">Wallet value</h1>
            <p className="mt-1 text-sm text-mist">
              {provider} · <span className="num">{address}</span>
            </p>
            <p className="num mt-4 text-3xl font-semibold">{xrp == null ? "…" : `${formatXrp(xrp)} XRP`}</p>
            <p className="mt-1 text-sm text-mist">XRP and project tokens held by the connected wallet. Balances refresh from the ledger.</p>
            <section className="mt-4 border border-line bg-paper">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Wallet</h2>
              {reading && lines.length === 0 ? <p className="px-4 py-6 text-sm text-mist">Loading wallet…</p> : null}
              {!reading && lines.length === 0 ? (
                <p className="px-4 py-6 text-sm text-mist">No tokens held. A buy sets the trust line for you.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {lines.map((line) => (
                    <li key={`${line.currency}:${line.issuer}`} className="px-4 py-3">
                      <p className="font-semibold">{line.currency}</p>
                      <p className="num text-sm text-mist">{line.balance}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </DeskShell>
  );
}

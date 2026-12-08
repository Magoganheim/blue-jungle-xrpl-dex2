import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DeskShell } from "@/components/jungle/shell";
import { TokenLogo } from "@/components/jungle/token-logo";
import { TradeTicket } from "@/components/jungle/trade-ticket";
import { getToken } from "@/lib/jungle/desk";
import { useNow } from "@/components/jungle/use-now";
import { changeTone, formatAge, formatLaunchDate, formatPct, formatXrp, shortAddress } from "@/lib/jungle/format";
import { sanitizeHttpUrl } from "@/lib/jungle/urls";

export const Route = createFileRoute("/token/$md5")({
  loader: ({ params }) => getToken({ data: { md5: params.md5 } }),
  component: TokenPage,
});

function AgeStat({ issuedAt, now }: { issuedAt: number | null; now: number }) {
  const age = formatAge(issuedAt, now);
  const launched = formatLaunchDate(issuedAt);
  return (
    <div
      className="rounded-desk border border-border bg-surface px-3 py-3"
      title={launched ?? undefined}
    >
      <div className="text-xs tracking-wide text-muted uppercase">Age</div>
      <div className="mt-1 text-lg tabular-nums" aria-label={launched ? `${age}. ${launched}` : age}>
        {age}
      </div>
      {launched ? <p className="mt-1 text-sm text-muted">{launched}</p> : null}
    </div>
  );
}

function Stat({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return (
    <div className="rounded-desk border border-border bg-surface px-3 py-3">
      <div className="text-xs tracking-wide text-muted uppercase">{label}</div>
      <div className={prominent ? "mt-1 text-2xl font-medium text-brass tabular-nums" : "mt-1 text-lg tabular-nums"}>
        {value}
      </div>
    </div>
  );
}

function TokenPage() {
  const params = Route.useParams();
  const initial = Route.useLoaderData();
  const query = useQuery({
    queryKey: ["token", params.md5],
    queryFn: () => getToken({ data: { md5: params.md5 } }),
    initialData: initial,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const token = query.data?.token;
  const now = useNow();

  return (
    <DeskShell>
      <Link to="/" className="inline-flex min-h-11 items-center text-sm text-muted hover:text-fg">
        Markets
      </Link>
      {!token ? (
        <p className="mt-6 text-sm text-muted">
          {query.data?.error ? "Market data is temporarily unavailable." : "That token is not on the live mainnet list."}
        </p>
      ) : (
        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <article>
            <div className="flex items-center gap-3">
              <TokenLogo md5={token.md5} ticker={token.ticker} issuer={token.issuer} currency={token.currency} />
              <div className="min-w-0">
                <h1 className="font-display text-4xl leading-none">{token.name}</h1>
                <p className="mt-1 truncate text-sm text-muted">
                  {token.ticker}
                  <span className="px-1">·</span>
                  {shortAddress(token.issuer)}
                  {token.verified ? <span className="text-brass"> · Verified</span> : null}
                </p>
              </div>
            </div>
            <p className="mt-5 font-display text-5xl leading-none tabular-nums">{formatXrp(token.priceXrp)}</p>
            <p className="mt-1 text-sm text-muted">
              XRP
              <span className={`ml-2 tabular-nums ${changeTone(token.change24hPct)}`}>{formatPct(token.change24hPct)}</span>
              {token.high24h != null && token.low24h != null ? (
                <span className="ml-2 tabular-nums">
                  24h {formatXrp(token.low24h)} – {formatXrp(token.high24h)}
                </span>
              ) : null}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Stat label="Market cap" value={`${formatXrp(token.marketcapXrp)} XRP`} prominent />
              <Stat label="Liquidity" value={`${formatXrp(token.liquidityXrp)} XRP`} />
              <Stat label="Volume" value={`${formatXrp(token.volumeXrp)} XRP`} />
              <AgeStat issuedAt={token.issuedAt} now={now} />
            </div>
            <p className="mt-3 break-all text-sm text-muted">
              Issuer {token.issuer}
              <button
                type="button"
                className="ml-2 min-h-11 text-brass"
                onClick={() => void navigator.clipboard.writeText(token.issuer)}
              >
                Copy
              </button>
            </p>
            {token.description ? (
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-fg">{token.description}</p>
            ) : (
              <p className="mt-4 text-sm text-muted">No description published for this token.</p>
            )}
            {token.links.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2">
                {token.links.map((link) => {
                  const href = sanitizeHttpUrl(link.href);
                  if (!href) return null;
                  return (
                    <li key={href}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center rounded-desk border border-border px-3 text-sm text-brass"
                      >
                        {link.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <p className="mt-6 text-sm text-muted">
              <a href="https://xrpl.to" target="_blank" rel="noopener noreferrer" className="text-brass">
                Data by xrpl.to
              </a>
            </p>
          </article>
          <TradeTicket token={token} />
        </div>
      )}
    </DeskShell>
  );
}

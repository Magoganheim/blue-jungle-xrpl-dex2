export const FILTERS = [
  "trending",
  "new",
  "majors",
  "verified",
  "mainnet",
  "pools",
  "all",
] as const;

export type FilterId = (typeof FILTERS)[number];

export type MarketToken = {
  md5: string;
  issuer: string;
  currency: string;
  pairKey: string;
  ticker: string;
  name: string;
  priceXrp: number;
  change24hPct: number;
  marketcapXrp: number;
  liquidityXrp: number;
  volumeXrp: number | null;
  ageMs: number | null;
  issuedAt: number | null;
  verified: boolean;
  hasPool: boolean;
  kyc: boolean;
  trendingScore: number;
};

export type TokenLink = { label: string; href: string };

export type TokenDetail = MarketToken & {
  description: string;
  links: TokenLink[];
  high24h: number | null;
  low24h: number | null;
};

export type MarketsPayload = {
  tokens: MarketToken[];
  launch: MarketToken[];
  stale: boolean;
  error: boolean;
  fetchedAt: number;
};

export type TokenPayload = {
  token: TokenDetail | null;
  error: boolean;
};

export type TradeSide = "buy" | "sell";
export type AmountMode = "token" | "xrp";
export type OrderType = "market" | "limit";
export type SignStep = "fee" | "trust" | "offer";

export type TradeSummary = {
  side: TradeSide;
  orderType: OrderType;
  amountMode: AmountMode;
  ticker: string;
  md5: string;
  tokenValue: string;
  xrp: string;
  feeXrp: string;
  priceUsed: string;
  steps: SignStep[];
};

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type PreparedTrade = {
  summary: TradeSummary;
  trust: { [key: string]: JsonValue } | null;
  fee: { [key: string]: JsonValue } | null;
  offer: { [key: string]: JsonValue };
};

export type DeskConfig = {
  walletConnectProjectId: string | null;
  xamanConfigured: boolean;
  tradingConfigured: boolean;
  deskFeeAddress: string | null;
};

export type XamanPrompt = {
  needed: boolean;
  uuid?: string;
  qrPng?: string | null;
  nextUrl?: string | null;
  summary?: TradeSummary;
};

export type XamanPoll = {
  status: "pending" | "signed" | "rejected";
  address?: string;
  txid?: string;
};

export type WalletProviderId = "xaman" | "joey" | "gemwallet" | "crossmark";

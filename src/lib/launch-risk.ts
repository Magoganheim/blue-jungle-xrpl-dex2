import { toast } from "sonner";
import { noteLocal, screenIssuer } from "@/lib/banana";
import { allTokens, marketStore, type TokenMeta } from "@/lib/market";

const seen = new Set<string>();
let started = false;
let armed = false;
let primed = false;

export function armLaunchNotify(on: boolean) {
  ensure();
  armed = on;
  if (!on) {
    primed = false;
    return;
  }
  primed = false;
  prime();
}

function ensure() {
  if (started || typeof window === "undefined") return;
  started = true;
  paintRotten();
  marketStore.subscribe(() => {
    paintRotten();
    if (!armed) return;
    if (!primed) {
      prime();
      return;
    }
    for (const token of allTokens()) {
      if (!token.live) continue;
      const id = pairKey(token);
      if (seen.has(id)) continue;
      seen.add(id);
      if (!(token.ageHours >= 0) || token.ageHours >= 24) continue;
      toast(`${token.symbol} just launched`, {
        description: "It's on Launch watch. Open it if you want to buy. Nothing is bought for you.",
      });
      screenIssuer(token.issuer);
    }
  });
}

function prime() {
  const live = allTokens().filter((token) => token.live);
  if (!live.length) return;
  for (const token of live) seen.add(pairKey(token));
  primed = true;
}

function pairKey(token: TokenMeta) {
  return token.currency ? `${token.currency}:${token.issuer}` : token.symbol;
}

function paintRotten() {
  for (const token of allTokens()) {
    if (!token.rottenLinks?.length) continue;
    noteLocal(token.issuer, {
      flagged: true,
      reasons: ["This wallet issued several tokens that each have almost no supply left."],
      links: token.rottenLinks,
    });
  }
}

export function bootLaunchRisk() {
  ensure();
}

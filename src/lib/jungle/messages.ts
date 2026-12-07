/** Closed set of client-visible failures. Never forward upstream or wallet text. */
export const DESK_MESSAGES = {
  generic: "Unable to complete that request.",
  unavailable: "Market data is temporarily unavailable.",
  amount: "That amount is not valid.",
  wallet: "Connect a mainnet wallet to trade.",
  unconfigured: "Trading is not available right now.",
  rejected: "The signature was not completed.",
} as const;

const KNOWN = new Set<string>(Object.values(DESK_MESSAGES));

export class DeskError extends Error {
  constructor(message: string = DESK_MESSAGES.generic) {
    super(KNOWN.has(message) ? message : DESK_MESSAGES.generic);
    this.name = "DeskError";
  }
}

export function publicError(err: unknown): string {
  if (err instanceof Error && KNOWN.has(err.message)) return err.message;
  return DESK_MESSAGES.generic;
}

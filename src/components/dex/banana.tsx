import { useState } from "react";
import { Modal } from "@/components/dex/bits";
import { useBanana } from "@/lib/banana";
import { shortAddr } from "@/lib/format";

const JEET = "Jeet Detected, would you trust a cobra chicken?";

export function BananaMark({ issuer }: { issuer: string }) {
  const report = useBanana(issuer);
  const [open, setOpen] = useState(false);
  if (!report?.flagged) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="shrink-0" aria-label={JEET} title={JEET}>
        <img src="/cobra-chicken.png" alt="" className="size-9 rounded-sm border border-line bg-ice object-contain" />
      </button>
      <Modal open={open} title={JEET} onClose={() => setOpen(false)}>
        <img src="/cobra-chicken.png" alt="" className="h-44 w-full object-cover object-top" />
        <p className="mt-3 text-sm font-semibold text-ink">{JEET}</p>
        <ul className="mt-3 space-y-2 text-sm text-mist">
          {report.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {report.links.length > 0 && (
          <ul className="mt-4 divide-y divide-line border border-line">
            {report.links.map((link) => (
              <li key={link.currency} className="px-3 py-2 text-sm">
                <span className="font-semibold text-ink">{link.code}</span>
                <span className="num block text-xs text-faint">{shortAddr(link.issuer)}</span>
                <span className="block text-xs text-mist">{link.why}</span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}
import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-6 py-16 text-fg">
      <section className="w-full max-w-md rounded-xl border border-border bg-surface px-8 py-10">
        <ShieldCheck className="size-8 text-accent" strokeWidth={1.75} aria-hidden="true" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">
          The trade screen cannot be framed
        </h1>
        <p className="mt-3 text-base leading-relaxed text-muted">
          Other sites cannot hide it in a frame and trick a signature. Joey and
          this preview can still show it.
        </p>
      </section>
    </main>
  );
}

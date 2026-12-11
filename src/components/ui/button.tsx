import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "solid" | "ghost" | "line";
};

export function Button({ className, variant = "solid", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-desk px-4 text-sm font-medium motion-safe:transition-colors motion-safe:duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "solid" && "bg-brass text-bg hover:bg-brass/90",
        variant === "ghost" && "bg-transparent text-fg hover:bg-raised",
        variant === "line" && "border border-border bg-surface text-fg hover:border-brass",
        className,
      )}
      {...props}
    />
  );
}

import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="8" fill="#12295c" />
      <path d="M17.5 5 9 18h6l-1.5 9L23 13.5h-6.2L17.5 5Z" fill="#f5a524" />
    </svg>
  );
}

export function Logo({ className, inverted = false, href = "/" }: { className?: string; inverted?: boolean; href?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5 font-semibold tracking-tight", className)} aria-label="HandwerkAI Startseite">
      <LogoMark />
      <span className={cn("text-lg", inverted ? "text-white" : "text-navy-900")}>
        Handwerk<span className="text-highlight">AI</span>
      </span>
    </Link>
  );
}

import { Globe, Mail, MessageCircle, PenLine, Phone } from "lucide-react";
import { SOURCE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

const STYLE: Record<string, { icon: typeof Mail; className: string }> = {
  widget: { icon: Globe, className: "bg-blue-100 text-blue-900" },
  phone: { icon: Phone, className: "bg-amber-100 text-amber-900" },
  whatsapp: { icon: MessageCircle, className: "bg-emerald-100 text-emerald-900" },
  email: { icon: Mail, className: "bg-violet-100 text-violet-900" },
};

/** Kanal einer Anfrage auf einen Blick (Vorführmodus). */
export function SourceBadge({ source }: { source: string }) {
  const s = STYLE[source] ?? { icon: PenLine, className: "bg-muted text-foreground" };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.className)}>
      <s.icon className="size-3" aria-hidden /> {SOURCE_LABEL[source] ?? source}
    </span>
  );
}

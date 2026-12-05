import { Badge } from "@/components/ui/badge";
import { APPOINTMENT_STATUS, CONVERSATION_STATUS, LEAD_STATUS } from "@/lib/format";

export function LeadStatusBadge({ status }: { status: string }) {
  const s = LEAD_STATUS[status as keyof typeof LEAD_STATUS] ?? { label: status, variant: "default" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}
export function AppointmentStatusBadge({ status }: { status: string }) {
  const s = APPOINTMENT_STATUS[status as keyof typeof APPOINTMENT_STATUS] ?? { label: status, variant: "default" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}
export function ConversationStatusBadge({ status }: { status: string }) {
  const s = CONVERSATION_STATUS[status as keyof typeof CONVERSATION_STATUS] ?? { label: status, variant: "default" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

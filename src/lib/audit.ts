import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { createServiceClient } from "@/lib/supabase/service";

/** Protokolliert eine sicherheits- oder geschäftsrelevante Aktion des angemeldeten Nutzers (RLS-geprüft). */
export async function logActivity(
  supabase: SupabaseClient<Database>,
  params: { businessId: string; actorId: string; action: string; entityType?: string; entityId?: string; metadata?: Json },
) {
  await supabase.from("activity_logs").insert({
    business_id: params.businessId,
    actor_id: params.actorId,
    actor_type: "user",
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    metadata: params.metadata ?? {},
  });
}

/** Systemseitige Protokolle (Widget, Webhooks, Admin) über die Service-Role. */
export async function logSystemActivity(params: {
  businessId?: string | null;
  actorId?: string | null;
  actorType: "assistant" | "system" | "admin" | "customer";
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Json;
}) {
  await createServiceClient().from("activity_logs").insert({
    business_id: params.businessId ?? null,
    actor_id: params.actorId ?? null,
    actor_type: params.actorType,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    metadata: params.metadata ?? {},
  });
}

/** Fehlerprotokoll ohne personenbezogene Inhalte. */
export async function logError(source: string, error: unknown, context: Record<string, Json> = {}, businessId?: string) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[${source}]`, message);
  try {
    await createServiceClient()
      .from("error_logs")
      .insert({ source, message: message.slice(0, 2000), context, business_id: businessId ?? null });
  } catch {
    // Protokollierung darf den eigentlichen Ablauf nie unterbrechen.
  }
}

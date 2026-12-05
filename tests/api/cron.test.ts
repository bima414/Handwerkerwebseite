import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  process.env.CRON_SECRET = "test-cron-secret-0123456789";
});

import { NextRequest } from "next/server";
import { adminClient, createTenant, deleteTenant, type TestTenant } from "../helpers/supabase";
import { GET } from "@/app/api/cron/cleanup/route";

let a: TestTenant;
beforeAll(async () => {
  a = await createTenant("cron");
});
afterAll(async () => deleteTenant(a));

const call = (auth?: string) => GET(new NextRequest("http://localhost:3000/api/cron/cleanup", { headers: auth ? { authorization: auth } : {} }));

describe("Cron-Bereinigung", () => {
  it("verweigert ohne oder mit falschem Token", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer falsch")).status).toBe(401);
  });

  it("löscht nur Chats außerhalb der Aufbewahrungsfrist; Anfragen bleiben", async () => {
    const admin = adminClient();
    await admin.from("business_settings").update({ data_retention_days: 30 }).eq("business_id", a.businessId);
    const old = new Date(Date.now() - 40 * 86400_000).toISOString();
    const { data: oldConv } = await admin.from("conversations").insert({ business_id: a.businessId, channel: "widget", last_message_at: old }).select("id").single();
    const { data: newConv } = await admin.from("conversations").insert({ business_id: a.businessId, channel: "widget" }).select("id").single();
    const { data: lead } = await admin.from("leads").insert({ business_id: a.businessId, customer_name: "Max", concern: "Steckdose", conversation_id: oldConv!.id }).select("id").single();

    const res = await call("Bearer test-cron-secret-0123456789");
    expect(res.status).toBe(200);
    const { data: remaining } = await admin.from("conversations").select("id").eq("business_id", a.businessId);
    expect(remaining?.map((c) => c.id)).toEqual([newConv!.id]);
    const { data: leadRow } = await admin.from("leads").select("id, conversation_id").eq("id", lead!.id).single();
    expect(leadRow?.conversation_id).toBeNull();
  });
});

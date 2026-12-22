/**
 * Katalogprüfung: Die Mandantentrennung hängt nicht davon ab, dass jemand bei einer neuen Tabelle an RLS denkt.
 * Liest den Postgres-Katalog direkt und schlägt fehl, sobald eine Tabelle ohne (FORCE) RLS, mit Rechten für anon
 * oder mit RLS-umgehenden Rechten für authenticated auftaucht.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { TENANT_TABLES } from "./tenant-tables";

const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
let db: Client;

beforeAll(async () => {
  db = new Client({ connectionString: DB_URL });
  await db.connect();
});
afterAll(async () => {
  await db.end();
});

async function rows<T>(sql: string): Promise<T[]> {
  return (await db.query(sql)).rows as T[];
}

describe("RLS-Katalog", () => {
  it("jede Tabelle in public und private hat RLS und FORCE RLS", async () => {
    const missing = await rows<{ table: string; rls: boolean; force: boolean }>(`
      select n.nspname || '.' || c.relname as table, c.relrowsecurity as rls, c.relforcerowsecurity as force
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
        and not (c.relrowsecurity and c.relforcerowsecurity)
      order by 1`);
    expect(missing).toEqual([]);
  });

  it("die API-Rollen sind weder Superuser noch umgehen sie RLS", async () => {
    const roles = await rows<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>(`
      select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('anon', 'authenticated') order by 1`);
    expect(roles).toEqual([
      { rolname: "anon", rolsuper: false, rolbypassrls: false },
      { rolname: "authenticated", rolsuper: false, rolbypassrls: false },
    ]);
  });

  it("anon hat nur Lesezugriff auf die Tarife", async () => {
    const grants = await rows<{ table_name: string; privilege_type: string }>(`
      select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'anon' and table_schema in ('public', 'private') order by 1, 2`);
    expect(grants).toEqual([{ table_name: "plans", privilege_type: "SELECT" }]);
  });

  it("authenticated hat kein TRUNCATE, TRIGGER oder REFERENCES (TRUNCATE ignoriert RLS)", async () => {
    const grants = await rows<{ table_name: string; privilege_type: string }>(`
      select table_name, privilege_type from information_schema.role_table_grants
      where grantee in ('anon', 'authenticated') and table_schema in ('public', 'private')
        and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES') order by 1, 2`);
    expect(grants).toEqual([]);
  });

  it("neue Tabellen erhalten diese Rechte auch künftig nicht (Default Privileges)", async () => {
    await db.query("begin");
    try {
      await db.query("create table public.zz_default_priv_probe (id int)");
      const grants = await rows<{ grantee: string; privilege_type: string }>(`
        select grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'zz_default_priv_probe'
          and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')`);
      expect(grants).toEqual([]);
    } finally {
      await db.query("rollback");
    }
  });

  it("es gibt keine Views in public, die RLS mit den Rechten des Eigentümers umgehen", async () => {
    const views = await rows<{ viewname: string }>(`
      select c.relname as viewname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('v', 'm')
        and not coalesce(c.reloptions @> array['security_invoker=true'], false)`);
    expect(views).toEqual([]);
  });

  it("SECURITY-DEFINER-Funktionen haben einen festen search_path", async () => {
    const fns = await rows<{ fn: string }>(`
      select n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not coalesce(p.proconfig::text[] @> array['search_path=""'], false)`);
    expect(fns).toEqual([]);
  });

  it("über die API aufrufbare SECURITY-DEFINER-Funktionen sind genau die erwarteten", async () => {
    const fns = await rows<{ fn: string; anon: boolean; authenticated: boolean }>(`
      select p.proname as fn,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as authenticated
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef order by 1`);
    expect(fns).toEqual([
      { fn: "admin_create_business", anon: false, authenticated: false },
      { fn: "admin_create_demo_business", anon: false, authenticated: false },
      { fn: "approve_business", anon: false, authenticated: false },
      { fn: "business_duplicates", anon: false, authenticated: false },
      { fn: "create_business", anon: false, authenticated: true },
      { fn: "create_owner_invite", anon: false, authenticated: false },
      { fn: "owner_invite_status", anon: false, authenticated: false },
      { fn: "purge_expired_conversations", anon: false, authenticated: false },
      { fn: "rate_limit_hit", anon: false, authenticated: false },
      { fn: "redeem_owner_invite", anon: false, authenticated: false },
      { fn: "reset_demo_business", anon: false, authenticated: false },
      { fn: "start_trial", anon: false, authenticated: false },
    ]);
  });

  it("Widget-Funktionen sind nur für service_role ausführbar, nicht über anon oder eingeloggte Nutzer", async () => {
    const fns = await rows<{ fn: string; anon: boolean; authenticated: boolean; service: boolean; definer: boolean }>(`
      select p.oid::regprocedure::text as fn,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
             has_function_privilege('service_role', p.oid, 'execute') as service,
             p.prosecdef as definer
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.proname like 'widget\\_%'`);
    expect(fns.length).toBeGreaterThanOrEqual(16);
    expect(fns.filter((f) => f.anon || f.authenticated || !f.service || f.definer)).toEqual([]);
  });

  it("Telefon- und WhatsApp-Funktionen sind nur für service_role ausführbar", async () => {
    const fns = await rows<{ fn: string; anon: boolean; authenticated: boolean; service: boolean; definer: boolean }>(`
      select p.oid::regprocedure::text as fn,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
             has_function_privilege('service_role', p.oid, 'execute') as service,
             p.prosecdef as definer
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'channel\\_%'`);
    expect(fns.length).toBe(4);
    expect(fns.filter((f) => f.anon || f.authenticated || !f.service || f.definer)).toEqual([]);
  });

  it("channel_numbers: Betriebe dürfen nur lesen, channel_events gar nicht", async () => {
    const grants = await rows<{ table_name: string; privilege_type: string }>(`
      select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'authenticated' and table_schema = 'public' and table_name in ('channel_numbers', 'channel_events') order by 1, 2`);
    expect(grants).toEqual([{ table_name: "channel_numbers", privilege_type: "SELECT" }]);
  });

  it("der MFA-Hook ist nur für Supabase Auth ausführbar", async () => {
    const [row] = await rows<{ anon: boolean; authenticated: boolean; auth_admin: boolean }>(`
      select has_function_privilege('anon', 'public.hook_mfa_verification_attempt(jsonb)', 'execute') as anon,
             has_function_privilege('authenticated', 'public.hook_mfa_verification_attempt(jsonb)', 'execute') as authenticated,
             has_function_privilege('supabase_auth_admin', 'public.hook_mfa_verification_attempt(jsonb)', 'execute') as auth_admin`);
    expect(row).toEqual({ anon: false, authenticated: false, auth_admin: true });
  });

  it("jede Tabelle mit business_id ist in der Liste der Mandantentabellen (und damit im Trennungstest)", async () => {
    const tables = await rows<{ table_name: string }>(`
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'business_id' order by 1`);
    expect(tables.map((t) => t.table_name)).toEqual([...TENANT_TABLES].sort());
  });

  it("jeder Nutzer-Verweis in einer Mandantentabelle ist durch den Mitglieds-Trigger geschützt", async () => {
    // Fremdschlüssel auf public.users verraten sonst, ob eine UUID existiert (siehe member-refs.test.ts).
    const fks = await rows<{ ref: string }>(`
      select c.conrelid::regclass::text || '.' || a.attname as ref
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.contype = 'f' and c.confrelid = 'public.users'::regclass
        and c.conrelid <> 'public.business_members'::regclass
      order by 1`);
    const guarded = await rows<{ ref: string }>(`
      select t.tgrelid::regclass::text || '.' || arg as ref
      from pg_trigger t
      cross join lateral unnest(string_to_array(rtrim(encode(t.tgargs, 'escape'), '\\000'), '\\000')) arg
      where t.tgfoid = 'private.enforce_member_refs'::regproc
      order by 1`);
    expect(fks.length).toBeGreaterThan(0);
    expect(guarded.map((g) => g.ref)).toEqual(fks.map((f) => f.ref));
  });
});

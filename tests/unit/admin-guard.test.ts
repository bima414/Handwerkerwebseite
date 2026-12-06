/**
 * Zweite Verteidigungslinie hinter dem Proxy: Jede Admin-Seite, das Admin-Layout und jede Admin-Server-Action
 * ruft requireAdmin() auf (Plattform-Admin UND aal2).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ADMIN = path.resolve(import.meta.dirname, "../../src/app/admin");
const files = (function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const full = path.join(dir, n);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
})(ADMIN);

describe("Admin-Bereich", () => {
  it("jede Seite und das Layout rufen requireAdmin() auf", () => {
    const pages = files.filter((f) => /(page|layout)\.tsx$/.test(f));
    expect(pages.length).toBeGreaterThanOrEqual(7);
    expect(pages.filter((f) => !/await requireAdmin\(\)/.test(readFileSync(f, "utf8"))).map((f) => path.relative(ADMIN, f))).toEqual([]);
  });

  it("jede exportierte Server Action beginnt mit requireAdmin()", () => {
    const src = readFileSync(path.join(ADMIN, "actions.ts"), "utf8");
    const actions = [...src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{\n\s*(.+)\n/g)];
    expect(actions.length).toBeGreaterThanOrEqual(5);
    expect(actions.filter(([, , first]) => !/await requireAdmin\(\)/.test(first)).map(([, name]) => name)).toEqual([]);
  });

  it("der Proxy deckt /admin und alle Unterpfade ab", () => {
    const proxy = readFileSync(path.resolve(import.meta.dirname, "../../src/proxy.ts"), "utf8");
    const matcher = proxy.match(/matcher: \["([^"]+)"\]/)?.[1];
    expect(matcher).toBeDefined();
    const re = new RegExp(`^${matcher}$`);
    for (const p of ["/admin", "/admin/betriebe", "/admin/betriebe/123", "/admin/tarife"]) expect(re.test(p), p).toBe(true);
  });
});

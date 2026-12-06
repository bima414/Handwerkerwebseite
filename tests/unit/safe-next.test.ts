import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext (Open-Redirect-Schutz)", () => {
  it.each(["/admin", "/dashboard/anfragen?status=neu", "/mfa?next=%2Fadmin"])("erlaubt den App-Pfad %s", (p) => {
    expect(safeNext(p)).toBe(p);
  });

  it.each([
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/ /evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "admin",
    "",
  ])("lehnt %j ab", (p) => {
    expect(safeNext(p, "/fallback")).toBe("/fallback");
  });

  it("Tab-Trick: was der Browser daraus macht, wäre ein fremder Host", () => {
    expect(new URL("/\t/evil.example", "https://app.example").host).toBe("evil.example");
    expect(safeNext("/\t/evil.example", "/x")).toBe("/x");
  });
});

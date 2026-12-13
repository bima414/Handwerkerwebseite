/**
 * Schalter ADMIN_MFA_REQUIRED: Standard ist MFA-Pflicht; abschaltbar nur außerhalb der Produktion.
 */
import { describe, expect, it } from "vitest";
import { isAdminMfaRequired } from "@/lib/auth/admin-access";

describe("isAdminMfaRequired", () => {
  it("verlangt MFA, wenn die Variable fehlt", () => {
    expect(isAdminMfaRequired({})).toBe(true);
    expect(isAdminMfaRequired({ VERCEL_ENV: "preview" })).toBe(true);
  });

  it("verlangt MFA bei jedem anderen Wert als false", () => {
    for (const v of ["true", "", "0", "no", "aus"]) expect(isAdminMfaRequired({ ADMIN_MFA_REQUIRED: v }), v).toBe(true);
  });

  it("schaltet MFA auf Staging und lokal mit false ab", () => {
    expect(isAdminMfaRequired({ ADMIN_MFA_REQUIRED: "false", VERCEL_ENV: "preview" })).toBe(false);
    expect(isAdminMfaRequired({ ADMIN_MFA_REQUIRED: " FALSE " })).toBe(false);
  });

  it("verlangt MFA in Produktion immer, auch mit false", () => {
    expect(isAdminMfaRequired({ ADMIN_MFA_REQUIRED: "false", VERCEL_ENV: "production" })).toBe(true);
  });
});

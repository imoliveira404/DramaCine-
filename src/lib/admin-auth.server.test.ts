import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionValue,
  hasAdminSession,
  isAdminPasswordValid,
} from "./admin-auth.server";

const originalPassword = process.env["ADMIN_PASSWORD"];
const originalSessionSecret = process.env["ADMIN_SESSION_SECRET"];

beforeEach(() => {
  process.env["ADMIN_PASSWORD"] = "test-admin-password";
  process.env["ADMIN_SESSION_SECRET"] = "s".repeat(43);
});

afterEach(() => {
  if (originalPassword === undefined) delete process.env["ADMIN_PASSWORD"];
  else process.env["ADMIN_PASSWORD"] = originalPassword;
  if (originalSessionSecret === undefined) delete process.env["ADMIN_SESSION_SECRET"];
  else process.env["ADMIN_SESSION_SECRET"] = originalSessionSecret;
});

describe("admin authentication", () => {
  it("accepts only the configured password", () => {
    expect(isAdminPasswordValid("test-admin-password")).toBe(true);
    expect(isAdminPasswordValid("wrong-password")).toBe(false);
  });

  it("accepts a signed, unexpired admin session cookie", async () => {
    const value = await createAdminSessionValue();
    const request = new Request("https://example.test/admin", {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${value}` },
    });

    expect(await hasAdminSession(request)).toBe(true);
  });

  it("rejects absent, expired, and tampered session cookies", async () => {
    const absent = new Request("https://example.test/admin");
    const expiredValue = await createAdminSessionValue(Date.now() - 9 * 60 * 60 * 1000);
    const expired = new Request("https://example.test/admin", {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${expiredValue}` },
    });
    const tampered = new Request("https://example.test/admin", {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=1.invalid` },
    });

    expect(await hasAdminSession(absent)).toBe(false);
    expect(await hasAdminSession(expired)).toBe(false);
    expect(await hasAdminSession(tampered)).toBe(false);
  });
});

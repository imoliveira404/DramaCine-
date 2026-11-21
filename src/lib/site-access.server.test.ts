import { afterEach, describe, expect, it } from "vitest";
import {
  configuredSiteAccessToken,
  hasSeriesAccess,
  hasSiteAccess,
  isValidSiteAccessToken,
  seriesAccessCookieName,
  seriesSlugForAccessToken,
  SITE_ACCESS_COOKIE,
} from "./site-access.server";

const originalToken = process.env["SITE_ACCESS_TOKEN"];
const originalSeriesTokens = process.env["SERIES_ACCESS_TOKENS"];

afterEach(() => {
  if (originalToken === undefined) delete process.env["SITE_ACCESS_TOKEN"];
  else process.env["SITE_ACCESS_TOKEN"] = originalToken;
  if (originalSeriesTokens === undefined) delete process.env["SERIES_ACCESS_TOKENS"];
  else process.env["SERIES_ACCESS_TOKENS"] = originalSeriesTokens;
});

describe("site access token", () => {
  it("fails closed when no strong token is configured", () => {
    delete process.env["SITE_ACCESS_TOKEN"];

    expect(configuredSiteAccessToken()).toBeUndefined();
    expect(hasSiteAccess(new Request("https://example.test/"))).toBe(false);
  });

  it("grants access only when the HttpOnly access cookie matches the configured token", () => {
    const token = "a".repeat(32);
    process.env["SITE_ACCESS_TOKEN"] = token;

    expect(isValidSiteAccessToken(token)).toBe(true);
    expect(
      hasSiteAccess(
        new Request("https://example.test/", {
          headers: { cookie: `${SITE_ACCESS_COOKIE}=${token}` },
        }),
      ),
    ).toBe(true);
    expect(
      hasSiteAccess(
        new Request("https://example.test/", {
          headers: { cookie: `${SITE_ACCESS_COOKIE}=wrong-token` },
        }),
      ),
    ).toBe(false);
  });

  it("rejects malformed or weak configured tokens", () => {
    process.env["SITE_ACCESS_TOKEN"] = "short";

    expect(configuredSiteAccessToken()).toBeUndefined();
    expect(isValidSiteAccessToken("short")).toBe(false);
  });

  it("grants a series token only for its configured slug", () => {
    const slug = "mae-solo-em-fuga-e-seu-marido-bilionario";
    const token = "b".repeat(32);
    process.env["SERIES_ACCESS_TOKENS"] = JSON.stringify({ [slug]: token });
    delete process.env["SITE_ACCESS_TOKEN"];

    const request = new Request("https://example.test/", {
      headers: { cookie: `${seriesAccessCookieName(slug)}=${token}` },
    });

    expect(seriesSlugForAccessToken(token)).toBe(slug);
    expect(hasSeriesAccess(request, slug)).toBe(true);
    expect(hasSeriesAccess(request, "another-series")).toBe(false);
    expect(hasSiteAccess(request)).toBe(false);
  });

  it("allows the full-catalog token to access every series", () => {
    const token = "c".repeat(32);
    process.env["SITE_ACCESS_TOKEN"] = token;
    delete process.env["SERIES_ACCESS_TOKENS"];

    const request = new Request("https://example.test/", {
      headers: { cookie: `${SITE_ACCESS_COOKIE}=${token}` },
    });

    expect(hasSeriesAccess(request, "any-series")).toBe(true);
  });
});

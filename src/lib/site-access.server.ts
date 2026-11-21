export const SITE_ACCESS_COOKIE = "dorama_catalog_access";
export const SERIES_ACCESS_COOKIE_PREFIX = "dorama_series_";

const ACCESS_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const SERIES_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function configuredSiteAccessToken(): string | undefined {
  const token = process.env["SITE_ACCESS_TOKEN"];
  return token && ACCESS_TOKEN_PATTERN.test(token) ? token : undefined;
}

export function isValidSiteAccessToken(candidate: string | null): boolean {
  const expected = configuredSiteAccessToken();
  return !!expected && !!candidate && candidate === expected;
}

export function configuredSeriesAccessTokens(): Record<string, string> {
  const raw = process.env["SERIES_ACCESS_TOKENS"];
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("SERIES_ACCESS_TOKENS must be a JSON object of series slugs to tokens.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("SERIES_ACCESS_TOKENS must be a JSON object of series slugs to tokens.");
  }

  const tokens: Record<string, string> = {};
  for (const [slug, token] of Object.entries(parsed)) {
    if (
      !SERIES_SLUG_PATTERN.test(slug) ||
      typeof token !== "string" ||
      !ACCESS_TOKEN_PATTERN.test(token)
    ) {
      throw new Error(`Invalid series access token configuration for slug "${slug}".`);
    }
    tokens[slug] = token;
  }
  return tokens;
}

export function seriesSlugForAccessToken(candidate: string | null): string | undefined {
  if (!candidate) return undefined;
  return Object.entries(configuredSeriesAccessTokens()).find(
    ([, token]) => token === candidate,
  )?.[0];
}

export function seriesAccessCookieName(slug: string): string {
  return `${SERIES_ACCESS_COOKIE_PREFIX}${slug}`;
}

export function hasSiteAccess(request: Request): boolean {
  const expected = configuredSiteAccessToken();
  if (!expected) return false;

  return hasCookieValue(request, SITE_ACCESS_COOKIE, expected);
}

export function hasSeriesAccess(request: Request, slug: string): boolean {
  if (hasSiteAccess(request)) return true;
  if (!SERIES_SLUG_PATTERN.test(slug)) return false;

  const expected = configuredSeriesAccessTokens()[slug];
  return !!expected && hasCookieValue(request, seriesAccessCookieName(slug), expected);
}

function hasCookieValue(request: Request, name: string, expected: string): boolean {
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;

  return cookie.split(";").some((part) => {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) return false;
    return part.slice(separator + 1).trim() === expected;
  });
}

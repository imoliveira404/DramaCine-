/**
 * ReelsCine (https://reelscine.site) catalog reader — the primary source of truth.
 * Reads the public pages' React Server Component payload. Server-side only.
 */

export const REELSCINE_BASE = "https://reelscine.site";
const UA = "Mozilla/5.0 (compatible; ReelsCinePlus/1.0; +catalog-sync)";

export const REELSCINE_CATEGORIES: { slug: string; name: string }[] = [
  { slug: "em-alta", name: "Em Alta" },
  { slug: "romance", name: "Romance" },
  { slug: "fantasia", name: "Fantasia" },
  { slug: "vinganca", name: "Vingança" },
  { slug: "ceo-bilionario", name: "CEO / Bilionário" },
  { slug: "romance-picante-18", name: "Romance Picante (+18)" },
  { slug: "lobos-alfas", name: "Lobos Alfas" },
  { slug: "lgbt", name: "LGBT" },
  { slug: "romance-adolescente-escolar", name: "Romance Adolescente/Escolar" },
  { slug: "herdeira", name: "Herdeira" },
];

export interface ReelsCineCard {
  slug: string;
  title: string;
  posterUrl: string | null;
  rank: number;
}

export interface ReelsCineSeries {
  slug: string;
  title: string;
  posterUrl: string | null;
  bunnyVideoId: string | null;
  bunnyLibraryId: string | null;
  access: string | null;
  genres: string[];
  description: string | null;
}

export function decodeEntities(s: string): string {
  return s.replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

/** Concatenates the self.__next_f.push([1,"..."]) chunks into one decoded string. */
export function extractRscPayload(html: string): string {
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let out = "";
  for (const m of html.matchAll(re)) {
    try {
      out += JSON.parse(`"${m[1]}"`) as string;
    } catch {
      /* skip malformed chunk */
    }
  }
  return out;
}

async function fetchPage(path: string): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(`${REELSCINE_BASE}${path}`, { headers: { "User-Agent": UA } });
      if (res.ok) return await res.text();
      lastErr = new Error(`HTTP ${res.status} em ${path}`);
      if (res.status < 500) break;
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Parses series cards (href /assistir/{slug}, poster src, title) from a listing payload, preserving order. */
export function parseCards(payload: string): ReelsCineCard[] {
  const cards: ReelsCineCard[] = [];
  const seen = new Set<string>();
  const re = /"href":"\/assistir\/([a-z0-9-]+)"/g;
  for (const m of payload.matchAll(re)) {
    const slug = m[1]!;
    if (seen.has(slug)) continue;
    const window = payload.slice(m.index, m.index + 2500);
    const src = window.match(/"src":"([^"]+)"/)?.[1] ?? null;
    const alt = window.match(/"alt":"((?:[^"\\]|\\.)*)"/)?.[1];
    const h3 = window.match(/"h3",null,\{[^}]*"children":"((?:[^"\\]|\\.)*)"/)?.[1];
    const rawTitle = h3 ?? alt;
    seen.add(slug);
    cards.push({
      slug,
      title: rawTitle ? decodeEntities(JSON.parse(`"${rawTitle}"`) as string) : slug,
      posterUrl: src,
      rank: cards.length + 1,
    });
  }
  return cards;
}

export function parseSeriesPage(slug: string, payload: string): ReelsCineSeries {
  const player = payload.match(
    /"seriesSlug":"[^"]*","title":"((?:[^"\\]|\\.)*)","posterSrc":"([^"]*)","bunnyVideoId":"([^"]*)","bunnyLibraryId":"([^"]*)","watchHref":"[^"]*","access":"([^"]*)"/,
  );
  const genresRaw = payload.match(/\\"genre\\":(\[[^\]]*\])/)?.[1];
  let genres: string[] = [];
  if (genresRaw) {
    try {
      genres = [...new Set(JSON.parse(genresRaw.replace(/\\"/g, '"')) as string[])];
    } catch {
      genres = [];
    }
  }
  const desc = payload.match(/"name":"description","content":"((?:[^"\\]|\\.)*)"/)?.[1];
  const ogTitle = payload.match(/"property":"og:title","content":"((?:[^"\\]|\\.)*)"/)?.[1];
  const titleRaw = player?.[1] ?? ogTitle;
  return {
    slug,
    title: titleRaw ? decodeEntities(JSON.parse(`"${titleRaw}"`) as string) : slug,
    posterUrl: player?.[2] || null,
    bunnyVideoId: player?.[3] || null,
    bunnyLibraryId: player?.[4] || null,
    access: player?.[5] || null,
    genres,
    description: desc ? decodeEntities(JSON.parse(`"${desc}"`) as string) : null,
  };
}

export async function fetchCategoryCards(categorySlug: string): Promise<ReelsCineCard[]> {
  const html = await fetchPage(`/catalogo/categoria/${categorySlug}`);
  return parseCards(extractRscPayload(html));
}

export async function fetchSeries(slug: string): Promise<ReelsCineSeries> {
  const html = await fetchPage(`/assistir/${slug}`);
  return parseSeriesPage(slug, extractRscPayload(html));
}

/** Sitemap is the canonical list of every /assistir page. */
export async function fetchSitemapSlugs(): Promise<string[]> {
  const xml = await fetchPage("/sitemap.xml");
  return [...xml.matchAll(/<loc>https:\/\/reelscine\.site\/assistir\/([^<]+)<\/loc>/g)].map((m) => m[1]!);
}

export interface ManifestResult {
  ok: boolean;
  manifestUrl?: string;
  status: number;
  paywall?: boolean;
  error?: string;
}

/** ReelsCine's playback route: returns a signed HLS URL for the video when access is allowed. */
export async function fetchPlaybackManifest(videoId: string, seriesSlug: string): Promise<ManifestResult> {
  const qs = new URLSearchParams({ videoId, seriesSlug });
  try {
    const res = await fetch(`${REELSCINE_BASE}/api/playback/manifest?${qs}`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    const body = (await res.json().catch(() => ({}))) as { manifestUrl?: string; paywall?: boolean; error?: string };
    if (res.ok && body.manifestUrl?.trim()) return { ok: true, manifestUrl: body.manifestUrl.trim(), status: res.status };
    return { ok: false, status: res.status, paywall: !!body.paywall, error: body.error ?? `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

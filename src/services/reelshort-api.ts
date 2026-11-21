/**
 * ReelShort metadata integration (public Next.js data routes — not an official, stable API).
 * Runs server-side only (called from server functions). Never fetches or proxies video streams.
 */

const BASE = "https://www.reelshort.com";
const UA = "Mozilla/5.0 (compatible; ReelsCinePlus/1.0; +catalog-sync)";
const BUILD_TTL_MS = 6 * 60 * 60 * 1000;

export type ReelShortLang = "pt" | "en" | "es" | "id";

export interface BuildIdStore {
  get(): Promise<{ buildId: string; fetchedAt: number } | null>;
  set(value: { buildId: string; fetchedAt: number }): Promise<void>;
}

export interface ReelShortErrorLog {
  (entry: { endpoint: string; status?: number | undefined; message: string }): void | Promise<void>;
}

export interface ReelShortBook {
  bookId: string;
  title: string;
  coverUrl: string | null;
  description: string;
  episodeCount: number | null;
  tags: string[];
  readCount: number | null;
  firstChapterId: string | null;
}

export interface ReelShortChapter {
  number: number;
  chapterId: string;
  thumbnailUrl: string | null;
}

export interface ReelShortMovie extends ReelShortBook {
  slug: string;
  chapters: ReelShortChapter[];
}

export interface ReelShortShelf {
  name: string;
  books: ReelShortBook[];
}

export class ReelShortError extends Error {
  constructor(
    message: string,
    public endpoint: string,
    public status?: number,
  ) {
    super(message);
  }
}

const memoryCache = new Map<string, { at: number; value: unknown }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

export function stripHtml(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&([a-z]+);/gi, (m, name: string) => HTML_ENTITIES[name] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}
const HTML_ENTITIES: Record<string, string> = {
  atilde: "ã", aacute: "á", agrave: "à", acirc: "â", eacute: "é", ecirc: "ê", iacute: "í",
  oacute: "ó", ocirc: "ô", otilde: "õ", uacute: "ú", ccedil: "ç", Atilde: "Ã", Aacute: "Á",
  Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ccedil: "Ç", hellip: "…", mdash: "—", ndash: "–",
  ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’",
};

/** ReelShort movie slugs keep accents: lowercase, spaces to dashes, punctuation removed. */
export function reelshortSlug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[\u00a0\s]+/g, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "")
    .replace(/-+/g, "-");
}

type Json = Record<string, unknown>;
const asStr = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const asNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function normalizeBook(raw: Json): ReelShortBook | null {
  const bookId = asStr(raw["book_id"]);
  const title = asStr(raw["book_title"]);
  if (!bookId || !title) return null;
  const tags = [raw["tag"], raw["theme"]]
    .flatMap((t) => (Array.isArray(t) ? t : []))
    .filter((t): t is string => typeof t === "string");
  return {
    bookId,
    title: stripHtml(title),
    coverUrl: asStr(raw["book_pic"]),
    description: stripHtml(asStr(raw["special_desc"])),
    episodeCount: asNum(raw["chapter_count"]),
    tags: [...new Set(tags)],
    readCount: asNum(raw["read_count"]),
    firstChapterId: asStr(raw["first_chapter_id"]),
  };
}

export class ReelShortClient {
  private buildId: string | null = null;
  constructor(
    private opts: { lang?: ReelShortLang; store?: BuildIdStore; onError?: ReelShortErrorLog; retries?: number } = {},
  ) {}

  get lang(): ReelShortLang {
    return this.opts.lang ?? "pt";
  }

  private async log(endpoint: string, message: string, status?: number) {
    try {
      await this.opts.onError?.({ endpoint, message, status });
    } catch {
      /* logging must never break the flow */
    }
  }

  private async request(url: string, endpoint: string): Promise<Response> {
    const retries = this.opts.retries ?? 2;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json,text/html" } });
        if (res.status >= 500 || res.status === 429) {
          lastErr = new ReelShortError(`HTTP ${res.status}`, endpoint, res.status);
        } else {
          return res;
        }
      } catch (e) {
        lastErr = e;
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    await this.log(endpoint, `Falha após ${retries + 1} tentativas: ${msg}`, lastErr instanceof ReelShortError ? lastErr.status : undefined);
    throw lastErr instanceof ReelShortError ? lastErr : new ReelShortError(msg, endpoint);
  }

  /** Discovers the current Next.js BUILD_ID from the HTML. Never uses a hardcoded id. */
  async discoverBuildId(force = false): Promise<string> {
    if (!force && this.buildId) return this.buildId;
    if (!force && this.opts.store) {
      const cached = await this.opts.store.get();
      if (cached && Date.now() - cached.fetchedAt < BUILD_TTL_MS) {
        this.buildId = cached.buildId;
        return cached.buildId;
      }
    }
    const endpoint = `GET /${this.lang}`;
    const res = await this.request(`${BASE}/${this.lang}`, endpoint);
    if (!res.ok) {
      await this.log(endpoint, `HTTP ${res.status} ao descobrir BUILD_ID`, res.status);
      throw new ReelShortError(`HTTP ${res.status}`, endpoint, res.status);
    }
    const html = await res.text();
    const m = html.match(/"buildId":"([^"]+)"/);
    if (!m?.[1]) {
      await this.log(endpoint, "BUILD_ID não encontrado no HTML");
      throw new ReelShortError("BUILD_ID não encontrado", endpoint);
    }
    this.buildId = m[1];
    await this.opts.store?.set({ buildId: m[1], fetchedAt: Date.now() });
    return m[1];
  }

  /** GET /_next/data/{BUILD_ID}/{path}.json — refreshes BUILD_ID once on 404 and follows Next redirects. */
  private async nextData(path: string, query: Record<string, string> = {}, depth = 0): Promise<Json> {
    const qs = new URLSearchParams(query).toString();
    const cacheKey = `${this.lang}:${path}?${qs}`;
    const hit = memoryCache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as Json;

    const endpoint = `GET /_next/data/{BUILD_ID}${path}.json`;
    let buildId = await this.discoverBuildId();
    const url = (id: string) => `${BASE}/_next/data/${id}${path}.json${qs ? `?${qs}` : ""}`;
    let res = await this.request(url(buildId), endpoint);
    if (res.status === 404) {
      buildId = await this.discoverBuildId(true);
      res = await this.request(url(buildId), endpoint);
    }
    if (!res.ok) {
      await this.log(endpoint, `HTTP ${res.status} em ${path}`, res.status);
      throw new ReelShortError(`HTTP ${res.status}`, endpoint, res.status);
    }
    const json = (await res.json()) as Json;
    const pageProps = (json["pageProps"] ?? {}) as Json;
    const redirect = asStr(pageProps["__N_REDIRECT"]);
    if (redirect && depth < 2) {
      return this.nextData(decodeURI(redirect).replace(/\/$/, ""), {}, depth + 1);
    }
    memoryCache.set(cacheKey, { at: Date.now(), value: pageProps });
    return pageProps;
  }

  /** Home shelves. The hall data lives inside pageProps.fallback under an /api/... key (not a standalone route). */
  async getHomeShelves(): Promise<ReelShortShelf[]> {
    const pp = await this.nextData(`/${this.lang}`);
    const fallback = (pp["fallback"] ?? {}) as Record<string, unknown>;
    const shelves: ReelShortShelf[] = [];
    for (const [key, value] of Object.entries(fallback)) {
      if (!key.includes("hall") || !value || typeof value !== "object") continue;
      const v = value as Json;
      const lists = [v["bookShelfList"], v["bookshelf_list"], v["lists"]].find(Array.isArray) as Json[] | undefined;
      for (const shelf of lists ?? []) {
        const books = ((shelf["books"] ?? shelf["book_list"] ?? []) as Json[]).map(normalizeBook).filter((b): b is ReelShortBook => !!b);
        shelves.push({ name: asStr(shelf["bookshelf_name"]) ?? asStr(shelf["name"]) ?? "Prateleira", books });
      }
    }
    return shelves;
  }

  async search(keywords: string, page = 1): Promise<{ books: ReelShortBook[]; total: number; totalPages: number }> {
    const query: Record<string, string> = { keywords };
    if (page > 1) query["page"] = String(page);
    const pp = await this.nextData(`/${this.lang}/search`, query);
    const books = ((pp["books"] ?? []) as Json[]).map(normalizeBook).filter((b): b is ReelShortBook => !!b);
    return { books, total: asNum(pp["total"]) ?? books.length, totalPages: asNum(pp["totalPage"]) ?? 1 };
  }

  async getMovie(title: string, bookId: string): Promise<ReelShortMovie> {
    const slug = `${reelshortSlug(title)}-${bookId}`;
    const pp = await this.nextData(`/${this.lang}/movie/${encodeURIComponent(slug)}`, { slug });
    const data = (pp["data"] ?? {}) as Json;
    const book = normalizeBook({ ...data, chapter_count: data["chapter_count"] ?? data["total"] });
    if (!book) throw new ReelShortError("Resposta de detalhes sem book_id", "movie");
    const chapters = ((data["online_base"] ?? []) as Json[])
      .map((c) => ({
        number: asNum(c["serial_number"]) ?? 0,
        chapterId: asStr(c["chapter_id"]) ?? "",
        thumbnailUrl: asStr(c["video_pic"]),
      }))
      .filter((c) => c.chapterId && c.number > 0)
      .sort((a, b) => a.number - b.number);
    return { ...book, slug, episodeCount: book.episodeCount ?? chapters.length, chapters };
  }

  /** Episode metadata (number, duration). Playback info is read-only metadata; it is never used to stream. */
  async getEpisodeInfo(title: string, bookId: string, chapterId: string, episode: number) {
    const slug = `episode-${episode}-${reelshortSlug(title)}-${bookId}-${chapterId}`;
    const pp = await this.nextData(`/${this.lang}/episodes/${encodeURIComponent(slug)}`, { play_time: "1", slug });
    const data = (pp["data"] ?? pp) as Json;
    return {
      number: episode,
      chapterId,
      durationSeconds: asNum(data["duration"]) ?? null,
    };
  }
}

export interface CatalogTitle {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  poster_url: string | null;
  banner_url: string | null;
  genres: string[];
  episode_count: number | null;
  popularity_rank: number | null;
  hero_rank: number | null;
  published_at: string | null;
  reelshort_read_count: number | null;
  content_type: string;
  orientation: string;
  categories: string[];
}

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  image_url: string | null;
  sort_order: number;
  count: number;
}

export interface Catalog {
  titles: CatalogTitle[];
  categories: CatalogCategory[];
}

export interface EpisodeRow {
  id: string;
  number: number;
  name: string | null;
  kind: string;
  source_type: string;
  is_playable: boolean;
  thumbnail_url: string | null;
  duration_seconds: number | null;
}

export interface TitleDetail extends CatalogTitle {
  description_source: string;
  episodes: EpisodeRow[];
}

/** "Assista X no ReelsCine — minissérie..." is a placeholder, not a real synopsis. */
export function isPlaceholderSynopsis(text: string | null | undefined): boolean {
  if (!text) return true;
  return /^Assista .+ no ReelsCine/.test(text);
}

export function formatViews(n: number | null | undefined): string | null {
  if (!n) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".0", "")} mi`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} mil`;
  return String(n);
}

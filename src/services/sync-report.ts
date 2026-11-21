/** Pure parity computation between the ReelsCine catalog (source of truth) and the local catalog. */

export interface SourceTitle {
  slug: string;
  posterUrl: string | null;
}
export interface LocalTitle {
  slug: string;
  isActive: boolean;
  posterUrl: string | null;
  hasPlayableEpisode: boolean;
  reelshortBookId: string | null;
}

export interface SyncReport {
  reelscine_total: number;
  imported: number;
  missing_titles: string[];
  extra_titles: string[];
  missing_episodes: string[];
  missing_covers: string[];
  reelshort_matched: number;
  reelshort_unmatched: number;
  match_errors: { slug: string; reason: string }[];
  unresolved: number;
}

export function computeSyncReport(
  source: SourceTitle[],
  local: LocalTitle[],
  matchErrors: { slug: string; reason: string }[] = [],
): SyncReport {
  const localBySlug = new Map(local.map((t) => [t.slug, t]));
  const sourceSlugs = new Set(source.map((s) => s.slug));
  const missing_titles = source.filter((s) => !localBySlug.get(s.slug)?.isActive).map((s) => s.slug);
  const extra_titles = local.filter((t) => t.isActive && !sourceSlugs.has(t.slug)).map((t) => t.slug);
  const present = source.map((s) => localBySlug.get(s.slug)).filter((t): t is LocalTitle => !!t && t.isActive);
  const missing_episodes = present.filter((t) => !t.hasPlayableEpisode).map((t) => t.slug);
  const missing_covers = present.filter((t) => !t.posterUrl).map((t) => t.slug);
  const reelshort_matched = present.filter((t) => !!t.reelshortBookId).length;
  return {
    reelscine_total: source.length,
    imported: present.length,
    missing_titles,
    extra_titles,
    missing_episodes,
    missing_covers,
    reelshort_matched,
    reelshort_unmatched: present.length - reelshort_matched,
    match_errors: matchErrors,
    // ReelShort misses are informational: titles stay with ReelsCine data. Only parity gaps block completion.
    unresolved: missing_titles.length + extra_titles.length + missing_episodes.length + missing_covers.length,
  };
}

export function syncStatus(report: SyncReport): "completed" | "completed_with_differences" {
  return report.unresolved === 0 ? "completed" : "completed_with_differences";
}

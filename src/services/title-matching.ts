/** Title normalization and fuzzy matching used to associate ReelsCine titles with ReelShort books. */

export const MATCH_THRESHOLD = 0.86;

export function normalizeTitle(input: string): string {
  return input
    .replace(/&#0?39;/g, "'")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\((dublad[oa]|dublagem|legendad[oa])\)|\[(dublad[oa])\]/g, " ")
    .replace(/\b(dublad[oa]|dublagem|legendad[oa])\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strips dub markers and English subtitles in parentheses so the search query matches the PT title. */
export function searchQueryFor(title: string): string {
  return title
    .replace(/&#0?39;/g, "'")
    .replace(/\s*[—-]\s*(dublad[oa]|legendad[oa])\s*$/i, "")
    .replace(/\((dublad[oa]|dublagem|legendad[oa])\)|\[(dublad[oa])\]/gi, " ")
    .replace(/\s+-\s+\(.*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  const max = Math.max(na.length, nb.length);
  return 1 - levenshtein(na, nb) / max;
}

export function bestMatch<T extends { title: string }>(
  target: string,
  candidates: T[],
  threshold = MATCH_THRESHOLD,
): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  for (const c of candidates) {
    const score = titleSimilarity(target, c.title);
    if (!best || score > best.score) best = { item: c, score };
  }
  return best && best.score >= threshold ? best : null;
}

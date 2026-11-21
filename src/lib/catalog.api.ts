import { createServerFn } from "@tanstack/react-start";
import {
  REELSCINE_CATEGORIES,
  fetchCategoryCards,
  fetchSeries,
  fetchSitemapSlugs,
  type ReelsCineCard,
} from "@/services/reelscine";
import type { Catalog, CatalogTitle, TitleDetail, EpisodeRow } from "@/lib/catalog-types";

export const getCatalog = createServerFn({ method: "GET" }).handler(async (): Promise<Catalog> => {
  const byCat: Record<string, ReelsCineCard[]> = {};
  const errors: string[] = [];
  await Promise.all(
    REELSCINE_CATEGORIES.map(async (c) => {
      try {
        byCat[c.slug] = await fetchCategoryCards(c.slug);
      } catch (e) {
        errors.push(String(e));
        byCat[c.slug] = [];
      }
    }),
  );
  let sitemap: string[] = [];
  try {
    sitemap = await fetchSitemapSlugs();
  } catch {
    sitemap = [];
  }

  const plan = new Map<
    string,
    { slug: string; title: string; posterUrl: string | null; rank: number; cats: string[] }
  >();
  const emAlta = byCat["em-alta"] ?? [];
  for (const card of emAlta)
    plan.set(card.slug, {
      slug: card.slug,
      title: card.title,
      posterUrl: card.posterUrl,
      rank: card.rank,
      cats: [],
    });
  for (const slug of sitemap) {
    if (!plan.has(slug))
      plan.set(slug, { slug, title: slug, posterUrl: null, rank: plan.size + 1, cats: [] });
  }
  for (const [cat, cards] of Object.entries(byCat)) {
    if (cat === "em-alta") continue;
    for (const card of cards) {
      const item = plan.get(card.slug) ?? {
        slug: card.slug,
        title: card.title,
        posterUrl: card.posterUrl,
        rank: plan.size + 1,
        cats: [],
      };
      if (!item.posterUrl && card.posterUrl) item.posterUrl = card.posterUrl;
      if (!plan.has(card.slug)) plan.set(card.slug, item);
      item.cats.push(cat);
    }
  }

  const items = [...plan.values()];
  const titles: CatalogTitle[] = items.map((it, i) => ({
    id: it.slug,
    slug: it.slug,
    title: it.title,
    description: null,
    poster_url: it.posterUrl,
    banner_url: null,
    genres: [],
    episode_count: null,
    popularity_rank: it.rank ?? i + 1,
    hero_rank: it.rank === 1 && (it.cats.length === 0 || true) ? 1 : null,
    published_at: null,
    reelshort_read_count: null,
    content_type: "series",
    orientation: "vertical",
    categories: ["em-alta", ...it.cats],
  }));

  // ensure em-alta category present
  const catsWithEmAlta = REELSCINE_CATEGORIES.map((c) => c.slug);
  const countByCat = new Map<string, number>();
  for (const t of titles)
    for (const c of t.categories) countByCat.set(c, (countByCat.get(c) ?? 0) + 1);

  const categories = REELSCINE_CATEGORIES.map((c, i) => ({
    id: c.slug,
    slug: c.slug,
    name: c.name,
    image_url: null,
    sort_order: i,
    count: countByCat.get(c.slug) ?? 0,
  }));

  // hero: first em-alta item
  if (titles.length > 0 && titles[0]) titles[0].hero_rank = 1;

  return { titles, categories };
});

export const getTitle = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 200) }))
  .handler(async ({ data }): Promise<TitleDetail | null> => {
    const s = await fetchSeries(data.slug);
    const episode: EpisodeRow = {
      id: s.slug,
      number: 1,
      name: "Série completa",
      kind: "full_series",
      source_type: "reelscine_bunny",
      is_playable: !!s.bunnyVideoId,
      thumbnail_url: s.posterUrl,
      duration_seconds: null,
    };
    return {
      id: s.slug,
      slug: s.slug,
      title: s.title,
      description: s.description,
      poster_url: s.posterUrl,
      banner_url: null,
      genres: s.genres,
      episode_count: null,
      popularity_rank: null,
      hero_rank: null,
      published_at: null,
      reelshort_read_count: null,
      content_type: "series",
      orientation: "vertical",
      categories: [],
      description_source: "reelscine",
      episodes: [episode],
    };
  });

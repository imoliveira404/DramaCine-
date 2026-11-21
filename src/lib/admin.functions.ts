import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  REELSCINE_CATEGORIES,
  fetchCategoryCards,
  fetchPlaybackManifest,
  fetchSeries,
  fetchSitemapSlugs,
} from "@/services/reelscine";
import { ReelShortClient } from "@/services/reelshort-api";
import { bestMatch, searchQueryFor } from "@/services/title-matching";
import { computeSyncReport, syncStatus } from "@/services/sync-report";
import { isPlaceholderSynopsis } from "@/lib/catalog-types";

async function requireAdminSession() {
  const request = getRequest();
  const { hasAdminSession } = await import("@/lib/admin-auth.server");
  if (!request || !(await hasAdminSession(request))) {
    throw new Error("Acesso restrito a administradores.");
  }
}

async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Admin = Awaited<ReturnType<typeof adminClient>>;

async function logApiError(
  admin: Admin,
  source: string,
  endpoint: string,
  message: string,
  status?: number,
) {
  await admin
    .from("api_errors")
    .insert({ source, endpoint, message: message.slice(0, 1000), status_code: status ?? null });
}

function reelshortClient(admin: Admin) {
  return new ReelShortClient({
    lang: "pt",
    store: {
      async get() {
        const { data } = await admin
          .from("integration_state")
          .select("value")
          .eq("key", "reelshort_build")
          .maybeSingle();
        const v = data?.value as { buildId?: string; fetchedAt?: number } | undefined;
        return v?.buildId && v.fetchedAt ? { buildId: v.buildId, fetchedAt: v.fetchedAt } : null;
      },
      async set(value) {
        await admin
          .from("integration_state")
          .upsert({ key: "reelshort_build", value, updated_at: new Date().toISOString() });
      },
    },
    onError: (e) => logApiError(admin, "reelshort", e.endpoint, e.message, e.status),
  });
}

interface PlanItem {
  slug: string;
  title: string;
  posterUrl: string | null;
  rank: number;
  cats: string[];
}

/** Step 1: read the full ReelsCine catalog (categories + sitemap) and open a sync log with the plan. */
export const syncStart = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminSession();
  const admin = await adminClient();
  const byCat: Record<string, Awaited<ReturnType<typeof fetchCategoryCards>>> = {};
  const errors: string[] = [];
  await Promise.all(
    REELSCINE_CATEGORIES.map(async (c) => {
      try {
        byCat[c.slug] = await fetchCategoryCards(c.slug);
      } catch (e) {
        errors.push(`categoria ${c.slug}: ${e instanceof Error ? e.message : e}`);
      }
    }),
  );
  let sitemap: string[] = [];
  try {
    sitemap = await fetchSitemapSlugs();
  } catch (e) {
    errors.push(`sitemap: ${e instanceof Error ? e.message : e}`);
  }
  for (const err of errors) await logApiError(admin, "reelscine", "catalog", err);
  if (!byCat["em-alta"])
    throw new Error("Não foi possível ler o catálogo do ReelsCine. Veja os erros de integração.");

  const plan = new Map<string, PlanItem>();
  for (const card of byCat["em-alta"]) plan.set(card.slug, { ...card, cats: [] });
  for (const slug of sitemap)
    if (!plan.has(slug))
      plan.set(slug, { slug, title: slug, posterUrl: null, rank: plan.size + 1, cats: [] });
  for (const [cat, cards] of Object.entries(byCat)) {
    if (cat === "em-alta") continue;
    for (const card of cards) {
      const item = plan.get(card.slug) ?? { ...card, rank: plan.size + 1, cats: [] };
      item.cats.push(cat);
      plan.set(card.slug, item);
    }
  }
  const items = [...plan.values()];
  const { data: log, error } = await admin
    .from("sync_logs")
    .insert({
      source: "reelscine+reelshort",
      status: "running",
      triggered_by: null,
      message: `Lendo ${items.length} séries do ReelsCine`,
      report: { plan: items, batch_results: [], fetch_errors: errors } as never,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { logId: log.id, slugs: items.map((i) => i.slug), total: items.length };
});

interface BatchResult {
  slug: string;
  ok: boolean;
  playable: boolean;
  reelshort: "matched" | "unmatched" | "error";
  score?: number | undefined;
  error?: string;
}

/** Step 2: import a small batch of series (ReelsCine page + ReelShort metadata). */
export const syncBatch = createServerFn({ method: "POST" })
  .inputValidator((input: { logId: string; slugs: string[] }) => ({
    logId: String(input.logId),
    slugs: input.slugs.slice(0, 5).map(String),
  }))
  .handler(async ({ data }) => {
    await requireAdminSession();
    const admin = await adminClient();
    const { data: log } = await admin
      .from("sync_logs")
      .select("report")
      .eq("id", data.logId)
      .single();
    const report = (log?.report ?? {}) as { plan?: PlanItem[]; batch_results?: BatchResult[] };
    const plan = new Map((report.plan ?? []).map((p) => [p.slug, p]));
    const { data: cats } = await admin.from("categories").select("id,slug");
    const catId = new Map((cats ?? []).map((c) => [c.slug, c.id]));
    const rs = reelshortClient(admin);
    const results: BatchResult[] = [];

    for (const slug of data.slugs) {
      const item = plan.get(slug);
      try {
        const page = await fetchSeries(slug);
        const title = page.title || item?.title || slug;
        const poster = page.posterUrl || item?.posterUrl || null;
        const { data: existing } = await admin
          .from("titles")
          .select("id,description,description_source")
          .eq("slug", slug)
          .maybeSingle();
        const keepReelShortDesc = existing?.description_source === "reelshort";
        const { data: row, error: upErr } = await admin
          .from("titles")
          .upsert(
            {
              slug,
              title,
              poster_url: poster,
              genres: page.genres,
              popularity_rank: item?.rank ?? null,
              is_active: true,
              ...(keepReelShortDesc
                ? {}
                : { description: page.description, description_source: "reelscine" }),
            },
            { onConflict: "slug" },
          )
          .select("id,episode_count")
          .single();
        if (upErr || !row) throw new Error(upErr?.message ?? "upsert falhou");

        await admin.from("episodes").upsert(
          {
            title_id: row.id,
            number: 1,
            kind: "full_series",
            name: row.episode_count
              ? `Série completa (${row.episode_count} episódios)`
              : "Série completa",
            source_type: "reelscine_bunny",
            bunny_video_id: page.bunnyVideoId,
            bunny_library_id: page.bunnyLibraryId,
            is_playable: !!page.bunnyVideoId,
          },
          { onConflict: "title_id,kind,number" },
        );

        const wanted = ["em-alta", ...(item?.cats ?? [])]
          .map((c) => catId.get(c))
          .filter((x): x is string => !!x);
        await admin.from("title_categories").delete().eq("title_id", row.id);
        if (wanted.length)
          await admin.from("title_categories").insert(
            wanted.map((category_id) => ({
              title_id: row.id,
              category_id,
              position: item?.rank ?? 0,
            })),
          );

        // ReelShort enrichment: metadata only. Unmatched titles keep ReelsCine data.
        let rsStatus: BatchResult["reelshort"] = "unmatched";
        let score: number | undefined;
        let mapExtra: Record<string, unknown> = {
          reelshort_book_id: null,
          reelshort_slug: null,
          match_score: null,
          episodes: [],
          last_error: null,
        };
        try {
          const { books } = await rs.search(searchQueryFor(title));
          const match = bestMatch(
            title,
            books.map((b) => ({ ...b, title: b.title })),
          );
          if (match) {
            score = Math.round(match.score * 1000) / 1000;
            const movie = await rs.getMovie(match.item.title, match.item.bookId);
            rsStatus = "matched";
            const epCount = movie.episodeCount ?? movie.chapters.length ?? null;
            const useRsDesc =
              movie.description && isPlaceholderSynopsis(page.description ?? null)
                ? true
                : !!movie.description && (page.description ?? "").endsWith("…");
            await admin
              .from("titles")
              .update({
                episode_count: epCount,
                reelshort_book_id: movie.bookId,
                reelshort_read_count: match.item.readCount,
                ...(useRsDesc
                  ? { description: movie.description, description_source: "reelshort" }
                  : {}),
              })
              .eq("id", row.id);
            await admin
              .from("episodes")
              .update({
                name: epCount ? `Série completa (${epCount} episódios)` : "Série completa",
              })
              .eq("title_id", row.id)
              .eq("kind", "full_series");
            await admin.from("episodes").delete().eq("title_id", row.id).eq("kind", "chapter");
            if (movie.chapters.length)
              await admin.from("episodes").insert(
                movie.chapters.map((c) => ({
                  title_id: row.id,
                  number: c.number,
                  name: `Episódio ${c.number}`,
                  kind: "chapter",
                  source_type: "reelshort_metadata",
                  reelshort_chapter_id: c.chapterId,
                  thumbnail_url: c.thumbnailUrl,
                  is_playable: false,
                })),
              );
            mapExtra = {
              reelshort_book_id: movie.bookId,
              reelshort_slug: movie.slug,
              match_score: score,
              episodes: movie.chapters.map((c) => ({ n: c.number, id: c.chapterId })),
              last_error: null,
            };
          }
        } catch (e) {
          rsStatus = "error";
          mapExtra = { ...mapExtra, last_error: e instanceof Error ? e.message : String(e) };
        }

        await admin.from("title_source_map").upsert(
          {
            title_id: row.id,
            reelscine_slug: slug,
            title,
            cover_url: poster,
            description: page.description,
            categories: item?.cats ?? [],
            status:
              rsStatus === "matched"
                ? "matched"
                : rsStatus === "error"
                  ? "reelshort_error"
                  : "reelscine_only",
            last_checked_at: new Date().toISOString(),
            ...mapExtra,
          } as never,
          { onConflict: "reelscine_slug" },
        );
        results.push({ slug, ok: true, playable: !!page.bunnyVideoId, reelshort: rsStatus, score });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await logApiError(admin, "reelscine", `/assistir/${slug}`, msg);
        results.push({ slug, ok: false, playable: false, reelshort: "error", error: msg });
      }
    }

    await admin
      .from("sync_logs")
      .update({
        report: {
          ...report,
          batch_results: [...(report.batch_results ?? []), ...results],
        } as never,
      })
      .eq("id", data.logId);
    return { results };
  });

/** Step 3: deactivate titles no longer on ReelsCine, compute parity report, close the log. */
export const syncFinish = createServerFn({ method: "POST" })
  .inputValidator((input: { logId: string }) => ({ logId: String(input.logId) }))
  .handler(async ({ data }) => {
    await requireAdminSession();
    const admin = await adminClient();
    const { data: log } = await admin
      .from("sync_logs")
      .select("report,started_at")
      .eq("id", data.logId)
      .single();
    const raw = (log?.report ?? {}) as {
      plan?: PlanItem[];
      batch_results?: BatchResult[];
      fetch_errors?: string[];
    };
    const plan = raw.plan ?? [];
    const planSlugs = new Set(plan.map((p) => p.slug));
    const { data: all } = await admin
      .from("titles")
      .select("id,slug,is_active,poster_url,reelshort_book_id,episodes(is_playable)");
    const toDeactivate = (all ?? [])
      .filter((t) => t.is_active && !planSlugs.has(t.slug))
      .map((t) => t.id);
    if (toDeactivate.length && plan.length > 0)
      await admin.from("titles").update({ is_active: false }).in("id", toDeactivate);

    const local = (all ?? []).map((t) => ({
      slug: t.slug,
      isActive: toDeactivate.includes(t.id) ? false : t.is_active,
      posterUrl: t.poster_url,
      hasPlayableEpisode: (t.episodes as { is_playable: boolean }[]).some((e) => e.is_playable),
      reelshortBookId: t.reelshort_book_id,
    }));
    const matchErrors = (raw.batch_results ?? [])
      .filter((r) => r.reelshort !== "matched" || !r.ok)
      .map((r) => ({
        slug: r.slug,
        reason:
          r.error ??
          (r.reelshort === "error"
            ? "Erro na consulta ao ReelShort"
            : "Não encontrada no ReelShort (mantida com dados do ReelsCine)"),
      }));
    const report = computeSyncReport(
      plan.map((p) => ({ slug: p.slug, posterUrl: p.posterUrl })),
      local,
      matchErrors,
    );
    const status = syncStatus(report);
    await admin
      .from("sync_logs")
      .update({
        status,
        finished_at: new Date().toISOString(),
        message:
          status === "completed"
            ? `Paridade confirmada: ${report.imported}/${report.reelscine_total} séries.`
            : `${report.unresolved} diferença(s) não resolvida(s).`,
        report: {
          ...report,
          deactivated: toDeactivate.length,
          fetch_errors: raw.fetch_errors ?? [],
          batch_results: raw.batch_results ?? [],
        } as never,
      })
      .eq("id", data.logId);
    return { status, report };
  });

/** Checks a playable episode end to end: manifest from ReelsCine, then the CDN response for this site's domain. */
export const checkSource = createServerFn({ method: "POST" })
  .inputValidator((input: { titleId: string }) => ({ titleId: String(input.titleId) }))
  .handler(async ({ data }) => {
    await requireAdminSession();
    const admin = await adminClient();
    const { data: ep } = await admin
      .from("episodes")
      .select("bunny_video_id,titles(slug)")
      .eq("title_id", data.titleId)
      .eq("kind", "full_series")
      .maybeSingle();
    const slug = (ep?.titles as { slug: string } | null)?.slug;
    if (!ep?.bunny_video_id || !slug)
      return { manifest: "sem_fonte" as const, cdnStatus: null, origin: null };
    const m = await fetchPlaybackManifest(ep.bunny_video_id, slug);
    if (!m.ok || !m.manifestUrl)
      return {
        manifest: "erro" as const,
        manifestStatus: m.status,
        error: m.error,
        cdnStatus: null,
        origin: null,
      };
    const req = getRequest();
    const origin = req.headers.get("origin") ?? new URL(req.url).origin;
    let cdnStatus = 0;
    try {
      const r = await fetch(m.manifestUrl, { headers: { Referer: `${origin}/` } });
      cdnStatus = r.status;
    } catch {
      cdnStatus = 0;
    }
    return { manifest: "ok" as const, cdnStatus, origin };
  });

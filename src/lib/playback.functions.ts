import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { fetchSeries, fetchPlaybackManifest } from "@/services/reelscine";

export type PlaybackResult =
  | { ok: true; manifestUrl: string; orientation: string }
  | {
      ok: false;
      code: "locked" | "not_playable" | "paywall" | "source_error" | "not_found";
      message: string;
    };

export const getPlayback = createServerFn({ method: "POST" })
  .inputValidator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 200) }))
  .handler(async ({ data }): Promise<PlaybackResult> => {
    const request = getRequest();
    const { hasSeriesAccess } = await import("@/lib/site-access.server");
    if (!request || !hasSeriesAccess(request, data.slug)) {
      return {
        ok: false,
        code: "locked",
        message: "Desbloqueie o catálogo para assistir às séries.",
      };
    }

    const s = await fetchSeries(data.slug);
    if (!s.bunnyVideoId) {
      return {
        ok: false,
        code: "not_playable",
        message: "Este título não tem fonte de reprodução.",
      };
    }
    const res = await fetchPlaybackManifest(s.bunnyVideoId, data.slug);
    if (res.ok && res.manifestUrl) {
      return { ok: true, manifestUrl: res.manifestUrl, orientation: "vertical" };
    }
    if (res.paywall)
      return { ok: false, code: "paywall", message: "A fonte exige assinatura para este vídeo." };
    return {
      ok: false,
      code: "source_error",
      message: `A fonte de vídeo não respondeu (${res.error ?? "erro"}).`,
    };
  });

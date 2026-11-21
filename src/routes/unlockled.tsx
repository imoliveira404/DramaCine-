import { createFileRoute } from "@tanstack/react-router";
import {
  configuredSeriesAccessTokens,
  seriesAccessCookieName,
  seriesSlugForAccessToken,
} from "@/lib/site-access.server";

export const Route = createFileRoute("/unlockled")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const tokens = configuredSeriesAccessTokens();
        const url = new URL(request.url);
        const headers = new Headers({
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        });

        if (Object.keys(tokens).length === 0) {
          return new Response("Nenhum token individual de série foi configurado.", {
            status: 503,
            headers,
          });
        }

        const token = url.searchParams.get("access_token");
        const slug = seriesSlugForAccessToken(token);
        if (!token || !slug) {
          return new Response("Link de liberação inválido.", { status: 403, headers });
        }

        const secure = url.protocol === "https:" ? "; Secure" : "";
        headers.set(
          "Set-Cookie",
          `${seriesAccessCookieName(slug)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000${secure}`,
        );
        headers.set("Location", new URL(`/series/${slug}`, request.url).toString());
        return new Response(null, { status: 303, headers });
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import {
  configuredSiteAccessToken,
  isValidSiteAccessToken,
  SITE_ACCESS_COOKIE,
} from "@/lib/site-access.server";

export const Route = createFileRoute("/unlock")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const expected = configuredSiteAccessToken();
        const url = new URL(request.url);
        const headers = new Headers({
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        });

        if (!expected) {
          return new Response("A liberação do catálogo ainda não foi configurada.", {
            status: 503,
            headers,
          });
        }

        if (!isValidSiteAccessToken(url.searchParams.get("unlocked"))) {
          return new Response("Link de liberação inválido.", { status: 403, headers });
        }

        const secure = url.protocol === "https:" ? "; Secure" : "";
        headers.set(
          "Set-Cookie",
          `${SITE_ACCESS_COOKIE}=${expected}; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000${secure}`,
        );
        headers.set("Location", new URL("/", request.url).toString());
        return new Response(null, { status: 303, headers });
      },
    },
  },
});

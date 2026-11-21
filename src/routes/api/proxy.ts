import { createFileRoute } from "@tanstack/react-router";

const ALLOWED_HOSTS = ["b-cdn.net", "reelscine.site"];

function isAllowed(url: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      ALLOWED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
    );
  } catch {
    return false;
  }
}

function toProxy(url: string, slug: string) {
  return `/api/proxy?slug=${encodeURIComponent(slug)}&url=${encodeURIComponent(url)}`;
}

export const Route = createFileRoute("/api/proxy")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestUrl = new URL(request.url);
        const slug = requestUrl.searchParams.get("slug");
        const { hasSeriesAccess } = await import("@/lib/site-access.server");
        if (!slug || !hasSeriesAccess(request, slug)) {
          return new Response("Acesso ao catálogo não liberado.", {
            status: 403,
            headers: { "Cache-Control": "no-store" },
          });
        }

        const target = requestUrl.searchParams.get("url");
        if (!target || !isAllowed(target)) {
          return new Response("Forbidden", { status: 403 });
        }
        const base = new URL(target);
        try {
          const res = await fetch(target, {
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; ReelsCinePlus/1.0)",
              Referer: "https://reelscine.site/",
              Origin: "https://reelscine.site",
            },
          });
          const contentType = res.headers.get("content-type") ?? "application/octet-stream";
          const isManifest = contentType.includes("mpegurl") || target.endsWith(".m3u8");
          if (isManifest) {
            const text = await res.text();
            const rewritten = text
              .split("\n")
              .map((line) => {
                // Rewrite URI="..." inside tags
                const out = line.replace(/URI="([^"]+)"/g, (_m, uri) => {
                  try {
                    const abs = new URL(uri, base).href;
                    if (!isAllowed(abs)) return `URI="${uri}"`;
                    return `URI="${toProxy(abs, slug)}"`;
                  } catch {
                    return `URI="${uri}"`;
                  }
                });
                const trimmed = out.trim();
                if (trimmed && !trimmed.startsWith("#")) {
                  try {
                    const abs = new URL(trimmed, base).href;
                    if (isAllowed(abs)) return toProxy(abs, slug);
                  } catch {
                    /* keep */
                  }
                }
                return out;
              })
              .join("\n");
            return new Response(rewritten, {
              status: res.status,
              headers: {
                "Content-Type": "application/vnd.apple.mpegurl",
                "Access-Control-Allow-Origin": "*",
              },
            });
          }
          const buf = await res.arrayBuffer();
          return new Response(buf, {
            status: res.status,
            headers: { "Content-Type": contentType, "Access-Control-Allow-Origin": "*" },
          });
        } catch (e) {
          return new Response(String(e), { status: 502 });
        }
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";

function jsonResponse(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/admin-auth")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { hasAdminSession, isAdminAuthConfigured } = await import("@/lib/admin-auth.server");
        if (!isAdminAuthConfigured())
          return jsonResponse("A senha de administrador não está configurada.", 503);
        return (await hasAdminSession(request))
          ? new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } })
          : jsonResponse("Não autenticado.", 401);
      },
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const origin = request.headers.get("origin");
        if (origin && origin !== url.origin) return jsonResponse("Origem inválida.", 403);
        const {
          ADMIN_SESSION_COOKIE,
          createAdminSessionValue,
          isAdminAuthConfigured,
          isAdminPasswordValid,
        } = await import("@/lib/admin-auth.server");
        if (!isAdminAuthConfigured())
          return jsonResponse("A senha de administrador não está configurada.", 503);

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return jsonResponse("Requisição inválida.", 400);
        }

        const password =
          body &&
          typeof body === "object" &&
          "password" in body &&
          typeof body.password === "string"
            ? body.password
            : "";
        if (!isAdminPasswordValid(password)) return jsonResponse("Senha incorreta.", 401);

        const session = await createAdminSessionValue();
        const secure = url.protocol === "https:" ? "; Secure" : "";
        return new Response(null, {
          status: 204,
          headers: {
            "Cache-Control": "no-store",
            "Set-Cookie": `${ADMIN_SESSION_COOKIE}=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secure}`,
          },
        });
      },
      DELETE: async ({ request }) => {
        const { ADMIN_SESSION_COOKIE } = await import("@/lib/admin-auth.server");
        const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
        return new Response(null, {
          status: 204,
          headers: {
            "Cache-Control": "no-store",
            "Set-Cookie": `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`,
          },
        });
      },
    },
  },
});

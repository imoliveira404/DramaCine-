/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { syncStart, syncBatch, syncFinish } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});

type AuthState = "checking" | "locked" | "authenticated" | "unconfigured";

function AdminPage() {
  const [log, setLog] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin-auth", { cache: "no-store" })
      .then((response) => {
        if (!active) return;
        setAuthState(
          response.status === 503 ? "unconfigured" : response.ok ? "authenticated" : "locked",
        );
      })
      .catch(() => {
        if (active) {
          setAuthState("locked");
          setError("Não foi possível verificar a sessão. Tente novamente.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch("/api/admin-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        setPassword("");
        setAuthState("authenticated");
        return;
      }

      let body: { error?: string };
      try {
        body = (await response.json()) as { error?: string };
      } catch {
        setError("Não foi possível validar a senha.");
        return;
      }
      setError(body.error ?? "Não foi possível validar a senha.");
      if (response.status === 503) setAuthState("unconfigured");
    } catch {
      setError("Não foi possível conectar ao servidor.");
    }
  }

  async function logout() {
    try {
      const response = await fetch("/api/admin-auth", { method: "DELETE" });
      if (!response.ok) {
        setError("Não foi possível encerrar a sessão.");
        return;
      }
      setLog([]);
      setError("");
      setAuthState("locked");
    } catch {
      setError("Não foi possível encerrar a sessão.");
    }
  }

  async function runSync() {
    setRunning(true);
    setLog([]);
    try {
      const start = await syncStart();
      setLog((l) => [...l, `Iniciado: ${start.total} séries`]);
      const slugs = start.slugs as string[];
      const batchSize = 5;
      for (let i = 0; i < slugs.length; i += batchSize) {
        const batch = slugs.slice(i, i + batchSize);
        const res = await syncBatch({ data: { logId: start.logId, slugs: batch } });
        setLog((l) => [
          ...l,
          `Lote ${Math.floor(i / batchSize) + 1}: ${res.results.filter((r: any) => r.ok).length}/${batch.length} ok`,
        ]);
      }
      const finish = await syncFinish({ data: { logId: start.logId } });
      setLog((l) => [...l, `Finalizado: ${finish.status}`]);
    } catch (e) {
      setLog((l) => [...l, `Erro: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">Painel Admin</h1>
      {authState === "checking" ? (
        <p className="text-sm text-muted-foreground">Verificando sessão...</p>
      ) : authState === "unconfigured" ? (
        <p role="alert" className="text-sm text-destructive">
          A autenticação do administrador não está configurada no servidor.
        </p>
      ) : authState === "locked" ? (
        <form onSubmit={login} className="max-w-sm space-y-4">
          <div className="space-y-2">
            <label htmlFor="admin-password" className="text-sm font-medium">
              Senha de administrador
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit">Entrar</Button>
        </form>
      ) : (
        <>
          <div className="flex gap-2">
            <Button onClick={runSync} disabled={running}>
              {running ? "Sincronizando..." : "Sincronizar catálogo"}
            </Button>
            <Button variant="outline" onClick={logout} disabled={running}>
              Sair
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="rounded-lg border border-border bg-card p-4 font-mono text-xs">
            {log.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getCatalog } from "@/lib/catalog.api";
import { TitleCard } from "@/components/TitleCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { CatalogTitle } from "@/lib/catalog-types";

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, any>) => ({
    q: typeof search["q"] === "string" ? search["q"] : "",
  }),
  component: SearchPage,
});

function SearchPage() {
  const search = Route.useSearch();
  const q = search["q"];
  const navigate = useNavigate();
  const [term, setTerm] = useState(q);
  const { data } = useQuery({ queryKey: ["catalog"], queryFn: getCatalog, staleTime: 5 * 60_000 });

  const filtered = (data?.titles ?? []).filter((t: CatalogTitle) =>
    term.trim() === "" ? true : t.title.toLowerCase().includes(term.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigate({ to: "/search", search: { q: term } });
        }}
        className="flex gap-2"
      >
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Buscar séries..."
        />
        <Button type="submit">Buscar</Button>
      </form>
      <div className="flex flex-wrap gap-3">
        {filtered.map((t: CatalogTitle) => (
          <TitleCard key={t.id} title={t} className="w-32 md:w-40" />
        ))}
      </div>
      {!filtered.length && <p className="text-muted-foreground">Nenhum resultado.</p>}
    </div>
  );
}

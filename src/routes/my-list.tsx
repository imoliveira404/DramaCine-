/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getTitle } from "@/lib/catalog.api";
import { TitleCard } from "@/components/TitleCard";
import type { CatalogTitle } from "@/lib/catalog-types";

const STORAGE_KEY = "reelscine-watchlist";

function getSlugs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export const Route = createFileRoute("/my-list")({
  component: MyListPage,
});

function MyListPage() {
  const slugs = getSlugs();
  const { data } = useQuery({
    queryKey: ["my-list", slugs],
    queryFn: async () => {
      const titles: CatalogTitle[] = [];
      for (const slug of slugs) {
        const t = await getTitle({ data: { slug } });
        if (t) titles.push(t as any);
      }
      return titles;
    },
    enabled: slugs.length > 0,
  });

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">Minha Lista</h1>
      <div className="flex flex-wrap gap-3">
        {(data ?? []).map((t) => (
          <TitleCard key={t.id} title={t} className="w-32 md:w-40" />
        ))}
      </div>
      {!slugs.length && <p className="text-muted-foreground">Sua lista está vazia.</p>}
    </div>
  );
}

export function addToWatchlist(slug: string) {
  const slugs = getSlugs();
  if (!slugs.includes(slug)) {
    slugs.push(slug);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slugs));
  }
}

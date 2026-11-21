/* eslint-disable @typescript-eslint/no-explicit-any */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Play, Info } from "lucide-react";
import { getCatalog } from "@/lib/catalog.api";
import { TitleCard } from "@/components/TitleCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CatalogTitle } from "@/lib/catalog-types";

export const Route = createFileRoute("/")({
  component: Index,
});

function Hero({ title }: { title: CatalogTitle }) {
  const bg = title.banner_url || title.poster_url;
  return (
    <section className="relative h-[70vh] min-h-[420px] w-full overflow-hidden">
      {bg && (
        <img src={bg} alt={title.title} className="absolute inset-0 h-full w-full object-cover" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-background via-background/70 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
      <div className="relative z-10 flex h-full max-w-2xl flex-col justify-end gap-4 p-6 md:p-12">
        <h1 className="font-display text-4xl font-bold leading-tight md:text-6xl">{title.title}</h1>
        {title.description && (
          <p className="line-clamp-3 text-sm text-muted-foreground md:text-base">
            {title.description}
          </p>
        )}
        <div className="flex gap-3">
          <Button asChild size="lg">
            <Link to="/series/$slug" params={{ slug: title.slug }}>
              <Play className="mr-2 h-5 w-5 fill-current" /> Assistir
            </Link>
          </Button>
          <Button asChild variant="secondary" size="lg">
            <Link to="/series/$slug" params={{ slug: title.slug }}>
              <Info className="mr-2 h-5 w-5" /> Mais info
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function CarouselRow({ title, items }: { title: string; items: CatalogTitle[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-3 px-4 md:px-8">
      <h2 className="text-lg font-semibold md:text-xl">{title}</h2>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {items.map((t) => (
          <TitleCard key={t.id} title={t} className="w-32 md:w-40" />
        ))}
      </div>
    </div>
  );
}

export default function Index() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["catalog"],
    queryFn: getCatalog,
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Não foi possível carregar o catálogo.
      </div>
    );
  }

  const hero = data.titles.find((t) => t.hero_rank != null) ?? data.titles[0];
  const trending = [...data.titles].sort(
    (a, b) => (a.popularity_rank ?? 9999) - (b.popularity_rank ?? 9999),
  );
  const byCat = new Map<string, CatalogTitle[]>();
  for (const t of data.titles) {
    for (const c of t.categories) {
      if (!byCat.has(c)) byCat.set(c, []);
      byCat.get(c)!.push(t);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {hero && <Hero title={hero} />}
      <div className={cn("space-y-8 py-8", hero ? "-mt-16" : "")}>
        <CarouselRow title="Em Alta" items={trending.slice(0, 30)} />
        {data.categories.map((c) => (
          <CarouselRow key={c.slug} title={c.name} items={(byCat.get(c.slug) ?? []).slice(0, 30)} />
        ))}
      </div>
    </div>
  );
}

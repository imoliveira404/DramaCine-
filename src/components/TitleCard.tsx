import { Link } from "@tanstack/react-router";
import type { CatalogTitle } from "@/lib/catalog-types";
import { cn } from "@/lib/utils";

export function TitleCard({ title, className }: { title: CatalogTitle; className?: string }) {
  return (
    <Link
      to="/series/$slug"
      params={{ slug: title.slug }}
      className={cn("group block shrink-0", className)}
    >
      <div className="relative overflow-hidden rounded-lg bg-card shadow-poster">
        {title.poster_url ? (
          <img
            src={title.poster_url}
            alt={title.title}
            loading="lazy"
            className="aspect-[2/3] w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex aspect-[2/3] w-full items-center justify-center bg-muted text-muted-foreground">
            {title.title}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-background/90 to-transparent p-2">
          <p className="truncate text-sm font-medium text-foreground">{title.title}</p>
        </div>
      </div>
    </Link>
  );
}

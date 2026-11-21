import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { getTitle } from "@/lib/catalog.api";
import { getPlayback } from "@/lib/playback.functions";
import { VideoPlayer } from "@/components/VideoPlayer";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { addToWatchlist } from "@/routes/my-list";
import type { TitleDetail } from "@/lib/catalog-types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const checkoutUrl = import.meta.env["VITE_CHECKOUT_URL"];

export const Route = createFileRoute("/series/$slug")({
  component: SeriesPage,
});

function SeriesPage() {
  const { slug } = Route.useParams();
  const { data: title, isLoading } = useQuery({
    queryKey: ["title", slug],
    queryFn: () => getTitle({ data: { slug } }),
    staleTime: 5 * 60_000,
  });
  const [player, setPlayer] = useState<{ url: string; orientation: string } | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!title) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Série não encontrada.
      </div>
    );
  }

  const fullSeries = title.episodes.find((e) => e.kind === "full_series");

  async function play() {
    const res = await getPlayback({ data: { slug } });
    if (!res.ok) {
      if (res.code === "locked") {
        setPaywallOpen(true);
        return;
      }
      alert(res.message);
      return;
    }
    setPlayer({ url: res.manifestUrl, orientation: res.orientation });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="relative h-[50vh] min-h-[320px] w-full overflow-hidden">
        {(title.banner_url || title.poster_url) && (
          <img
            src={title.banner_url || title.poster_url!}
            alt={title.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
        <div className="relative z-10 flex h-full items-end p-6 md:p-12">
          <div>
            <h1 className="font-display text-3xl font-bold md:text-5xl">{title.title}</h1>
            <div className="mt-2 flex flex-wrap gap-2 text-sm text-muted-foreground">
              {title.genres?.map((g: string) => (
                <span key={g} className="rounded bg-muted px-2 py-0.5">
                  {g}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="space-y-6 p-6 md:p-12">
        {title.description && (
          <p className="max-w-3xl text-sm text-muted-foreground md:text-base">
            {title.description}
          </p>
        )}
        {fullSeries && fullSeries.is_playable && (
          <Button size="lg" onClick={play}>
            <Play className="mr-2 h-5 w-5 fill-current" /> Assistir série completa
          </Button>
        )}
        <Button variant="secondary" onClick={() => addToWatchlist(slug)}>
          + Minha Lista
        </Button>
        {player && <VideoPlayer src={player.url} orientation={player.orientation} slug={slug} />}
        <Dialog open={paywallOpen} onOpenChange={setPaywallOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Desbloqueie todo o catálogo</DialogTitle>
              <DialogDescription>
                Uma compra, acesso vitalício a todas as séries do site.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-card p-5 text-center">
                <p className="text-sm text-muted-foreground">Pagamento único</p>
                <p className="mt-1 text-4xl font-bold">R$ 29,90</p>
                <p className="mt-2 text-sm text-muted-foreground">Acesso vitalício ao catálogo</p>
              </div>
              {checkoutUrl ? (
                <Button asChild className="w-full">
                  <a href={checkoutUrl} target="_blank" rel="noopener noreferrer">
                    Comprar acesso vitalício
                  </a>
                </Button>
              ) : (
                <Button className="w-full" disabled>
                  Checkout ainda não configurado
                </Button>
              )}
              <p className="text-center text-xs text-muted-foreground">
                Após a compra, use o link de liberação fornecido para ativar o acesso neste
                navegador.
              </p>
            </div>
          </DialogContent>
        </Dialog>
        <Link to="/" className="text-sm text-primary hover:underline">
          ← Voltar
        </Link>
      </div>
    </div>
  );
}

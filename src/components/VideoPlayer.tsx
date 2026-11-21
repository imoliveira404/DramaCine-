import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

export function VideoPlayer({
  src,
  orientation,
  slug,
}: {
  src: string;
  orientation: string;
  slug: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const proxied = `/api/proxy?slug=${encodeURIComponent(slug)}&url=${encodeURIComponent(src)}`;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    setMessage(null);
    const h264Supported =
      typeof MediaSource !== "undefined" &&
      MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001e,mp4a.40.2"');
    if (Hls.isSupported() && h264Supported) {
      const hls = new Hls();
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {
          setMessage("Clique no player para iniciar a reprodução.");
        });
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        setMessage(
          data.type === Hls.ErrorTypes.MEDIA_ERROR
            ? "Este navegador não consegue decodificar o vídeo. Tente um navegador com suporte a H.264."
            : "Não foi possível carregar o vídeo. Tente novamente mais tarde.",
        );
      });
      hls.loadSource(proxied);
      hls.attachMedia(video);
      return () => hls.destroy();
    }
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = proxied;
      return;
    }

    setMessage(
      "Este navegador não suporta o formato de vídeo H.264 desta série. Tente outro navegador ou dispositivo.",
    );
  }, [proxied]);

  const isVertical = orientation === "vertical";

  return (
    <div className={isVertical ? "mx-auto aspect-[9/16] max-w-sm" : "aspect-video w-full"}>
      <video
        ref={ref}
        controls
        autoPlay
        playsInline
        className="h-full w-full rounded-lg bg-black"
      />
      {message && (
        <p role="status" className="mt-3 text-center text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}

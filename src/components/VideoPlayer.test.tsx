import { render, screen } from "@testing-library/react";
import Hls from "hls.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VideoPlayer } from "./VideoPlayer";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("VideoPlayer", () => {
  it("explains when the browser cannot play HLS or the series codec", async () => {
    vi.spyOn(Hls, "isSupported").mockReturnValue(false);

    render(
      <VideoPlayer
        src="https://video.example/playlist.m3u8"
        orientation="vertical"
        slug="series"
      />,
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      /não suporta o formato de vídeo H\.264/i,
    );
  });
});

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import type { DeckSlideData } from "./deck";
import deckCss from "./deck/deck.css?raw";

const WIDTH = 1920;
const HEIGHT = 1080;

const wantsLessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Draws one fixed 1920×1080 slide, scaled to the window. The shadow root keeps the deck's CSS and the site's CSS apart. */
export default function DeckSlide({
  slide,
  step,
  muted,
  onSoundBlocked,
}: {
  slide: DeckSlideData;
  step: number;
  muted: boolean;
  onSoundBlocked: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [scale, setScale] = useState(() => Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT));

  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${deckCss}</style>${slide.html}`;
    // SMIL clocks in the drawings pause for viewers who asked for less motion.
    if (wantsLessMotion()) root.querySelectorAll("svg").forEach((svg) => svg.pauseAnimations());
    return () => root.querySelectorAll("video").forEach((video) => video.pause());
  }, [slide]);

  const play = useCallback(() => {
    const video = hostRef.current?.shadowRoot?.querySelector("video");
    video
      ?.play()
      .then(() => setWaiting(false))
      .catch((error: DOMException) => {
        if (error.name !== "NotAllowedError") return;
        if (video.muted) setWaiting(true);
        else onSoundBlocked();
      });
  }, [onSoundBlocked]);

  // A video plays once and stops on its last frame. It waits for a click if the viewer asked for less motion.
  useEffect(() => {
    const video = hostRef.current?.shadowRoot?.querySelector("video");
    if (!video) return;
    video.muted = muted;
    if (!video.paused || video.ended) return;
    if (wantsLessMotion()) setWaiting(true);
    else play();
  }, [slide, muted, play]);

  useLayoutEffect(() => {
    hostRef.current?.shadowRoot
      ?.querySelectorAll(".fragment")
      .forEach((fragment, i) => fragment.classList.toggle("visible", i < step));
  }, [slide, step]);

  return (
    <>
      <div
        ref={hostRef}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: WIDTH,
          height: HEIGHT,
          marginLeft: -WIDTH / 2,
          marginTop: -HEIGHT / 2,
          transform: `scale(${scale})`,
        }}
      />
      {waiting && (
        <button
          type="button"
          onClick={play}
          aria-label="Lire la vidéo"
          className="tw-appearance-none tw-border-0 tw-p-0 tw-cursor-pointer tw-grid tw-place-items-center tw-absolute tw-inset-0 tw-m-auto tw-w-20 tw-h-20 tw-rounded-full tw-bg-white/90 tw-text-marcha-forest tw-shadow-md hover:tw-bg-white"
        >
          <Play size={32} />
        </button>
      )}
    </>
  );
}

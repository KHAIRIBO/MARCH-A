import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { ArrowLeft, ArrowRight, Maximize, Minimize, Volume2, VolumeX, X } from "lucide-react";
import { deck } from "./deck";
import DeckSlide from "./DeckSlide";
import "./presentation.css";

const TOTAL = deck.length;

type Position = { index: number; direction: number; step: number };

const slideVariants: Variants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? "6%" : "-6%",
    scale: 1.035,
  }),
  center: {
    opacity: 1,
    x: "0%",
    scale: 1,
    transition: { duration: 0.75, ease: [0.22, 0.8, 0.3, 1] },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? "-6%" : "6%",
    scale: 0.97,
    transition: { duration: 0.5, ease: [0.4, 0, 1, 1] },
  }),
};

function IconButton({
  onClick,
  disabled,
  label,
  className = "",
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`tw-appearance-none tw-border-0 tw-p-0 tw-cursor-pointer tw-grid tw-place-items-center tw-transition disabled:tw-opacity-0 disabled:tw-pointer-events-none ${className}`}
    >
      {children}
    </button>
  );
}

export default function PresentationDeck({ onExit }: { onExit?: () => void }) {
  const [{ index, direction, step }, setPosition] = useState<Position>({ index: 0, direction: 0, step: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const muteSound = useCallback(() => setSoundOn(false), []);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const touchStartX = useRef<number | null>(null);

  const go = useCallback((delta: number) => {
    setPosition((current) => {
      // A slide shows its waiting blocks first, then the next slide comes.
      if (delta > 0 && current.step < deck[current.index].steps) return { ...current, step: current.step + 1 };
      const next = Math.min(Math.max(current.index + delta, 0), TOTAL - 1);
      if (next === current.index) return current;
      return { index: next, direction: delta, step: delta < 0 ? deck[next].steps : 0 };
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " " || event.key === "Spacebar") {
        event.preventDefault();
        go(1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      rootRef.current?.requestFullscreen().catch(() => {});
    }
  };

  const onTouchStart = (event: TouchEvent) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    if (touchStartX.current === null) return;
    const deltaX = (event.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    if (Math.abs(deltaX) > 48) go(deltaX < 0 ? 1 : -1);
    touchStartX.current = null;
  };

  const slide = deck[index];
  const progress = ((index + 1) / TOTAL) * 100;

  return (
    <div
      ref={rootRef}
      className="tw-fixed tw-inset-0 tw-z-[9999] tw-bg-marcha-cream tw-text-marcha-ink mp-noscroll tw-select-none tw-font-body"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="tw-absolute tw-inset-x-0 tw-top-0 tw-h-[3px] tw-bg-marcha-forest/10 tw-z-30">
        <motion.div
          className="tw-h-full tw-bg-gradient-to-r tw-from-marcha-green tw-to-marcha-lime"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </div>

      <AnimatePresence custom={direction} initial={false}>
        <motion.div
          key={index}
          custom={direction}
          variants={slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          className="tw-absolute tw-inset-0 tw-w-screen tw-h-[100dvh] tw-overflow-hidden"
          style={{ backgroundColor: slide.background }}
        >
          <DeckSlide slide={slide} step={step} muted={!soundOn} onSoundBlocked={muteSound} />
        </motion.div>
      </AnimatePresence>

      <div className="tw-absolute tw-top-5 tw-right-6 tw-z-30 tw-flex tw-items-center tw-gap-2.5">
        <span className="tw-font-display tw-text-xs sm:tw-text-sm tw-font-bold tw-tracking-wide tw-text-marcha-forest tw-bg-white/80 tw-backdrop-blur tw-px-3 tw-py-1.5 tw-rounded-full tw-shadow-sm">
          {String(index + 1).padStart(2, "0")} / {String(TOTAL).padStart(2, "0")}
        </span>
        {slide.html.includes("<video") && (
          <IconButton
            onClick={() => setSoundOn((on) => !on)}
            label={soundOn ? "Couper le son" : "Activer le son"}
            className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-white/80 tw-backdrop-blur tw-text-marcha-forest tw-shadow-sm hover:tw-bg-white"
          >
            {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </IconButton>
        )}
        <IconButton
          onClick={toggleFullscreen}
          label={isFullscreen ? "Quitter le plein écran" : "Passer en plein écran"}
          className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-white/80 tw-backdrop-blur tw-text-marcha-forest tw-shadow-sm hover:tw-bg-white"
        >
          {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
        </IconButton>
        {onExit && (
          <IconButton
            onClick={onExit}
            label="Fermer la présentation"
            className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-white/80 tw-backdrop-blur tw-text-marcha-ink/70 tw-shadow-sm hover:tw-bg-white"
          >
            <X size={15} />
          </IconButton>
        )}
      </div>

      <p className="tw-m-0 tw-hidden portrait:tw-block sm:portrait:tw-hidden tw-absolute tw-inset-x-0 tw-bottom-16 tw-z-30 tw-text-center tw-text-sm tw-font-semibold tw-text-marcha-ink tw-pointer-events-none">
        <span className="tw-bg-white/80 tw-px-3 tw-py-1.5 tw-rounded-full">Tournez le téléphone pour agrandir</span>
      </p>

      <IconButton
        onClick={() => go(-1)}
        disabled={index === 0}
        label="Diapositive précédente"
        className="tw-absolute tw-left-3 tw-bottom-3 sm:tw-left-6 sm:tw-bottom-auto sm:tw-top-1/2 sm:-tw-translate-y-1/2 tw-z-30 tw-w-9 tw-h-9 sm:tw-w-12 sm:tw-h-12 tw-rounded-full tw-bg-white/80 tw-backdrop-blur tw-text-marcha-forest tw-shadow-md hover:tw-bg-white"
      >
        <ArrowLeft size={17} />
      </IconButton>
      <IconButton
        onClick={() => go(1)}
        disabled={index === TOTAL - 1}
        label="Diapositive suivante"
        className="tw-absolute tw-right-3 tw-bottom-3 sm:tw-right-6 sm:tw-bottom-auto sm:tw-top-1/2 sm:-tw-translate-y-1/2 tw-z-30 tw-w-9 tw-h-9 sm:tw-w-12 sm:tw-h-12 tw-rounded-full tw-bg-marcha-green tw-text-white tw-shadow-md hover:tw-bg-marcha-forest"
      >
        <ArrowRight size={17} />
      </IconButton>
    </div>
  );
}

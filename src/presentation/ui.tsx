import type { ReactNode } from "react";
import { motion, type Variants } from "framer-motion";
import type { LucideIcon } from "lucide-react";

export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 28 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 0.8, 0.3, 1] } },
};

export const fadeScale: Variants = {
  hidden: { opacity: 0, scale: 0.9 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.55, ease: [0.22, 0.8, 0.3, 1] } },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.8 } },
};

export function SlideShell({
  children,
  className = "",
  dark = false,
}: {
  children: ReactNode;
  className?: string;
  dark?: boolean;
}) {
  return (
    <div
      className={`tw-relative tw-w-full tw-h-full tw-overflow-hidden tw-font-body ${
        dark ? "tw-text-white" : "tw-text-marcha-ink"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function SlideBody({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      className={`tw-relative tw-z-10 tw-h-full tw-w-full tw-flex tw-flex-col tw-px-[5%] tw-pt-16 tw-pb-6 sm:tw-px-[8%] sm:tw-py-[6%] tw-overflow-hidden ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function Eyebrow({
  children,
  dark = false,
  className = "",
}: {
  children: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <motion.span
      variants={fadeUp}
      className={`tw-inline-flex tw-w-fit tw-items-center tw-gap-2 tw-rounded-full tw-px-3.5 tw-py-1.5 tw-text-[11px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-[0.18em] ${
        dark
          ? "tw-bg-white/15 tw-text-white tw-backdrop-blur"
          : "tw-bg-marcha-pale tw-text-marcha-forest"
      } ${className}`}
    >
      {children}
    </motion.span>
  );
}

export function SlideNumber({ n, dark = false }: { n: number; dark?: boolean }) {
  return (
    <div
      className={`tw-hidden sm:tw-block tw-absolute tw-bottom-6 tw-left-[6%] sm:tw-left-[8%] tw-font-display tw-text-xs tw-font-bold tw-tracking-widest tw-z-10 ${
        dark ? "tw-text-white/50" : "tw-text-marcha-muted"
      }`}
    >
      {String(n).padStart(2, "0")}
    </div>
  );
}

export function Heading({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.h1
      variants={fadeUp}
      className={`tw-font-display tw-font-extrabold tw-leading-[1.08] tw-tracking-tight tw-text-[clamp(21px,4.6vw,56px)] ${className}`}
    >
      {children}
    </motion.h1>
  );
}

export function SubHeading({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.p
      variants={fadeUp}
      className={`tw-max-w-2xl tw-text-[clamp(14px,1.3vw,19px)] tw-leading-relaxed tw-font-medium tw-opacity-80 ${className}`}
    >
      {children}
    </motion.p>
  );
}

const iconToneClasses: Record<string, string> = {
  green: "tw-bg-marcha-green tw-text-white",
  forest: "tw-bg-marcha-forest tw-text-white",
  pale: "tw-bg-marcha-pale tw-text-marcha-forest",
  white: "tw-bg-white tw-text-marcha-forest",
  soft: "tw-bg-marcha-soft/20 tw-text-marcha-green",
  lime: "tw-bg-marcha-lime/25 tw-text-marcha-forest",
};

export function IconTile({
  icon: Icon,
  tone = "green",
  size = 22,
}: {
  icon: LucideIcon;
  tone?: "green" | "forest" | "pale" | "white" | "soft" | "lime";
  size?: number;
}) {
  return (
    <div
      className={`tw-grid tw-place-items-center tw-w-9 tw-h-9 sm:tw-w-12 sm:tw-h-12 tw-rounded-xl sm:tw-rounded-2xl tw-shadow-sm ${iconToneClasses[tone]}`}
    >
      <Icon size={size} strokeWidth={2.1} />
    </div>
  );
}

export function StatCard({
  value,
  label,
  icon: Icon,
  dark = false,
}: {
  value: string;
  label: string;
  icon?: LucideIcon;
  dark?: boolean;
}) {
  return (
    <motion.div
      variants={fadeUp}
      className={`tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2 tw-rounded-xl sm:tw-rounded-2xl tw-p-3.5 sm:tw-p-6 tw-border ${
        dark
          ? "tw-border-white/15 tw-bg-white/10 tw-backdrop-blur"
          : "tw-border-marcha-pale tw-bg-white tw-shadow-[0_8px_30px_rgba(18,61,43,0.06)]"
      }`}
    >
      {Icon && <Icon size={18} />}
      <span className="tw-font-display tw-text-[clamp(22px,2.6vw,38px)] tw-font-extrabold tw-leading-none">
        {value}
      </span>
      <span className="tw-text-xs sm:tw-text-sm tw-font-semibold tw-opacity-70">{label}</span>
    </motion.div>
  );
}

export function Card({
  children,
  className = "",
  tone = "light",
}: {
  children: ReactNode;
  className?: string;
  tone?: "light" | "forest";
}) {
  const toneClasses =
    tone === "forest"
      ? "tw-bg-marcha-forest tw-text-white tw-border-white/10"
      : "tw-bg-white tw-border-marcha-pale";
  return (
    <motion.div
      variants={fadeUp}
      className={`tw-rounded-xl sm:tw-rounded-2xl tw-border tw-shadow-[0_8px_30px_rgba(18,61,43,0.06)] tw-p-3.5 sm:tw-p-6 ${toneClasses} ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function ImageFrame({
  src,
  alt,
  className = "",
  objectPosition = "center",
  rounded = "tw-rounded-[28px]",
}: {
  src: string;
  alt: string;
  className?: string;
  objectPosition?: string;
  rounded?: string;
}) {
  return (
    <motion.div
      variants={fadeScale}
      className={`tw-relative tw-overflow-hidden tw-shadow-[0_30px_60px_rgba(18,61,43,0.22)] ${rounded} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        className="tw-h-full tw-w-full tw-object-cover mp-kenburns"
        style={{ objectPosition }}
      />
      <div className="tw-absolute tw-inset-0 tw-rounded-[inherit] tw-ring-1 tw-ring-inset tw-ring-white/40" />
    </motion.div>
  );
}

export function Pill({
  children,
  tone = "pale",
}: {
  children: ReactNode;
  tone?: "pale" | "green" | "forest" | "outline";
}) {
  const toneClasses: Record<string, string> = {
    pale: "tw-bg-marcha-pale tw-text-marcha-forest",
    green: "tw-bg-marcha-green tw-text-white",
    forest: "tw-bg-marcha-forest tw-text-white",
    outline: "tw-bg-transparent tw-text-marcha-muted tw-border tw-border-marcha-muted/30",
  };
  return (
    <span
      className={`tw-inline-flex tw-items-center tw-gap-1.5 tw-rounded-full tw-px-3 tw-py-1 tw-text-[11px] tw-font-bold tw-uppercase tw-tracking-wide ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}

/**
 * Explicitly tags a claim as current reality vs. a proposal vs. long-term
 * vision, per the brief's requirement to never blur the three.
 */
export function StatusTag({ status }: { status: "live" | "next" | "vision" }) {
  const config = {
    live: { label: "Déjà en place", tone: "green" as const },
    next: { label: "Prochaine étape", tone: "pale" as const },
    vision: { label: "Vision long terme", tone: "outline" as const },
  }[status];
  return <Pill tone={config.tone}>{config.label}</Pill>;
}

export function OrgNode({
  icon: Icon,
  title,
  text,
  tone = "core",
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  tone?: "core" | "partner" | "auto";
}) {
  const toneClasses = {
    core: "tw-bg-marcha-forest tw-text-white tw-border-marcha-forest",
    partner: "tw-bg-white tw-text-marcha-ink tw-border-marcha-muted/40 tw-border-dashed",
    auto: "tw-bg-marcha-green/10 tw-text-marcha-forest tw-border-marcha-green/30",
  }[tone];
  return (
    <motion.div
      variants={fadeUp}
      className={`tw-rounded-xl sm:tw-rounded-2xl tw-border-2 tw-p-3 sm:tw-p-4 tw-flex tw-flex-col tw-items-center tw-text-center tw-gap-1.5 sm:tw-gap-2 tw-w-full ${toneClasses}`}
    >
      <Icon size={18} />
      <span className="tw-font-display tw-font-bold tw-text-[11px] sm:tw-text-sm tw-leading-tight">{title}</span>
      <span className="tw-text-[9px] sm:tw-text-xs tw-opacity-75 tw-leading-snug">{text}</span>
    </motion.div>
  );
}

export function AnimatedBlobs() {
  return (
    <div className="tw-absolute tw-inset-0 tw-pointer-events-none tw-overflow-hidden" aria-hidden="true">
      <motion.div
        className="tw-absolute -tw-top-24 -tw-left-24 tw-w-[420px] tw-h-[420px] tw-rounded-full tw-bg-marcha-pale tw-opacity-70 tw-blur-3xl"
        animate={{ x: [0, 30, -10, 0], y: [0, 20, -15, 0] }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="tw-absolute -tw-bottom-32 -tw-right-16 tw-w-[460px] tw-h-[460px] tw-rounded-full tw-bg-marcha-lime/20 tw-blur-3xl"
        animate={{ x: [0, -25, 15, 0], y: [0, -20, 10, 0] }}
        transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

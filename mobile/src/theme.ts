import { useColorScheme } from "react-native";

// MARCHA brand colors (same as tailwind.config.js on the website).
export const brand = {
  forest: "#123D2B",
  green: "#218653",
  soft: "#68B984",
  lime: "#B5D96B",
  cream: "#F7F6EF",
  ink: "#17231D",
  muted: "#5B6B62",
  pale: "#E6EEE7",
  white: "#FFFFFF",
  danger: "#B3261E",
  orange: "#F3741A",
};

export type Palette = {
  background: string;
  surface: string;
  /** Neutral fill: pressed rows, icon circles. */
  surfaceAlt: string;
  /** Pale green fill: action tiles, the success circle, the NFC rings. */
  tint: string;
  text: string;
  textMuted: string;
  /** Main buttons, links, active tab. */
  primary: string;
  onPrimary: string;
  accent: string;
  border: string;
  danger: string;
  credit: string;
  debit: string;
  hero: string;
  onHero: string;
  /** The logo's orange: accents, never body text. */
  warm: string;
  /** The logo's own cream: the logo always sits on it, in light and dark mode. */
};

// « Pro et simple »: white (or near black), thin borders, MARCHA green only where it matters.
export const palettes: Record<"light" | "dark", Palette> = {
  light: {
    background: brand.white,
    surface: brand.white,
    surfaceAlt: "#F2F5F3",
    tint: "#EEF5F1",
    text: "#0F1A14",
    textMuted: "#66736C",
    primary: "#1E7A4C",
    onPrimary: brand.white,
    accent: "#E3F2E8",
    border: "#E4E9E6",
    danger: brand.danger,
    credit: "#1E7A4C",
    debit: "#0F1A14",
    hero: "#1E7A4C",
    onHero: brand.white,
    warm: brand.orange,
  },
  dark: {
    background: "#0B110E",
    surface: "#101915",
    surfaceAlt: "#15211B",
    tint: "#15211B",
    text: "#EEF3EF",
    textMuted: "#9AA8A0",
    primary: "#7FCB9C",
    onPrimary: "#0B110E",
    accent: "#16301F",
    border: "#1F2C26",
    danger: "#F2B8B5",
    credit: "#7FCB9C",
    debit: "#EEF3EF",
    hero: "#7FCB9C",
    onHero: "#0B110E",
    warm: "#F7934C",
  },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 12, lg: 16, pill: 999 };

export function usePalette(): Palette {
  return palettes[useColorScheme() === "dark" ? "dark" : "light"];
}

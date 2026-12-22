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
  logoCream: "#FEF4DC",
};

export type Palette = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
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
  logoSurface: string;
};

export const palettes: Record<"light" | "dark", Palette> = {
  light: {
    background: brand.cream,
    surface: brand.white,
    surfaceAlt: brand.pale,
    text: brand.ink,
    textMuted: brand.muted,
    primary: brand.green,
    onPrimary: brand.white,
    accent: brand.lime,
    border: "#D9E2DB",
    danger: brand.danger,
    credit: brand.green,
    debit: brand.ink,
    hero: brand.forest,
    onHero: brand.cream,
    warm: brand.orange,
    logoSurface: brand.logoCream,
  },
  dark: {
    background: "#0C1A13",
    surface: "#13261C",
    surfaceAlt: "#1B3326",
    text: "#EEF3EF",
    textMuted: "#A3B5AA",
    primary: brand.soft,
    onPrimary: "#0C1A13",
    accent: brand.lime,
    border: "#25402F",
    danger: "#F2B8B5",
    credit: brand.soft,
    debit: "#EEF3EF",
    hero: "#174A33",
    onHero: brand.cream,
    warm: "#F7934C",
    logoSurface: brand.logoCream,
  },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };

export function usePalette(): Palette {
  return palettes[useColorScheme() === "dark" ? "dark" : "light"];
}

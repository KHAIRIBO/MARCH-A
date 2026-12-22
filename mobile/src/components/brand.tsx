// The MARCHA logo, always on its own cream so it looks the same in light and dark mode.
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { spacing, usePalette } from "@/theme";

const logo = { source: require("../../assets/images/marcha-logo.jpg"), ratio: 900 / 642 };
const mark = { source: require("../../assets/images/marcha-mark.png"), ratio: 908 / 487 };

/** The full logo with its tagline, on a rounded cream card. */
export function LogoCard({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: palette.logoSurface }, style]}>
      <Image source={logo.source} style={{ height, width: Math.round(height * logo.ratio) }} resizeMode="contain"
        accessible accessibilityRole="image" accessibilityLabel="MARCHA" />
    </View>
  );
}

/** The cart alone (transparent), for headers. */
export function MarchaMark({ height }: { height: number }) {
  return <Image source={mark.source} style={{ height, width: Math.round(height * mark.ratio) }} resizeMode="contain"
    accessible accessibilityRole="image" accessibilityLabel="MARCHA" />;
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, alignItems: "center", paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderCurve: "continuous" },
});


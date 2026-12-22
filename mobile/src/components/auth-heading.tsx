import { StyleSheet, View } from "react-native";
import { MarchaMark } from "@/components/brand";
import { Khairi } from "@/components/khairi";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** Top of the login and sign-up screens: the mark, the title, one line of help and a small Khairi. */
export function AuthHeading({ title, subtitle }: { title: string; subtitle: string }) {
  const palette = usePalette();
  return (
    <View style={styles.wrap}>
      <MarchaMark height={30} />
      <View style={styles.row}>
        <View style={styles.text}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>{subtitle}</Text>
        </View>
        <Khairi pose="bust" height={84} motion="none" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xl, marginBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md },
  text: { flex: 1, gap: 6 },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
});

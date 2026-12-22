import { router } from "expo-router";
import { ChevronRight, Download } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { PressableScale } from "@/components/motion";
import { Text } from "@/components/text";
import { radius, spacing, usePalette } from "@/theme";
import { useAppUpdate } from "./update-context";

/** Home-screen card that appears when a newer version of the app is published. */
export function UpdateBanner() {
  const palette = usePalette();
  const { status, release } = useAppUpdate();
  if (status === "none" || !release) return null;
  const title = `Nouvelle version ${release.versionName} disponible`;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}. Mettre à jour`}
      onPress={() => router.push("/update")}
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.primary }]}
    >
      <View style={[styles.icon, { backgroundColor: palette.primary }]}>
        <Download size={22} color={palette.onPrimary} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: palette.textMuted }]}>Mettre à jour en un geste</Text>
      </View>
      <ChevronRight size={20} color={palette.textMuted} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.lg, borderWidth: 1.5, padding: spacing.lg },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: "800" },
  subtitle: { fontSize: 13 },
});

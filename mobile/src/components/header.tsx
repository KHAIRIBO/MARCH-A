import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { usePalette } from "@/theme";

/** Screen title, centred; with a round back button except on the tab screens. */
export function Header({ title, back = true }: { title: string; back?: boolean }) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={[styles.back, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ChevronLeft size={22} color={palette.text} />
        </Pressable>
      ) : <View style={styles.spacer} />}
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]} numberOfLines={1}>{title}</Text>
      <View style={styles.spacer} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  spacer: { width: 40 },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "800" },
});

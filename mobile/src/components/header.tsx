import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

export function Header({ title }: { title: string }) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="Retour" hitSlop={12}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        style={[styles.back, { backgroundColor: palette.surfaceAlt }]}>
        <ArrowLeft size={20} color={palette.text} />
      </Pressable>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "800" },
});

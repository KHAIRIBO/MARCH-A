import { WifiOff } from "lucide-react-native";
import { Platform, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { Button } from "@/components/ui";
import { openNfcSettings, type NfcAvailability } from "@/nfc/nfc";
import { radius, spacing, usePalette } from "@/theme";

/** What to show instead of the tap animation when NFC is off or missing. */
export function NfcOffNotice({ availability, fallback }: { availability: Exclude<NfcAvailability, "ready">; fallback: string }) {
  const palette = usePalette();
  const off = availability === "off";
  // On an iPhone, "unsupported" only comes from the screens where this phone would act as the NFC tag.
  const title = off ? "Le NFC est désactivé" : Platform.OS === "ios" ? "Un iPhone ne peut pas servir de badge NFC" : "Ce téléphone n'a pas de NFC";
  return (
    <View style={[styles.box, { backgroundColor: palette.surfaceAlt }]}>
      <View style={styles.row}>
        <WifiOff size={20} color={palette.text} />
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      </View>
      <Text style={[styles.body, { color: palette.textMuted }]}>{off ? `Activez-le dans les réglages, ou ${fallback}` : `Pas de souci : ${fallback}`}</Text>
      {off && <Button label="Activer le NFC" onPress={() => void openNfcSettings()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { fontSize: 16, fontWeight: "700" },
  body: { fontSize: 15 },
});

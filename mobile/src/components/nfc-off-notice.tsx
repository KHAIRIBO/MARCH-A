import { WifiOff } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { Button } from "@/components/ui";
import { openNfcSettings, type NfcAvailability } from "@/nfc/nfc";
import { radius, spacing, usePalette } from "@/theme";

/** What to show instead of the tap animation when NFC is off or missing. */
export function NfcOffNotice({ availability, fallback }: { availability: Exclude<NfcAvailability, "ready">; fallback: string }) {
  const palette = usePalette();
  const off = availability === "off";
  return (
    <View style={[styles.box, { backgroundColor: palette.surfaceAlt }]}>
      <View style={styles.row}>
        <WifiOff size={20} color={palette.text} />
        <Text style={[styles.title, { color: palette.text }]}>{off ? "Le NFC est désactivé" : "Ce téléphone n'a pas de NFC"}</Text>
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

import { Text, View } from "react-native";
import { usePalette } from "@/theme";

export default function Home() {
  const palette = usePalette();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: palette.background }}>
      <Text style={{ color: palette.text, fontSize: 22, fontWeight: "700" }}>MARCHA Wallet</Text>
    </View>
  );
}

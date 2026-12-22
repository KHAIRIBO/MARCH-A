import { Redirect, Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useSession } from "@/auth/session";
import { Body, Button, Screen, Title } from "@/components/ui";
import { usePalette } from "@/theme";

/** Every screen of the wallet needs a session. */
export default function AppLayout() {
  const { status, retry } = useSession();
  const palette = usePalette();
  if (status === "loading") {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: palette.background }}><ActivityIndicator color={palette.primary} /></View>;
  }
  if (status === "offline") {
    return (
      <Screen scroll={false} style={{ justifyContent: "center" }}>
        <Title>Pas de connexion</Title>
        <Body muted>MARCHA Wallet a besoin d&apos;internet pour afficher votre solde.</Body>
        <Button label="Réessayer" onPress={retry} />
      </Screen>
    );
  }
  if (status === "signedOut") return <Redirect href="/login" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

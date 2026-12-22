import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { Body, Button, ErrorText, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/errors";
import { spacing, usePalette } from "@/theme";

export default function Login() {
  const { status, login } = useSession();
  const palette = usePalette();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "signedIn") return <Redirect href="/" />;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <View style={[styles.hero, { backgroundColor: palette.hero }]}>
        <Text style={[styles.brand, { color: palette.onHero }]}>MARCHA</Text>
        <Text style={[styles.tagline, { color: palette.accent }]}>Wallet</Text>
      </View>
      <Body muted>Connectez-vous avec le même compte que sur le site MARCHA.</Body>
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <ErrorText message={error} />
      <Button label="Se connecter" onPress={submit} loading={busy} disabled={!email || !password} />
      <Link href="/register" style={[styles.link, { color: palette.primary }]}>Créer un compte</Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: spacing.xxl },
  hero: { borderRadius: 28, paddingVertical: spacing.xxl, alignItems: "center", gap: 2 },
  brand: { fontSize: 36, fontWeight: "900", letterSpacing: 5 },
  tagline: { fontSize: 16, fontWeight: "700", letterSpacing: 3, textTransform: "uppercase" },
  link: { textAlign: "center", fontSize: 15, fontWeight: "700", paddingVertical: spacing.sm },
});

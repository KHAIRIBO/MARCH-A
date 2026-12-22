import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { ApiError } from "@/api/client";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSession } from "@/auth/session";
import { LogoCard } from "@/components/brand";
import { Khairi } from "@/components/khairi";
import { Body, Button, Card, ErrorText, Field, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/errors";
import { spacing, usePalette } from "@/theme";

export default function Register() {
  const { status, register } = useSession();
  const palette = usePalette();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  if (status === "signedIn") return <Redirect href="/" />;
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const passwordTooShort = form.password.length > 0 && form.password.length < 12;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await register(form);
      if (result.confirmationRequired) setConfirmationSent(true);
    } catch (reason) {
      setError(reason instanceof ApiError && reason.status === 400 ? "Vérifiez les champs du formulaire." : errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      setBusy(false);
    }
  };

  if (confirmationSent) {
    return (
      <Screen>
        <Title>Vérifiez vos e-mails</Title>
        <Card><Body>Nous avons envoyé un lien de confirmation à {form.email}. Confirmez votre adresse, puis connectez-vous.</Body></Card>
        <Link href="/login" style={[styles.link, { color: palette.primary }]}>Aller à la connexion</Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Animated.View entering={FadeInDown.duration(450)}>
        <LogoCard height={96} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(90).duration(450)}>
        <Khairi pose="bust" height={104} motion="float" message="Bienvenue chez MARCHA !" />
      </Animated.View>
      <Title>Créer un compte</Title>
      <Field label="Prénom" value={form.firstName} onChangeText={set("firstName")} autoComplete="given-name" />
      <Field label="Nom" value={form.lastName} onChangeText={set("lastName")} autoComplete="family-name" />
      <Field label="E-mail" value={form.email} onChangeText={set("email")} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Mot de passe (12 caractères minimum)" value={form.password} onChangeText={set("password")} secureTextEntry autoComplete="new-password"
        error={passwordTooShort ? "Au moins 12 caractères." : undefined} />
      <ErrorText message={error} />
      <Button label="Créer mon compte" onPress={submit} loading={busy}
        disabled={!form.firstName.trim() || !form.lastName.trim() || !form.email.trim() || form.password.length < 12} />
      <Link href="/login" style={[styles.link, { color: palette.primary }]}>J&apos;ai déjà un compte</Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { textAlign: "center", fontSize: 15, fontWeight: "700", paddingVertical: spacing.sm },
});

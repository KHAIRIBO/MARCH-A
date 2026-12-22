import * as Clipboard from "expo-clipboard";
import { Copy, Share2 } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { useFocusEffect } from "expo-router";
import type { TransferMe } from "@/api/types";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { Body, Button, Card, Screen } from "@/components/ui";
import { formatAccountNumber } from "@/lib/account-number";
import { formatTnd } from "@/lib/money";
import { spacing, usePalette } from "@/theme";

export default function Profile() {
  const { api, user, logout } = useSession();
  const palette = usePalette();
  const [me, setMe] = useState<TransferMe | null>(null);
  const [copied, setCopied] = useState(false);

  useFocusEffect(useCallback(() => {
    api.get<TransferMe>("/api/transfers/me").then(setMe).catch(() => setMe(null));
  }, [api]));

  const account = me?.accountNumber ? formatAccountNumber(me.accountNumber) : null;
  const copy = async () => {
    if (!account) return;
    await Clipboard.setStringAsync(account);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Screen>
      <Header title="Profil" back={false} />
      <Card>
        <Text style={[styles.name, { color: palette.text }]}>{[user?.firstName, user?.lastName].filter(Boolean).join(" ")}</Text>
        <Body muted>{user?.email}</Body>
      </Card>
      <Card>
        <Body muted>Mon numéro de compte MARCHA</Body>
        <Text style={[styles.account, { color: palette.text }]} selectable>{account ?? "…"}</Text>
        <Body muted>Donnez ce numéro pour recevoir du crédit.</Body>
        <View style={styles.row}>
          <View style={styles.flex}><Button label={copied ? "Copié" : "Copier"} variant="secondary" onPress={copy} disabled={!account} icon={<Copy size={18} color={palette.text} />} /></View>
          <View style={styles.flex}><Button label="Partager" variant="secondary" disabled={!account}
            onPress={() => account && void Share.share({ message: `Mon numéro de compte MARCHA : ${account}` })} icon={<Share2 size={18} color={palette.text} />} /></View>
        </View>
      </Card>
      {me && (
        <Card>
          <Body muted>Plafond d&apos;envoi par jour</Body>
          <Text style={[styles.limit, { color: palette.text }]}>{me.dailyLimitTnd === 0 ? "Envois bloqués" : formatTnd(me.dailyLimitTnd)}</Text>
          {me.dailyLimitTnd > 0 && <Body muted>Il vous reste {formatTnd(me.remainingTodayTnd)} aujourd&apos;hui.</Body>}
        </Card>
      )}
      <Button label="Se déconnecter" variant="ghost" onPress={() => void logout()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 20, fontWeight: "800" },
  account: { fontSize: 28, fontWeight: "800", letterSpacing: 2, fontVariant: ["tabular-nums"], marginVertical: spacing.xs },
  limit: { fontSize: 22, fontWeight: "800" },
  row: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm },
  flex: { flex: 1 },
});

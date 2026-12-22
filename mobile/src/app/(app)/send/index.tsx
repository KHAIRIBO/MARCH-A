import { router, useFocusEffect } from "expo-router";
import { Hash, QrCode, SmartphoneNfc, type LucideIcon } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { ApiError } from "@/api/client";
import type { TransferMe } from "@/api/types";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { NfcOffNotice } from "@/components/nfc-off-notice";
import { QrScanner } from "@/components/qr-scanner";
import { TapPulse } from "@/components/tap-pulse";
import { Body, Button, Card, ErrorText, Field, Screen } from "@/components/ui";
import { linkHosts } from "@/config";
import { useNfcAvailability } from "@/hooks/use-nfc";
import { formatAccountNumberInput, isValidAccountNumber } from "@/lib/account-number";
import { errorMessage } from "@/lib/errors";
import type { MarchaLink } from "@/lib/links";
import { formatTnd } from "@/lib/money";
import { NfcOffError, readMarchaTag } from "@/nfc/nfc";
import type { SendMethod } from "@/send/send-state";
import { radius, spacing, usePalette } from "@/theme";

type Mode = "tap" | "account" | "scan";

export default function Send() {
  const palette = usePalette();
  const { api } = useSession();
  const { availability, epoch, refresh } = useNfcAvailability("read");
  const [chosen, setChosen] = useState<Mode | null>(null);
  const mode: Mode = chosen ?? (availability === null || availability === "ready" ? "tap" : "account");
  const [me, setMe] = useState<TransferMe | null>(null);
  const [account, setAccount] = useState("");
  const [accountError, setAccountError] = useState<string | undefined>();
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    api.get<TransferMe>("/api/transfers/me").then(setMe).catch(() => undefined);
  }, [api]));

  const open = useCallback((link: MarchaLink, method: SendMethod) => {
    // A shop badge read here is a payment.
    if (link.kind === "pay") router.replace({ pathname: "/pay/[token]", params: { token: link.token } });
    else router.push({ pathname: "/send/confirm", params: { token: link.token, method } });
  }, []);

  useFocusEffect(useCallback(() => {
    if (mode !== "tap" || availability !== "ready" || epoch === 0) return;
    const controller = new AbortController();
    readMarchaTag(linkHosts, controller.signal).then((link) => open(link, "nfc")).catch((reason: unknown) => {
      if (reason instanceof NfcOffError) refresh();
    });
    return () => controller.abort();
  }, [mode, availability, epoch, open, refresh])); // epoch changes when the app comes back: read again.

  const lookup = async () => {
    if (!isValidAccountNumber(account)) {
      setAccountError(errorMessage("ACCOUNT_NUMBER_INVALID"));
      return;
    }
    setAccountError(undefined);
    setError(null);
    setLooking(true);
    try {
      const result = await api.post<{ recipientRef: string; recipientName: string }>("/api/transfers/lookup-account", { accountNumber: account });
      router.push({ pathname: "/send/confirm", params: { token: result.recipientRef, method: "account" } });
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      setLooking(false);
    }
  };

  const blocked = me ? me.dailyLimitTnd === 0 : false;

  const choice = (value: Mode, label: string, Icon: LucideIcon) => {
    const selected = mode === value;
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setChosen(value)}
        style={[styles.choice, { backgroundColor: selected ? palette.primary : palette.surface, borderColor: selected ? palette.primary : palette.border }]}>
        <Icon size={28} color={selected ? palette.onPrimary : palette.primary} />
        <Text style={[styles.choiceLabel, { color: selected ? palette.onPrimary : palette.text }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <Screen>
      <Header title="Envoyer" />
      {me && !blocked && <Body muted>Il vous reste {formatTnd(me.remainingTodayTnd)} aujourd&apos;hui.</Body>}
      {blocked && <ErrorText message={errorMessage("TRANSFERS_DISABLED")} />}

      <View style={styles.choices}>
        {choice("tap", "Toucher", SmartphoneNfc)}
        {choice("account", "N° de compte", Hash)}
      </View>

      {mode === "tap" && (
        availability === "ready"
          ? <TapPulse label="Approchez votre téléphone" hint="Du téléphone de la personne qui reçoit." />
          : availability && <NfcOffNotice availability={availability} fallback="utilisez son numéro de compte ou son QR code." />
      )}

      {mode === "account" && (
        <Card style={styles.accountCard}>
          <Field label="Numéro de compte du destinataire" placeholder="0000 0000 00" keyboardType="number-pad" maxLength={12}
            value={account} onChangeText={(text) => setAccount(formatAccountNumberInput(text))} error={accountError}
            returnKeyType="next" onSubmitEditing={() => void lookup()} />
          <ErrorText message={error} />
          <Button label="Continuer" onPress={() => void lookup()} loading={looking} disabled={blocked} />
        </Card>
      )}

      {mode === "scan" ? (
        <>
          <Body muted>Scannez le QR code affiché sur l&apos;écran « Recevoir » de l&apos;autre téléphone.</Body>
          <QrScanner onLink={(link) => open(link, "qr")} />
        </>
      ) : (
        <Button label="Scanner un QR" variant="ghost" icon={<QrCode size={18} color={palette.text} />} onPress={() => setChosen("scan")} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row", gap: spacing.md },
  choice: { flex: 1, alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl, borderRadius: radius.lg, borderWidth: 1 },
  choiceLabel: { fontSize: 16, fontWeight: "700" },
  accountCard: { gap: spacing.sm },
});

import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useIsFocused } from "expo-router";
import { CircleCheck, Copy, Share2 } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import QRCode from "react-native-qrcode-svg";
import { ApiError } from "@/api/client";
import type { WalletResponse } from "@/api/types";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { NfcOffNotice } from "@/components/nfc-off-notice";
import { TapPulse } from "@/components/tap-pulse";
import { Body, Button, Card, ErrorText, Field, Screen } from "@/components/ui";
import { useAppActive } from "@/hooks/use-app-active";
import { useNfcAvailability } from "@/hooks/use-nfc";
import { formatAccountNumber } from "@/lib/account-number";
import { errorMessage } from "@/lib/errors";
import { formatTnd, parseTndInput } from "@/lib/money";
import { startEmulation, stopEmulation } from "@/nfc/nfc";
import { incomingMessage, newIncoming, renewDelayMs } from "@/receive/receive-state";
import { radius, spacing, usePalette } from "@/theme";

type ReceiveToken = { token: string; url: string; expiresAt: string; expiresInMs?: number; amountTnd: number | null };

export default function Receive() {
  const palette = usePalette();
  const { api } = useSession();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const active = focused && appActive;
  const { availability } = useNfcAvailability("emulate");

  const [token, setToken] = useState<ReceiveToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requested, setRequested] = useState<number | null>(null);
  const [amountText, setAmountText] = useState("");
  const [amountError, setAmountError] = useState<string | undefined>();
  const [accountNumber, setAccountNumber] = useState<string | null>(null);
  const [received, setReceived] = useState<string | null>(null);
  const [renewKey, setRenewKey] = useState(0);
  const previousIds = useRef<string[] | null>(null);

  // A fresh single-use token while the screen is open: renewed halfway through its life and after each credit received.
  // The phone answers NFC readers only during this time.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const issue = async () => {
      try {
        const next = await api.post<ReceiveToken>("/api/transfers/receive-token", requested ? { amountTnd: requested } : {});
        if (cancelled) return;
        setToken(next);
        setError(null);
        await startEmulation(next.url);
        timer = setTimeout(() => void issue(), renewDelayMs(next, Date.now()));
      } catch (reason) {
        if (cancelled) return;
        setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
        timer = setTimeout(() => void issue(), 5000);
      }
    };
    void issue();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      void stopEmulation();
    };
  }, [active, api, requested, renewKey]);

  // Credit arrives on the server: watch the wallet while the screen is open.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const poll = async () => {
      const wallet = await api.get<WalletResponse>("/api/customer/wallet?limit=10").catch(() => null);
      if (cancelled || !wallet) return;
      if (wallet.accountNumber) setAccountNumber(wallet.accountNumber);
      const fresh = newIncoming(previousIds.current, wallet.transactions);
      previousIds.current = wallet.transactions.map((item) => item.id);
      if (fresh.length > 0) {
        setReceived(incomingMessage(fresh[0]));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setRenewKey((key) => key + 1);
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, api]);

  const applyAmount = () => {
    if (!amountText.trim()) {
      setRequested(null);
      setAmountError(undefined);
      return;
    }
    const amount = parseTndInput(amountText);
    if (amount === null) {
      setAmountError("Montant invalide (exemple : 12,500).");
      return;
    }
    setAmountError(undefined);
    setRequested(amount);
  };

  const account = accountNumber ? formatAccountNumber(accountNumber) : null;

  return (
    <Screen>
      <Header title="Recevoir" />

      {received && (
        <View style={[styles.received, { backgroundColor: palette.primary }]} accessibilityLiveRegion="assertive">
          <CircleCheck size={24} color={palette.onPrimary} />
          <Text style={[styles.receivedText, { color: palette.onPrimary }]}>{received}</Text>
        </View>
      )}

      {availability === "ready" && (
        <TapPulse label={requested ? `Approchez les téléphones · ${formatTnd(requested)}` : "Approchez les téléphones"} />
      )}
      {(availability === "off" || availability === "unsupported") && (
        <NfcOffNotice availability={availability} fallback="faites scanner le QR code ou donnez votre numéro de compte." />
      )}
      <ErrorText message={error} />

      <Card style={styles.qrCard}>
        <Body muted>Ou faites scanner ce QR code</Body>
        <View style={styles.qr} accessibilityLabel="QR code pour recevoir du crédit">
          {token ? <QRCode value={token.url} size={184} color="#17231D" backgroundColor="#FFFFFF" /> : <View style={styles.qrPlaceholder} />}
        </View>
        <Body muted style={styles.small}>Le code change chaque minute et ne sert qu&apos;une fois.</Body>
      </Card>

      <Card style={styles.accountCard}>
        <Body muted>Votre numéro de compte</Body>
        <Text style={[styles.account, { color: palette.text }]} selectable>{account ?? "…"}</Text>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Button label="Copier" variant="secondary" disabled={!account} icon={<Copy size={18} color={palette.text} />}
              onPress={() => account && void Clipboard.setStringAsync(account.replace(/\s/g, ""))} />
          </View>
          <View style={styles.flex}>
            <Button label="Partager" variant="secondary" disabled={!account} icon={<Share2 size={18} color={palette.text} />}
              onPress={() => account && void Share.share({ message: `Mon numéro de compte MARCHA : ${account}` })} />
          </View>
        </View>
      </Card>

      <Card style={styles.amountCard}>
        <Field label="Montant demandé (facultatif)" placeholder="0,000" keyboardType="decimal-pad" value={amountText}
          onChangeText={setAmountText} error={amountError} returnKeyType="done" onSubmitEditing={applyAmount} />
        <Button label={requested ? "Changer le montant" : "Demander ce montant"} variant="secondary" onPress={applyAmount} />
        {requested && (
          <Button label="Sans montant fixe" variant="ghost" onPress={() => { setAmountText(""); setRequested(null); }} />
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  received: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md },
  receivedText: { fontSize: 18, fontWeight: "800", flex: 1 },
  qrCard: { alignItems: "center", gap: spacing.sm },
  qr: { padding: spacing.md, backgroundColor: "#FFFFFF", borderRadius: radius.md },
  qrPlaceholder: { width: 184, height: 184 },
  small: { fontSize: 13, textAlign: "center" },
  accountCard: { gap: spacing.sm },
  account: { fontSize: 26, fontWeight: "800", letterSpacing: 1, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  amountCard: { gap: spacing.sm },
});

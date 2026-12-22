// Mode Caisse: the employee's phone is the till. Type the amount, the customer holds their phone against
// this one (NFC) or scans the QR, and pays with MARCHA credit. Same server flow as the website's till.
import * as Haptics from "expo-haptics";
import { useIsFocused } from "expo-router";
import { Delete } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { Khairi } from "@/components/khairi";
import { PressableScale } from "@/components/motion";
import { NfcOffNotice } from "@/components/nfc-off-notice";
import { SuccessAnimation } from "@/components/success-animation";
import { TapPulse } from "@/components/tap-pulse";
import { Text } from "@/components/text";
import { Body, Button, Card, ErrorText, Screen } from "@/components/ui";
import { apiUrl } from "@/config";
import { useAppActive } from "@/hooks/use-app-active";
import { useNfcAvailability } from "@/hooks/use-nfc";
import { errorMessage } from "@/lib/errors";
import { formatTnd } from "@/lib/money";
import { startEmulation, stopEmulation } from "@/nfc/nfc";
import { radius, spacing, usePalette } from "@/theme";
import { isCashier, keypadAmount, pressKey } from "./keypad";

type Sale = {
  id: string;
  amountTnd: number;
  description: string | null;
  status: "pending" | "paid" | "cancelled" | "expired";
  expired: boolean;
  expiresAt: string;
  payerFirstName?: string | null;
};

const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "back"];
const quickAmounts = [5, 10, 20, 50];
const pollMs = 1500;
const nextCustomerMs = 5000;

const codeOf = (reason: unknown) => (reason instanceof ApiError ? reason.code : undefined);

export function CaisseScreen() {
  const palette = usePalette();
  const { api, user } = useSession();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const { availability } = useNfcAvailability("emulate");

  const [text, setText] = useState("");
  const [sale, setSale] = useState<Sale | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const charging = useRef(false);

  const amount = keypadAmount(text);
  const waiting = sale?.status === "pending";
  const saleId = sale?.id ?? null;

  // The till's own link (/payer/e/<token>): the same one as the website's QR code and NFC sticker.
  useEffect(() => {
    let cancelled = false;
    api.get<{ token: string; path: string }>("/api/employee/pay-point")
      .then(({ path }) => { if (!cancelled) setLink(`${apiUrl}${path}`); })
      .catch((reason: unknown) => { if (!cancelled) setError(errorMessage(codeOf(reason))); });
    return () => { cancelled = true; };
  }, [api]);

  // NFC: the phone answers the customer's phone only while an amount waits and this screen is in front.
  useEffect(() => {
    if (!waiting || !focused || !appActive || !link) return;
    void startEmulation(link);
    return () => { void stopEmulation(); };
  }, [waiting, focused, appActive, link]);

  // Watch the amount: paid by the customer's phone, or expired.
  useEffect(() => {
    if (!waiting || !saleId) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const { request } = await api.get<{ request: Sale }>(`/api/employee/payment-requests/${encodeURIComponent(saleId)}`);
        if (cancelled) return;
        if (request.status === "paid") {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setSale(request);
        } else if (request.status !== "pending" || request.expired) {
          setNotice(request.status === "cancelled" ? "Montant annulé." : "Le montant a expiré. Encaissez à nouveau.");
          setSale(null);
        }
      } catch { /* next tick */ }
    }, pollMs);
    return () => { cancelled = true; clearInterval(timer); };
  }, [api, waiting, saleId]);

  // After a payment, back to the keypad for the next customer.
  const paid = sale?.status === "paid";
  useEffect(() => {
    if (!paid) return;
    const timer = setTimeout(() => { setSale(null); setText(""); }, nextCustomerMs);
    return () => clearTimeout(timer);
  }, [paid]);

  const charge = async () => {
    if (amount === null || charging.current) return;
    charging.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { request } = await api.post<{ request: Sale }>("/api/employee/payment-requests", { amountTnd: amount });
      setSale(request);
    } catch (reason) {
      setError(errorMessage(codeOf(reason)));
    } finally {
      charging.current = false;
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!sale) return;
    const id = sale.id;
    setSale(null);
    try {
      await api.post(`/api/employee/payment-requests/${encodeURIComponent(id)}/cancel`);
    } catch {
      // Too late to cancel: the customer may have just paid. Show it rather than lose it.
      const latest = await api.get<{ request: Sale }>(`/api/employee/payment-requests/${encodeURIComponent(id)}`).catch(() => null);
      if (latest?.request.status === "paid") setSale(latest.request);
    }
  };

  const nextCustomer = () => {
    setSale(null);
    setText("");
  };

  if (!isCashier(user?.roles ?? [])) {
    return (
      <Screen>
        <Header title="Mode caisse" />
        <Body muted>Le mode caisse est réservé aux employés MARCHA.</Body>
      </Screen>
    );
  }

  if (sale && paid) {
    return (
      <Screen>
        <Header title="Mode caisse" />
        <SuccessAnimation title="Paiement accepté" amount={formatTnd(sale.amountTnd)} detail={sale.payerFirstName ? `Merci ${sale.payerFirstName}` : null} />
        <Button label="Client suivant" onPress={nextCustomer} />
      </Screen>
    );
  }

  if (sale && waiting) {
    return (
      <Screen>
        <Header title="Mode caisse" />
        <Card style={styles.center}>
          <Body muted>{sale.description ?? "Montant à payer"}</Body>
          <Text style={[styles.bigAmount, { color: palette.text }]}>{formatTnd(sale.amountTnd)}</Text>
        </Card>
        {availability === "ready" && <TapPulse label="Approchez le téléphone du client" />}
        {(availability === "off" || availability === "unsupported") && (
          <NfcOffNotice availability={availability} fallback="faites scanner le QR code au client." />
        )}
        <Card style={styles.center}>
          <Body muted>Ou faites scanner ce QR code</Body>
          <View style={styles.qr} accessibilityLabel="QR code de paiement MARCHA">
            {link ? <QRCode value={link} size={176} color="#17231D" backgroundColor="#FFFFFF" /> : <View style={styles.qrPlaceholder} />}
          </View>
        </Card>
        <Button label="Annuler" variant="secondary" onPress={() => void cancel()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Mode caisse" />
      <View style={styles.intro}>
        <Khairi pose="bust" height={72} motion="float" message={user?.firstName ? `Bonne caisse, ${user.firstName} !` : "Bonne caisse !"} />
      </View>
      <Card style={styles.center}>
        <Body muted>Montant à encaisser</Body>
        <Text style={[styles.bigAmount, { color: text ? palette.text : palette.textMuted }]} numberOfLines={1} adjustsFontSizeToFit>
          {text || "0"} DT
        </Text>
      </Card>
      <View style={styles.quick}>
        {quickAmounts.map((quick) => (
          <PressableScale key={quick} accessibilityRole="button" onPress={() => setText(String(quick))}
            style={[styles.quickButton, { backgroundColor: palette.surfaceAlt }]}>
            <Text style={[styles.quickLabel, { color: palette.text }]}>{quick} DT</Text>
          </PressableScale>
        ))}
      </View>
      <View style={styles.keys}>
        {keys.map((key) => (
          <PressableScale key={key} accessibilityRole="button" accessibilityLabel={key === "back" ? "Effacer" : key}
            onPress={() => setText((current) => pressKey(current, key))}
            onLongPress={key === "back" ? () => setText("") : undefined}
            style={[styles.key, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            {key === "back" ? <Delete size={26} color={palette.text} /> : <Text style={[styles.keyLabel, { color: palette.text }]}>{key}</Text>}
          </PressableScale>
        ))}
      </View>
      {notice ? <Body muted>{notice}</Body> : null}
      <ErrorText message={error} />
      <Button label={amount === null ? "Encaisser" : `Encaisser ${formatTnd(amount)}`} onPress={() => void charge()}
        loading={busy} disabled={amount === null || !link} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: "flex-start" },
  center: { alignItems: "center" },
  bigAmount: { fontSize: 40, fontWeight: "900", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  quick: { flexDirection: "row", gap: spacing.sm },
  quickButton: { flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  quickLabel: { fontSize: 15, fontWeight: "800" },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  key: { width: "31.5%", flexGrow: 1, minHeight: 58, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  keyLabel: { fontSize: 26, fontWeight: "800" },
  qr: { padding: spacing.md, backgroundColor: "#FFFFFF", borderRadius: radius.md },
  qrPlaceholder: { width: 176, height: 176 },
});

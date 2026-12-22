import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "@/components/text";
import { ApiError } from "@/api/client";
import type { TransferMe, WalletResponse } from "@/api/types";
import { confirmWithDevice } from "@/auth/lock";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { SuccessAnimation } from "@/components/success-animation";
import { Body, Button, Card, ErrorText, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/errors";
import { formatTnd } from "@/lib/money";
import { holdReaderMode } from "@/nfc/nfc";
import { canSubmit, expiredMessage, isRestartCode, newDraft, type SendDraft, type SendMethod } from "@/send/send-state";
import { spacing, usePalette } from "@/theme";

type TokenInfo = { recipientName: string; amountTnd: number | null; expiresAt: string };
type SendResult = { transferId: string; amountTnd: number; balanceTnd: number; recipientName: string; reference: string; replayed: boolean };

const methods: SendMethod[] = ["nfc", "qr", "account"];

export default function ConfirmSend() {
  const params = useLocalSearchParams<{ token: string; method: string }>();
  const method: SendMethod = methods.includes(params.method as SendMethod) ? (params.method as SendMethod) : "qr";
  const { api } = useSession();
  const palette = usePalette();

  const [draft, setDraft] = useState<SendDraft | null>(null);
  const [me, setMe] = useState<TransferMe | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [restart, setRestart] = useState(false);
  // After a failure whose outcome is unknown (network), the retry must send exactly the same thing.
  const [locked, setLocked] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ result: SendResult; transactionId: string | null } | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api.get<TokenInfo>(`/api/transfers/receive-token/${encodeURIComponent(params.token)}`)
      .then((info) => {
        if (cancelled) return;
        setDraft(newDraft({ token: params.token, method, recipientName: info.recipientName, fixedAmountTnd: info.amountTnd }));
      })
      .catch((reason) => {
        if (cancelled) return;
        const code = reason instanceof ApiError ? reason.code : undefined;
        setRestart(isRestartCode(code) || code === "CANNOT_SEND_SELF");
        setError(code === "TOKEN_EXPIRED" ? expiredMessage(method) : errorMessage(code));
      });
    api.get<TransferMe>("/api/transfers/me").then((value) => { if (!cancelled) setMe(value); }).catch(() => undefined);
    api.get<WalletResponse>("/api/customer/wallet?limit=1").then((value) => { if (!cancelled) setBalance(value.balanceTnd); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [api, params.token, method]);

  // The other phone may still be close: keep reader mode on so Android does not open the browser.
  useFocusEffect(useCallback(() => holdReaderMode(), []));

  const send = async () => {
    if (!draft || !me || busy.current) return;
    const check = canSubmit(draft, amountText, me.remainingTodayTnd);
    if (!check.ok) {
      setError(check.reason === "amount" ? "Entrez un montant valide (exemple : 12,500)." : errorMessage(me.dailyLimitTnd === 0 ? "TRANSFERS_DISABLED" : "DAILY_LIMIT"));
      return;
    }
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      if (!(await confirmWithDevice(`Envoyer ${formatTnd(check.amount)} à ${draft.recipientName}`))) return;
      const result = await api.post<SendResult>("/api/transfers", {
        token: draft.token,
        amountTnd: check.amount,
        note: note.trim() || undefined,
        method: draft.method,
        clientRequestId: draft.clientRequestId,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const latest = await api.get<WalletResponse>("/api/customer/wallet?limit=5").catch(() => null);
      const movement = latest?.transactions.find((row) => row.type === "transfer_out" && Math.abs(Math.abs(row.amountTnd) - result.amountTnd) < 0.0005);
      setSent({ result, transactionId: movement?.id ?? null });
    } catch (reason) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const code = reason instanceof ApiError ? reason.code : undefined;
      if (isRestartCode(code)) {
        // The link was read fine before, so INVALID here means the receiver's screen replaced it: same as expired.
        setRestart(true);
        setError(code === "TOKEN_USED" ? errorMessage(code) : expiredMessage(draft.method));
      } else {
        // No answer, or the server failed after the send may have happened: keep the same amount for the retry.
        // A clear refusal means nothing was sent, so the amount can change.
        setLocked(!(reason instanceof ApiError) || code === "NETWORK" || reason.status >= 500);
        setError(errorMessage(code));
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  if (sent) {
    const receiptId = sent.transactionId;
    return (
      <Screen>
        <SuccessAnimation title="Crédit envoyé" amount={formatTnd(sent.result.amountTnd)}
          detail={`à ${sent.result.recipientName} · Nouveau solde : ${formatTnd(sent.result.balanceTnd)}`} />
        {receiptId && <Button label="Voir le reçu" variant="secondary" onPress={() => router.replace({ pathname: "/receipt/[id]", params: { id: receiptId } })} />}
        <Button label="Terminé" onPress={() => router.replace("/")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Envoyer" />
      {!draft && !error && <ActivityIndicator color={palette.primary} />}
      <ErrorText message={error} />
      {restart && <Button label="Recommencer" onPress={() => router.replace("/send")} />}

      {draft && !restart && (
        <>
          <Card style={styles.summary}>
            <Text style={[styles.to, { color: palette.textMuted }]}>Envoyer à</Text>
            <Text style={[styles.name, { color: palette.text }]}>{draft.recipientName}</Text>
            {draft.fixedAmountTnd !== null && <Text style={[styles.amount, { color: palette.text }]}>{formatTnd(draft.fixedAmountTnd)}</Text>}
          </Card>

          {draft.fixedAmountTnd === null && (
            <Field label="Montant (DT)" placeholder="0,000" keyboardType="decimal-pad" value={amountText}
              onChangeText={setAmountText} editable={!locked} autoFocus />
          )}
          <Field label="Note (facultatif)" placeholder="Pour le déjeuner" maxLength={80} value={note} onChangeText={setNote} editable={!locked} />

          {me && <Body muted>Il vous reste {formatTnd(me.remainingTodayTnd)} aujourd&apos;hui.</Body>}
          {balance !== null && <Body muted>Solde : {formatTnd(balance)}</Body>}

          <Button label={locked ? "Réessayer" : "Envoyer"} onPress={() => void send()} loading={sending} disabled={!me} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { alignItems: "center", gap: spacing.xs },
  to: { fontSize: 15, fontWeight: "600" },
  name: { fontSize: 26, fontWeight: "800" },
  amount: { fontSize: 36, fontWeight: "800", fontVariant: ["tabular-nums"] },
});

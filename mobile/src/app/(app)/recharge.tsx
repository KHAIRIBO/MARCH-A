import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { Body, Button, Card, ErrorText, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/errors";
import { formatTnd } from "@/lib/money";

export default function Recharge() {
  const { api } = useSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ amountTnd: number; balanceTnd: number } | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ amountTnd: number; balanceTnd: number }>("/api/customer/wallet/redeem", { code: code.trim() });
      setDone(result);
      setCode("");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title="Recharger" />
      <Body muted>Saisissez le code imprimé sur votre ticket de recharge (Ooredoo ou boutique).</Body>
      {done && (
        <Card>
          <Body>+{formatTnd(done.amountTnd)} ajoutés.</Body>
          <Body muted>Nouveau solde : {formatTnd(done.balanceTnd)}</Body>
        </Card>
      )}
      <Field label="Code de recharge" value={code} onChangeText={(text) => setCode(text.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="XXXX-XXXX-XXXX" />
      <ErrorText message={error} />
      <Button label="Recharger" onPress={submit} loading={busy} disabled={code.trim().length < 4} />
    </Screen>
  );
}

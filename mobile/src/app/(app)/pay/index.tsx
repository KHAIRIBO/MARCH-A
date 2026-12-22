import { router, useFocusEffect } from "expo-router";
import { QrCode, SmartphoneNfc } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Header } from "@/components/header";
import { NfcOffNotice } from "@/components/nfc-off-notice";
import { QrScanner } from "@/components/qr-scanner";
import { TapPulse } from "@/components/tap-pulse";
import { Body, Button, Screen } from "@/components/ui";
import { useNfcAvailability } from "@/hooks/use-nfc";
import { linkHosts } from "@/config";
import type { MarchaLink } from "@/lib/links";
import { NfcOffError, readMarchaTag } from "@/nfc/nfc";
import { usePalette } from "@/theme";

export default function Pay() {
  const palette = usePalette();
  const { availability, epoch, refresh } = useNfcAvailability("read");
  const [scanning, setScanning] = useState(false);
  const showScanner = scanning || availability === "unsupported";

  const open = useCallback((link: MarchaLink, method: "nfc" | "qr") => {
    // A receive link here means the other phone is waiting for credit: that is a send, not a payment.
    if (link.kind === "pay") router.replace({ pathname: "/pay/[token]", params: { token: link.token } });
    else router.replace({ pathname: "/send/confirm", params: { token: link.token, method } });
  }, []);

  useFocusEffect(useCallback(() => {
    if (availability !== "ready" || showScanner || epoch === 0) return;
    const controller = new AbortController();
    readMarchaTag(linkHosts, controller.signal).then((link) => open(link, "nfc")).catch((error: unknown) => {
      if (error instanceof NfcOffError) refresh();
    });
    return () => controller.abort();
  }, [availability, showScanner, open, refresh, epoch])); // epoch changes when the app comes back: read again.

  return (
    <Screen>
      <Header title="Payer" />
      {showScanner ? (
        <>
          <Body muted>Scannez le QR code affiché par le vendeur.</Body>
          <QrScanner onLink={(link) => open(link, "qr")} />
          {availability === "ready" && (
            <Button label="Payer avec le NFC" variant="secondary" icon={<SmartphoneNfc size={18} color={palette.text} />} onPress={() => setScanning(false)} />
          )}
        </>
      ) : (
        <>
          {availability === "ready" && <TapPulse label="Approchez votre téléphone" hint="Du badge MARCHA ou du téléphone de la caisse." />}
          {availability === "off" && <NfcOffNotice availability="off" fallback="scannez le QR code du vendeur." />}
          <Button label="Scanner un QR" variant="secondary" icon={<QrCode size={18} color={palette.text} />} onPress={() => setScanning(true)} />
        </>
      )}
    </Screen>
  );
}

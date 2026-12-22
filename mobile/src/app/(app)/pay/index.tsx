import { router } from "expo-router";
import { QrCode, SmartphoneNfc } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Header } from "@/components/header";
import { NfcOffNotice } from "@/components/nfc-off-notice";
import { QrScanner } from "@/components/qr-scanner";
import { TapPulse } from "@/components/tap-pulse";
import { Body, Button, Screen } from "@/components/ui";
import { useNfcAvailability } from "@/hooks/use-nfc";
import { useTagReader } from "@/hooks/use-tag-reader";
import type { MarchaLink } from "@/lib/links";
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

  const openNfc = useCallback((link: MarchaLink) => open(link, "nfc"), [open]);
  const reader = useTagReader({ enabled: availability === "ready" && !showScanner, epoch, onLink: openNfc, onOff: refresh });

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
          {availability === "ready" && (reader.manual ? (
            <>
              <TapPulse label="Payer avec le NFC" hint="Appuyez sur le bouton, puis approchez le haut de l'iPhone du badge MARCHA ou du téléphone de la caisse." />
              <Button label="Scanner le NFC" icon={<SmartphoneNfc size={18} color={palette.onPrimary} />} onPress={reader.start} loading={reader.reading} />
            </>
          ) : <TapPulse label="Approchez votre téléphone" hint="Du badge MARCHA ou du téléphone de la caisse." />)}
          {availability === "off" && <NfcOffNotice availability="off" fallback="scannez le QR code du vendeur." />}
          <Button label="Scanner un QR" variant="secondary" icon={<QrCode size={18} color={palette.text} />} onPress={() => setScanning(true)} />
        </>
      )}
    </Screen>
  );
}

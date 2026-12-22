import { Nfc, Smartphone } from "lucide-react";

type Translate = (text: string) => string;

/**
 * Opened when a phone without the MARCHA Wallet app reads a receive tag or QR (/recevoir/<token>).
 * Shows nothing about the recipient and calls no API: sending credit only happens in the app.
 */
export function ReceiveLanding({ t, onExit }: { t: Translate; onExit: () => void }) {
  return (
    <div className="staff-page staff-receipt-page">
      <section className="staff-receipt receive-landing">
        <img className="staff-receipt-logo" src="/marcheo-wordmark.jpg" alt="MARCHA" />
        <div className="pay-wait-orb" aria-hidden="true"><Nfc size={30} /></div>
        <h1>{t("Envoyer du crédit MARCHA")}</h1>
        <p>{t("Pour envoyer du crédit, ouvrez ce lien avec l'application MARCHA Wallet sur Android.")}</p>
        <a className="pay-button" href="/app/marcha-wallet.apk" download>
          <Smartphone size={18} /> {t("Télécharger l'application")}
        </a>
        <button type="button" className="admin-text-button receive-landing-home" onClick={onExit}>{t("Aller sur le site MARCHA")}</button>
      </section>
    </div>
  );
}

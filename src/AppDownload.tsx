// The MARCHA Wallet Android app, offered on the profile page and on /application.
// Always the newest published APK: the server's /api/app/latest says which one.
import { Download, Smartphone } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { apiRequest } from "./api";
import { appDownloads, isAppleMobile, megabytes, type AppDownloads } from "./app-download.ts";

type Translate = (text: string) => string;
type State = { status: "loading" } | { status: "ready"; downloads: AppDownloads } | { status: "none" };

export function AppDownloadCard({ t, size = "card" }: { t: Translate; size?: "card" | "page" }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [apple] = useState(() => typeof navigator !== "undefined" && isAppleMobile(navigator.userAgent, navigator.maxTouchPoints ?? 0));
  const titleId = useId();

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<unknown>("/api/app/latest", { signal: controller.signal })
      .then((release) => {
        const downloads = appDownloads(release);
        setState(downloads ? { status: "ready", downloads } : { status: "none" });
      })
      // Nothing published yet (404) or the server is unreachable: no button, no error.
      .catch(() => { if (!controller.signal.aborted) setState({ status: "none" }); });
    return () => controller.abort();
  }, []);

  const Heading = size === "page" ? "h1" : "h2";
  return (
    <section className={`app-dl app-dl-${size}`} aria-labelledby={titleId}>
      <div className="app-dl-head">
        <span className="app-dl-icon" aria-hidden="true"><Smartphone size={size === "page" ? 30 : 22} /></span>
        <div className="app-dl-heading">
          <Heading id={titleId} className="app-dl-title">{t("MARCHA Wallet pour Android")}</Heading>
          {state.status === "ready" && <span className="app-dl-version">{t("Version")} {state.downloads.versionName}</span>}
        </div>
      </div>
      <p className="app-dl-pitch">{t("Payez avec NFC ou QR depuis votre téléphone, avec le même compte que sur le site.")}</p>
      {apple ? (
        <p className="app-dl-note">{t("Disponible sur Android uniquement.")}</p>
      ) : state.status === "loading" ? (
        <p className="app-dl-note" role="status">{t("Chargement…")}</p>
      ) : state.status === "none" ? (
        <p className="app-dl-note">{t("Bientôt disponible.")}</p>
      ) : (
        <>
          <div className="app-dl-actions">
            <a className="app-dl-button" href={state.downloads.main.url}>
              <Download size={18} aria-hidden="true" /> {t("Télécharger l'APK")} <span className="app-dl-size">({megabytes(state.downloads.main.sizeBytes)})</span>
            </a>
            {state.downloads.legacy && (
              <a className="app-dl-legacy" href={state.downloads.legacy.url}>
                {t("Ancien téléphone ? Version 32 bits")} ({megabytes(state.downloads.legacy.sizeBytes)})
              </a>
            )}
          </div>
          <details className="app-dl-steps">
            <summary>{t("Comment installer (3 étapes)")}</summary>
            <ol>
              <li>{t("Ouvrez le fichier téléchargé, depuis les notifications ou le dossier Téléchargements.")}</li>
              <li>{t("Si Android le demande, autorisez votre navigateur à installer des applications.")}</li>
              <li>{t("Appuyez sur Installer, puis connectez-vous avec votre compte MARCHA.")}</li>
            </ol>
            <p>{t("Les nouvelles versions s'installent ensuite depuis l'application.")}</p>
          </details>
        </>
      )}
    </section>
  );
}

/** The public /application page. */
export function AppDownloadPage({ t, dir }: { t: Translate; dir: "ltr" | "rtl" }) {
  return (
    <main className="app-dl-page" dir={dir}>
      <AppDownloadCard t={t} size="page" />
    </main>
  );
}

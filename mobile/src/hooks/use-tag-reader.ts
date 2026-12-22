import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { linkHosts } from "@/config";
import type { MarchaLink } from "@/lib/links";
import { NfcOffError, nfcNeedsButton, readMarchaTag, readMarchaTagOnce } from "@/nfc/nfc";

type Options = {
  /** NFC can read now (availability "ready") and this screen wants it. */
  enabled: boolean;
  /** From useNfcAvailability: changes when the app comes back, so Android reads again. */
  epoch: number;
  onLink: (link: MarchaLink) => void;
  /** Android: NFC was turned off while reading. */
  onOff: () => void;
  /** iPhone: read only when start() is called (Apple's reading sheet). */
  manual?: boolean;
};

/** Reads MARCHA links: on its own while the screen is shown (Android), or one sheet per start() (iPhone). */
export function useTagReader({ enabled, epoch, onLink, onOff, manual = nfcNeedsButton }: Options) {
  const [reading, setReading] = useState(false);
  const current = useRef<AbortController | null>(null);

  // iPhone: leaving the screen closes an open sheet (and only that: a redraw must not close it).
  useFocusEffect(useCallback(() => {
    if (!manual) return;
    return () => { current.current?.abort(); current.current = null; };
  }, [manual]));

  // Android: read on its own while the screen is shown.
  useFocusEffect(useCallback(() => {
    if (manual || !enabled || epoch === 0) return;
    const controller = new AbortController();
    readMarchaTag(linkHosts, controller.signal).then(onLink).catch((error: unknown) => {
      if (error instanceof NfcOffError) onOff();
    });
    return () => controller.abort();
  }, [manual, enabled, epoch, onLink, onOff]));

  const start = useCallback(() => {
    if (!manual || !enabled || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setReading(true);
    readMarchaTagOnce(linkHosts, controller.signal)
      .then((link) => { if (!controller.signal.aborted) onLink(link); })
      .catch(() => undefined)
      .finally(() => {
        if (current.current === controller) current.current = null;
        setReading(false);
      });
  }, [manual, enabled, onLink]);

  return { manual, reading, start };
}

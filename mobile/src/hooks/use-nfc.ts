import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { getEmulationAvailability, getNfcAvailability, type NfcAvailability } from "@/nfc/nfc";

/**
 * NFC state while the screen is focused, checked again when the app comes back (from the NFC settings, for example).
 * `epoch` changes on every check so screens can restart reading.
 */
export function useNfcAvailability(kind: "read" | "emulate") {
  const [state, setState] = useState<{ availability: NfcAvailability | null; epoch: number }>({ availability: null, epoch: 0 });

  const check = useCallback(() => {
    void (kind === "read" ? getNfcAvailability() : getEmulationAvailability())
      .then((availability) => setState((previous) => ({ availability, epoch: previous.epoch + 1 })));
  }, [kind]);

  useFocusEffect(useCallback(() => {
    check();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") check();
    });
    return () => subscription.remove();
  }, [check]));

  return { ...state, refresh: check };
}

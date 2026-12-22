import * as Application from "expo-application";
import * as Device from "expo-device";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { apiUrl } from "@/config";
import { useAppActive } from "@/hooks/use-app-active";
import { parseLatest, pickApk, updateStatus, type ApkFile, type LatestRelease, type UpdateStatus } from "./update-check";

const CHECK_EVERY_MS = 60 * 60 * 1000;
const deviceAbis: readonly string[] = Device.supportedCpuArchitectures ?? [];

export type AppUpdate = { status: UpdateStatus; release: LatestRelease | null; apk: ApkFile | null };
const none: AppUpdate = { status: "none", release: null, apk: null };
const UpdateContext = createContext<AppUpdate>(none);

async function fetchLatestFromServer(): Promise<LatestRelease | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`${apiUrl}/api/app/latest`, { signal: controller.signal });
    return response.ok ? parseLatest(await response.json()) : null;
  } finally {
    clearTimeout(timer);
  }
}

const installedVersionCode = (): number | null => {
  const code = Number(Application.nativeBuildVersion);
  return Platform.OS === "android" && Number.isInteger(code) && code > 0 ? code : null;
};

type Props = {
  children: ReactNode;
  fetchLatest?: () => Promise<LatestRelease | null>;
  installed?: number | null;
  supportedAbis?: readonly string[];
  now?: () => number;
};

/** Asks the server for the newest version when the app starts and when it comes back, at most once an hour. */
export function UpdateProvider({
  children,
  fetchLatest = fetchLatestFromServer,
  installed = installedVersionCode(),
  supportedAbis = deviceAbis,
  now = Date.now,
}: Props) {
  const active = useAppActive();
  const [update, setUpdate] = useState<AppUpdate>(none);
  const lastCheck = useRef(-Infinity);

  useEffect(() => {
    if (!active || installed === null || now() - lastCheck.current < CHECK_EVERY_MS) return;
    lastCheck.current = now();
    // Not cancelled on a redraw: the answer of a check already sent is always kept.
    fetchLatest()
      .then((release) => {
        const apk = release ? pickApk(release, supportedAbis) : null;
        const status = apk ? updateStatus(installed, release) : "none";
        setUpdate(status === "none" ? none : { status, release, apk });
      })
      // Offline or server down: try again on the next return to the app.
      .catch(() => { lastCheck.current = -Infinity; });
  }, [active, installed, fetchLatest, supportedAbis, now]);

  return <UpdateContext.Provider value={update}>{children}</UpdateContext.Provider>;
}

export function useAppUpdate(): AppUpdate {
  return useContext(UpdateContext);
}

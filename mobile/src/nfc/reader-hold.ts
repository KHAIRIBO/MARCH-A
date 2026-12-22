// Android reader mode shared by several screens. While it is on, the phone does not hand tags to the system,
// so a badge still close to the phone after a read does not open the browser. It is turned off a moment after
// the last holder lets go, so moving from one NFC screen to the next never drops it.

type Deps = { register(): Promise<void>; unregister(): Promise<void>; releaseDelayMs: number };

export function createReaderHold(deps: Deps) {
  let holders = 0;
  let registration: Promise<void> | null = null;
  let releaseTimer: ReturnType<typeof setTimeout> | null = null;

  function hold(): () => void {
    holders += 1;
    if (releaseTimer) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    registration ??= deps.register().catch(() => {
      registration = null;
    });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holders -= 1;
      if (holders > 0) return;
      releaseTimer = setTimeout(() => {
        releaseTimer = null;
        registration = null;
        void deps.unregister().catch(() => undefined);
      }, deps.releaseDelayMs);
    };
  }

  /** Resolves once reader mode is on (or could not be turned on). */
  function ready(): Promise<void> {
    return registration ?? Promise.resolve();
  }

  return { hold, ready };
}

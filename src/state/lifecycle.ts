/**
 * Lifecycle of in-memory content: wipe on tab close (pagehide) and after the
 * chosen period of inactivity. "Clear all" calls the same wipe directly.
 */
export interface LifecycleOptions {
  idleMinutes: number;
  onWipe: (reason: "pagehide" | "idle") => void;
  target?: Window;
}

const ACTIVITY = ["pointerdown", "keydown", "input", "paste", "focusin"] as const;

/** Installs the listeners; returns a disposer. */
export function installLifecycle({ idleMinutes, onWipe, target = window }: LifecycleOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const arm = () => {
    if (timer) clearTimeout(timer);
    timer = idleMinutes > 0 ? setTimeout(() => onWipe("idle"), idleMinutes * 60_000) : null;
  };
  const onHide = () => onWipe("pagehide");
  target.addEventListener("pagehide", onHide);
  for (const ev of ACTIVITY) target.addEventListener(ev, arm, { passive: true, capture: true });
  arm();
  return () => {
    if (timer) clearTimeout(timer);
    target.removeEventListener("pagehide", onHide);
    for (const ev of ACTIVITY) target.removeEventListener(ev, arm, { capture: true });
  };
}

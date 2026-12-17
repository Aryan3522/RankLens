const DEVICE_ID_KEY = "ranklens.deviceId";

/**
 * Return a stable browser device ID stored in localStorage (falling back to a
 * deterministic hash of navigator/screen attributes when storage is blocked).
 */
export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `rl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `rl-mem-${navigator.language || "en"}-${screen?.width || 0}x${screen?.height || 0}`;
  }
}

/** Collect lightweight, non-sensitive browser signals for guest 24h quota checks. */
export function getBrowserSignals(): string {
  if (typeof window === "undefined") return "ssr";
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "utc";
  const lang = navigator.language || "en";
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || "web";
  const screenDim = typeof screen !== "undefined" ? `${screen.width}x${screen.height}` : "0x0";
  const cores = navigator.hardwareConcurrency || 0;
  return `${lang}|${platform}|${tz}|${screenDim}|${cores}`.slice(0, 250);
}

export function getBrowserIdentityHeaders(): Record<string, string> {
  return {
    "X-Client-Device": getOrCreateDeviceId(),
    "X-Client-Signals": getBrowserSignals(),
  };
}

export function formatResetCountdown(seconds: number): string {
  if (!seconds || seconds <= 0) return "0s";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

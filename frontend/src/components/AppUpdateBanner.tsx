import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  PLAY_STORE_UPDATE_READY_EVENT,
  completePlayStoreUpdate,
} from "../lib/playStoreUpdate";

export function AppUpdateBanner() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;

    const onReady = () => setVisible(true);
    window.addEventListener(PLAY_STORE_UPDATE_READY_EVENT, onReady);
    return () => window.removeEventListener(PLAY_STORE_UPDATE_READY_EVENT, onReady);
  }, []);

  if (!visible) return null;

  const handleRestart = async () => {
    setBusy(true);
    try {
      await completePlayStoreUpdate();
    } catch {
      setBusy(false);
    }
  };

  return (
    <div className="app-update-banner" role="status" aria-live="polite">
      <p className="app-update-banner__text">A new version is ready to install.</p>
      <button
        type="button"
        className="app-update-banner__btn"
        onClick={() => void handleRestart()}
        disabled={busy}
      >
        {busy ? "Restarting…" : "Restart now"}
      </button>
      <button
        type="button"
        className="app-update-banner__dismiss"
        onClick={() => setVisible(false)}
        aria-label="Dismiss update notice"
      >
        ×
      </button>
    </div>
  );
}

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  AppUpdate,
  AppUpdateAvailability,
  FlexibleUpdateInstallStatus,
} from "@capawesome/capacitor-app-update";

export const PLAY_STORE_UPDATE_READY_EVENT = "play-store-update-ready";

const IMMEDIATE_PRIORITY = 4;
const STALE_DAYS_FOR_IMMEDIATE = 3;
const CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

let lastCheckAt = 0;
let checking = false;
let listenerBound = false;

function androidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

function notifyUpdateReady(): void {
  window.dispatchEvent(new CustomEvent(PLAY_STORE_UPDATE_READY_EVENT));
}

async function checkForPlayStoreUpdate(force = false): Promise<void> {
  if (!androidNative() || checking) return;

  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_COOLDOWN_MS) return;

  checking = true;
  lastCheckAt = now;

  try {
    const info = await AppUpdate.getAppUpdateInfo();
    const available =
      info.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE ||
      info.updateAvailability === AppUpdateAvailability.UPDATE_IN_PROGRESS;

    if (!available) return;

    const priority = info.updatePriority ?? 0;
    const staleDays = info.clientVersionStalenessDays ?? 0;
    const wantsImmediate =
      Boolean(info.immediateUpdateAllowed) &&
      (priority >= IMMEDIATE_PRIORITY || staleDays >= STALE_DAYS_FOR_IMMEDIATE);

    if (wantsImmediate) {
      await AppUpdate.performImmediateUpdate();
      return;
    }

    if (info.flexibleUpdateAllowed) {
      if (info.installStatus === FlexibleUpdateInstallStatus.DOWNLOADED) {
        notifyUpdateReady();
        return;
      }
      await AppUpdate.startFlexibleUpdate();
    }
  } catch {
    /* Play services unavailable or user dismissed — ignore */
  } finally {
    checking = false;
  }
}

export async function completePlayStoreUpdate(): Promise<void> {
  if (!androidNative()) return;
  await AppUpdate.completeFlexibleUpdate();
}

export function initPlayStoreUpdates(): void {
  if (!androidNative()) return;

  if (!listenerBound) {
    listenerBound = true;

    void AppUpdate.addListener("onFlexibleUpdateStateChange", (state) => {
      if (state.installStatus === FlexibleUpdateInstallStatus.DOWNLOADED) {
        notifyUpdateReady();
      }
    });

    void App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void checkForPlayStoreUpdate();
    });
  }

  void checkForPlayStoreUpdate(true);
}

import { Capacitor } from "@capacitor/core";
import { GAME_PATH } from "./siteLinks";

export type AppRoute = "landing" | "game";

export function detectRoute(pathname = window.location.pathname): AppRoute {
  const path = pathname.replace(/\/$/, "") || "/";
  if (Capacitor.isNativePlatform()) return "game";
  if (path === GAME_PATH || path.startsWith(`${GAME_PATH}/`)) return "game";
  return "landing";
}

export function navigateTo(path: string): void {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function goToGame(): void {
  navigateTo(GAME_PATH);
}

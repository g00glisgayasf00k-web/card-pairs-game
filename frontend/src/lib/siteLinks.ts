/** Public URLs for the marketing site and store listings. */

export const GAME_PATH = "/game";

/** Override in production with your live listing URL if different. */
export const PLAY_STORE_URL =
  import.meta.env.VITE_PLAY_STORE_URL ??
  "https://play.google.com/store/apps/details?id=com.royalpokermatch&pli=1";

export const PRIVACY_URL = "/privacy.html";

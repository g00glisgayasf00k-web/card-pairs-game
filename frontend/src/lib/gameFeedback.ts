const MUTE_KEY = "royalMatchMuted";

export type GameSfx =
  | "clear"
  | "invalid"
  | "win"
  | "combo"
  | "chest"
  | "daily"
  | "fail"
  | "tap"
  | "bomb"
  | "arrow"
  | "rainbow"
  | "joker"
  | "power";

type HapticKind =
  | "clear"
  | "invalid"
  | "win"
  | "combo"
  | "chest"
  | "daily"
  | "bomb"
  | "arrow"
  | "rainbow"
  | "power";

let audioCtx: AudioContext | null = null;
const muteListeners = new Set<(muted: boolean) => void>();

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function unlockGameAudio(): void {
  getAudioContext();
}

export function isGameMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGameMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
  muteListeners.forEach((fn) => fn(muted));
}

export function toggleGameMuted(): boolean {
  const next = !isGameMuted();
  setGameMuted(next);
  if (!next) playSfx("tap");
  return next;
}

export function onGameMuteChange(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => muteListeners.delete(listener);
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType,
  gain: number,
  delay = 0
): void {
  if (isGameMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const start = ctx.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.018);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

export function playSfx(kind: GameSfx): void {
  unlockGameAudio();
  switch (kind) {
    case "tap":
      tone(520, 0.06, "triangle", 0.05);
      break;
    case "clear":
      tone(523, 0.09, "triangle", 0.08);
      tone(784, 0.12, "triangle", 0.07, 0.05);
      break;
    case "combo":
      tone(659, 0.08, "square", 0.05);
      tone(880, 0.1, "triangle", 0.07, 0.05);
      tone(1174, 0.14, "triangle", 0.06, 0.1);
      break;
    case "invalid":
      tone(180, 0.12, "sawtooth", 0.05);
      tone(140, 0.14, "sawtooth", 0.04, 0.05);
      break;
    case "win":
      tone(523, 0.12, "triangle", 0.08);
      tone(659, 0.12, "triangle", 0.08, 0.1);
      tone(784, 0.14, "triangle", 0.08, 0.2);
      tone(1046, 0.22, "triangle", 0.09, 0.32);
      break;
    case "chest":
      tone(392, 0.1, "triangle", 0.07);
      tone(523, 0.12, "triangle", 0.08, 0.08);
      tone(784, 0.18, "triangle", 0.08, 0.16);
      break;
    case "daily":
      tone(587, 0.1, "triangle", 0.07);
      tone(740, 0.12, "triangle", 0.07, 0.08);
      tone(880, 0.16, "triangle", 0.08, 0.16);
      break;
    case "fail":
      tone(220, 0.16, "triangle", 0.06);
      tone(165, 0.22, "triangle", 0.05, 0.1);
      break;
    case "bomb":
      tone(90, 0.18, "sawtooth", 0.09);
      tone(55, 0.28, "square", 0.07, 0.04);
      tone(180, 0.12, "triangle", 0.05, 0.08);
      break;
    case "arrow":
      tone(420, 0.08, "square", 0.05);
      tone(640, 0.1, "triangle", 0.06, 0.04);
      tone(880, 0.12, "triangle", 0.05, 0.09);
      break;
    case "rainbow":
      tone(523, 0.1, "triangle", 0.06);
      tone(659, 0.1, "triangle", 0.06, 0.06);
      tone(784, 0.12, "triangle", 0.06, 0.12);
      tone(988, 0.16, "triangle", 0.07, 0.18);
      break;
    case "joker":
      tone(740, 0.08, "triangle", 0.06);
      tone(988, 0.12, "triangle", 0.06, 0.06);
      break;
    case "power":
      tone(660, 0.08, "triangle", 0.06);
      tone(990, 0.14, "triangle", 0.07, 0.06);
      break;
  }
}

export function haptic(kind: HapticKind): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  const patterns: Record<HapticKind, number | number[]> = {
    clear: 14,
    combo: [12, 24, 18],
    invalid: [28, 36, 28],
    win: [18, 30, 18, 30, 36],
    chest: [16, 24, 28],
    daily: [12, 20, 16],
    bomb: [18, 24, 36, 20, 40],
    arrow: [10, 16, 18],
    rainbow: [12, 18, 12, 18, 22],
    power: [14, 20, 16],
  };
  try {
    navigator.vibrate(patterns[kind]);
  } catch {
    /* some WebViews reject vibrate */
  }
}

export function playClearFeedback(combo: boolean): void {
  playSfx(combo ? "combo" : "clear");
  haptic(combo ? "combo" : "clear");
}

export function playInvalidFeedback(): void {
  playSfx("invalid");
  haptic("invalid");
}

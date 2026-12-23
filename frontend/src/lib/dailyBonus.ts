import { ukDateKey } from "./energy";
import { loadProgress, saveProgress, defaultProgress } from "./progress";

const STORAGE_KEY = "royalMatchDailyBonus";

export const DAILY_BONUS_GEMS = [15, 20, 25, 30, 40, 50, 80] as const;

interface DailyBonusState {
  lastClaimDate: string | null;
  streak: number;
}

export interface DailyBonusStatus {
  canClaim: boolean;
  streak: number;
  nextDay: number;
  reward: number;
  claimedToday: boolean;
}

function yesterdayKey(today = ukDateKey()): string {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function loadState(): DailyBonusState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { lastClaimDate: null, streak: 0 };
    const parsed = JSON.parse(raw) as Partial<DailyBonusState>;
    return {
      lastClaimDate: typeof parsed.lastClaimDate === "string" ? parsed.lastClaimDate : null,
      streak: Math.max(0, Math.floor(parsed.streak ?? 0)),
    };
  } catch {
    return { lastClaimDate: null, streak: 0 };
  }
}

function saveState(state: DailyBonusState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function nextStreak(state: DailyBonusState, today: string): number {
  if (!state.lastClaimDate) return 1;
  if (state.lastClaimDate === today) return Math.max(1, state.streak);
  if (state.lastClaimDate === yesterdayKey(today)) {
    return (Math.max(1, state.streak) % DAILY_BONUS_GEMS.length) + 1;
  }
  return 1;
}

export function getDailyBonusStatus(now = new Date()): DailyBonusStatus {
  const today = ukDateKey(now);
  const state = loadState();
  const claimedToday = state.lastClaimDate === today;
  const upcoming = claimedToday ? Math.max(1, state.streak) : nextStreak(state, today);
  const reward = DAILY_BONUS_GEMS[(upcoming - 1) % DAILY_BONUS_GEMS.length]!;
  return {
    canClaim: !claimedToday,
    streak: claimedToday ? Math.max(1, state.streak) : Math.max(0, upcoming - 1),
    nextDay: upcoming,
    reward,
    claimedToday,
  };
}

/** Claim today's login gems. Returns gems granted, or 0 if already claimed. */
export function claimDailyBonus(): number {
  const status = getDailyBonusStatus();
  if (!status.canClaim) return 0;

  const today = ukDateKey();
  saveState({ lastClaimDate: today, streak: status.nextDay });

  const saved = loadProgress() ?? { ...defaultProgress(), v: 9 as const, updatedAt: Date.now() };
  saveProgress({
    ...saved,
    credits: saved.credits + status.reward,
  });
  return status.reward;
}

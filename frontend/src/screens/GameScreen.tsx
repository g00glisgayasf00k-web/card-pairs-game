import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { submitScore } from "../lib/api";
import {
  HAND_BLURB,
  HAND_DISPLAY,
  HAND_RANK_ORDER,
  HAND_SCORE_LIST,
  POWER_BUY_OPTIONS,
  SPECIALS_EARN_BY_HAND,
  SPECIALS_GUIDE,
  findMatchingGoal,
  powerBuySpecial,
  type FullHandResult,
  type HandLabel,
  type PowerBuyKind,
  type SpecialType,
} from "../lib/pokerHands";
import { campaignLeaderboardPoints, campaignLeaderboardPointsFromProgress, computeLevelStars, challengeKey, challengeProgress, comboLabel, comboMultiplier, formatChallenge, formatChallengeLabel, applyHandToChallengeCounts, buildChallengeMissionConfig, getLevelConfig, levelPointsMet, levelRequirementsMet, movesRemaining, MAX_LEVEL, outOfMoves, type HandCounts } from "../lib/levels";
import {
  isGameMuted,
  onGameMuteChange,
  playSfx,
  toggleGameMuted,
  haptic,
} from "../lib/gameFeedback";
import {
  canAffordMovesPack,
  HINT_COST,
  MOVES_PACKS,
  SHUFFLE_COST,
} from "../lib/credits";
import {
  MAX_ENERGY,
  clearEnergyPaidLevel,
  syncEnergyState,
  trySpendEnergyForRetry,
} from "../lib/energy";
import { beginLevelAttempt, levelAttemptCostsEnergy } from "../lib/levelAttempt";
import {
  claimMilestoneChest,
  hasClaimedMilestoneChest,
  isMilestoneChestLevel,
  rollMilestoneChestGems,
} from "../lib/milestoneChest";
import {
  blockerIntroContent,
  blockersGuideText,
  markBlockerIntroSeen,
  pendingBlockerIntro,
  type BlockerIntroKind,
} from "../lib/blockers";
import {
  applyServerCredits,
  clearProgress,
  defaultProgress,
  loadProgress,
  PROGRESS_IMPORTED_EVENT,
  saveProgress,
} from "../lib/progress";
import { applyCardSuitStyleToDocument } from "../lib/cardStyle";
import {
  getLevel1SeedBoard,
  getTutorialStepConfig,
  isLevel1TutorialActive,
  TUTORIAL_FREE_STEP,
} from "../lib/tutorialLevel1";
import { SpecialArt } from "../components/SpecialArt";
import {
  buildFreshRunForLevel,
  markLevelComplete,
  shouldResumeSavedRun,
} from "../lib/levelProgress";
import { formatLevelId } from "../lib/levelMap";
import { GameBoard, type GameBoardHandle } from "../components/GameBoard";
import { HOME_ASSETS, HomeKitShell } from "../components/home";
import { ProfileModal } from "../components/ProfileModal";
import { GemShopModal } from "../components/GemShopModal";
import { OutOfEnergyModal } from "../components/OutOfEnergyModal";
import {
  raceHandPoints,
  rollGoalPayoutMult,
  SCORE_RACE_GOAL_MULT_MAX,
  SCORE_RACE_GOAL_MULT_MIN,
  SCORE_RACE_HAND_LIMIT,
} from "../lib/scoreRaceMission";
import { markChallengeResultsSeen } from "../lib/challengeResultSeen";
import { fetchChallenge, forfeitChallenge, leaveQuickMatch, submitChallenge, submitTournamentRun, type ChallengeDto, type ChallengeMissionDto } from "../lib/api";
import type { TournamentBoardPick } from "../lib/tournamentTiers";
import { onHardwareBack } from "../lib/nativeBack";

export interface ChallengeMatch {
  id: number;
  level: number;
  boardSeed: number;
  mission?: ChallengeMissionDto | null;
  kind?: "friend" | "quick" | string;
  wagerGems?: number;
  /** Quick-match challenger pays energy; friend duels use gem wagers instead. */
  youAre: "challenger" | "opponent";
  /** When the other player already finished — ISO deadline to submit or DQ. */
  finishDeadlineAt?: string | null;
}

interface Props {
  username: string | null;
  /** Global level from map (e.g. 1-3 → 3). Omit to resume saved campaign. */
  startLevel?: number;
  /** Async friend challenge — seeded board, no campaign unlock. */
  challengeMatch?: ChallengeMatch | null;
  /** Cup entry — seeded random board from the cup’s Solo range. */
  tournamentMatch?: TournamentBoardPick | null;
  onMenu: () => void;
  onSignOut?: () => void;
  /** Guest Level 1 — no cloud save; prompt account after the first clear. */
  guestMode?: boolean;
  onGuestNeedAccount?: () => void;
}

type Phase = "playing" | "round_complete" | "campaign_complete" | "moves_failed";

interface RunState {
  level: number;
  levelScore: number;
  levelHands: number;
  levelHandCounts: HandCounts;
  lifetimeHandCounts: HandCounts;
  handsCleared: number;
  bestHand: HandLabel;
  credits: number;
  /** Extra moves bought this attempt (not persisted). */
  bonusMoves: number;
  tutorialStep: number;
}


function formatFinishCountdown(deadlineIso: string, nowMs: number): string {
  const end = Date.parse(deadlineIso);
  if (!Number.isFinite(end)) return "";
  const ms = Math.max(0, end - nowMs);
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatRaceClock(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const tenths = Math.floor((Math.max(0, ms) % 1000) / 100);
  return `${m}:${s.toString().padStart(2, "0")}.${tenths}`;
}

function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m <= 0) return `${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function applyChallengeElo(
  youAre: "challenger" | "opponent",
  elo: { challenger_elo: number; opponent_elo: number }
) {
  const saved = loadProgress();
  if (!saved) return;
  const nextElo = youAre === "challenger" ? elo.challenger_elo : elo.opponent_elo;
  saveProgress({ ...saved, elo: nextElo });
}

function gamePortal(node: ReactNode) {
  if (typeof document === "undefined") return null;
  return createPortal(node, document.body);
}

function initRunState(startLevel?: number): RunState {
  const saved = loadProgress();

  if (startLevel === undefined) {
    if (saved) {
      return {
        level: saved.level,
        levelScore: saved.levelScore,
        levelHands: saved.levelHands,
        levelHandCounts: saved.levelHandCounts ?? {},
        lifetimeHandCounts: saved.lifetimeHandCounts ?? {},
        handsCleared: saved.handsCleared,
        bestHand: saved.bestHand,
        credits: saved.credits,
        bonusMoves: 0,
        tutorialStep: saved.tutorialStep ?? 0,
      };
    }
    const defaults = defaultProgress();
    return { ...defaults, bonusMoves: 0 } as RunState;
  }

  if (saved && shouldResumeSavedRun(startLevel, saved)) {
    return {
      level: saved.level,
      levelScore: saved.levelScore,
      levelHands: saved.levelHands,
      levelHandCounts: saved.levelHandCounts ?? {},
      lifetimeHandCounts: saved.lifetimeHandCounts ?? {},
      handsCleared: saved.handsCleared,
      bestHand: saved.bestHand,
      credits: saved.credits,
      bonusMoves: 0,
      tutorialStep: saved.tutorialStep ?? 0,
    };
  }

  const fresh = buildFreshRunForLevel(startLevel, saved);
  return {
    ...fresh,
    handsCleared: saved?.handsCleared ?? 0,
    lifetimeHandCounts: saved?.lifetimeHandCounts ?? {},
    bestHand: saved?.bestHand ?? "pair",
    credits: saved?.credits ?? defaultProgress().credits,
    bonusMoves: 0,
  };
}

export function GameScreen({
  username,
  startLevel,
  challengeMatch,
  tournamentMatch,
  onMenu,
  onSignOut,
  guestMode = false,
  onGuestNeedAccount,
}: Props) {
  const savedSnapshot = useRef(loadProgress());
  const isChallenge = Boolean(challengeMatch);
  const isTournament = Boolean(tournamentMatch);
  /** Energy already paid at the multiplayer/tournament modal before entering. */
  const challengeEnergyFree = isChallenge || isTournament;
  const isSpecialRun = isChallenge || isTournament;
  const isQuickRace = Boolean(challengeMatch && challengeMatch.kind === "quick");
  const isChallengeRace = Boolean(
    challengeMatch &&
      (challengeMatch.kind === "quick" ||
        challengeMatch.mission?.mode === "score_race" ||
        typeof challengeMatch.mission?.hand_limit === "number")
  );
  const isScoreRace = isChallengeRace || isTournament;
  const isReplaySession = useRef(
    !isSpecialRun &&
      startLevel !== undefined &&
      ((savedSnapshot.current?.completedLevels.includes(startLevel) ?? false) ||
        startLevel < (savedSnapshot.current?.highestUnlocked ?? 1))
  );

  const [run, setRun] = useState<RunState>(() =>
    initRunState(tournamentMatch?.level ?? challengeMatch?.level ?? startLevel)
  );
  const { level, levelScore, levelHands, levelHandCounts, handsCleared, bestHand, credits, bonusMoves, tutorialStep } = run;

  // Keep four-colour (or classic) deck CSS in sync whenever a match mounts.
  useEffect(() => {
    applyCardSuitStyleToDocument();
  }, []);

  useEffect(() => onGameMuteChange(setMuted), []);

  const [phase, setPhase] = useState<Phase>("playing");
  const [completedLevel, setCompletedLevel] = useState<number | null>(null);
  const [completedStats, setCompletedStats] = useState<{
    score: number;
    hands: number;
    stars: number;
    handCounts: HandCounts;
  } | null>(null);
  const [challengeResult, setChallengeResult] = useState<ChallengeDto | null>(null);
  const [finishClockMs, setFinishClockMs] = useState(() => Date.now());
  const [tournamentPlace, setTournamentPlace] = useState<number | null>(null);
  const [tournamentSubmitPending, setTournamentSubmitPending] = useState(false);
  const [goalBonusFlash, setGoalBonusFlash] = useState<{
    mult: number;
    points: number;
  } | null>(null);
  const [chestReward, setChestReward] = useState<{
    level: number;
    gems: number;
    opened: boolean;
    opening: boolean;
    /** Swap to open-crate art mid-animation. */
    revealOpen?: boolean;
  } | null>(null);
  const [showScores, setShowScores] = useState(false);
  const [showSpecials, setShowSpecials] = useState(false);
  const [showChallenges, setShowChallenges] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showGemShop, setShowGemShop] = useState(false);
  const [gemShopEnergyFocus, setGemShopEnergyFocus] = useState(false);
  const [walletTick, setWalletTick] = useState(0);
  const [energyBlocked, setEnergyBlocked] = useState(false);
  const [showOutOfEnergy, setShowOutOfEnergy] = useState(false);
  const energyBlockedActionRef = useRef<"start" | "advance" | "retry" | null>(null);
  const [boardKey, setBoardKey] = useState(0);
  const [tutorialPanelOpen, setTutorialPanelOpen] = useState(true);
  const [boardFeedback, setBoardFeedback] = useState<{ text: string; hint?: boolean } | null>(null);
  const [blockerIntro, setBlockerIntro] = useState<BlockerIntroKind | null>(null);
  const [confirmSpend, setConfirmSpend] = useState<"hint" | "shuffle" | "restart" | null>(null);
  const [confirmPowerBuy, setConfirmPowerBuy] = useState<{
    kind: PowerBuyKind;
    cost: number;
    name: string;
    art: SpecialType;
  } | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [exitBusy, setExitBusy] = useState(false);
  const levelScoreRef = useRef(levelScore);
  const levelHandsRef = useRef(levelHands);
  const levelHandCountsRef = useRef<HandCounts>(levelHandCounts);
  const handsClearedRef = useRef(handsCleared);
  const bestHandRef = useRef(bestHand);
  const levelRef = useRef(level);
  const advancingRef = useRef(false);
  const challengeSubmittedRef = useRef(false);
  const playDeadlineRef = useRef<string | null>(challengeMatch?.finishDeadlineAt ?? null);
  const [playDeadlineAt, setPlayDeadlineAt] = useState<string | null>(
    challengeMatch?.finishDeadlineAt ?? null
  );
  const raceStartedAtRef = useRef<number>(performance.now());
  const [raceClockMs, setRaceClockMs] = useState(0);
  const [eloDeltaShown, setEloDeltaShown] = useState<number | null>(null);
  const [comboStreak, setComboStreak] = useState(0);
  const comboStreakRef = useRef(0);
  const [muted, setMuted] = useState(() => isGameMuted());

  const boardRef = useRef<GameBoardHandle>(null);
  const boardFeedbackTimer = useRef<number | null>(null);
  const refreshWallet = useCallback(() => setWalletTick((t) => t + 1), []);

  levelScoreRef.current = levelScore;
  levelHandsRef.current = levelHands;
  levelHandCountsRef.current = levelHandCounts;
  handsClearedRef.current = handsCleared;
  bestHandRef.current = bestHand;
  levelRef.current = level;

  const cfg = useMemo(() => {
    if (challengeMatch?.mission) {
      const base = buildChallengeMissionConfig(challengeMatch.mission, challengeMatch.level);
      const race =
        challengeMatch.kind === "quick" ||
        challengeMatch.mission.mode === "score_race" ||
        typeof challengeMatch.mission.hand_limit === "number";
      if (race) {
        const handLimit =
          challengeMatch.mission.hand_limit ??
          challengeMatch.mission.move_limit ??
          SCORE_RACE_HAND_LIMIT;
        return {
          ...base,
          label: challengeMatch.kind === "quick" ? "Quick Play" : "Friend duel",
          targetPoints: 1,
          moveLimit: handLimit,
          starMoveLimits: { one: handLimit, two: handLimit, three: handLimit },
        };
      }
      return base;
    }
    if (tournamentMatch) {
      return tournamentMatch.cfg;
    }
    return getLevelConfig(level);
  }, [challengeMatch, tournamentMatch, level]);
  const effectiveMoveLimit = cfg.moveLimit + bonusMoves;
  const pointsMet = levelScore >= cfg.targetPoints;
  const nextCfg = getLevelConfig(level + 1);

  const starMoveTarget = cfg.starMoveLimits.three;
  const twoStarMoveTarget = cfg.starMoveLimits.two;
  const oneStarMoveTarget = cfg.starMoveLimits.one;
  const effectiveThreeStarLimit = starMoveTarget + bonusMoves;
  const movesLeft = movesRemaining(effectiveMoveLimit, levelHands);
  const movesLeftFor3 = movesRemaining(effectiveThreeStarLimit, levelHands);
  const threeStarBudgetLost = levelHands > effectiveThreeStarLimit;
  const movesLow = movesLeftFor3 <= 2 && movesLeftFor3 > 0;
  const movesCritical = movesLeft === 0;
  const movesOverStar = threeStarBudgetLost && movesLeft > 0;
  const movesEfficientFor2 = levelHands <= twoStarMoveTarget;
  const movesEfficientFor3 = levelHands <= starMoveTarget;
  const challengesComplete = cfg.challenges.every(
    (c) => challengeProgress(levelHandCounts, c) >= c.minCount
  );

  const preferJokerGoals = useMemo(
    () =>
      cfg.challenges
        .filter((c) => challengeProgress(levelHandCounts, c) < c.minCount)
        .map((c) => ({
          hand: c.hand,
          ranks: c.ranks,
          suit: c.suit,
        })),
    [cfg.challenges, levelHandCounts]
  );

  const tutorialActive = isLevel1TutorialActive(level, tutorialStep);
  const tutorialConfig = tutorialActive ? getTutorialStepConfig(tutorialStep) : null;
  const level1SeedBoard = level === 1 ? getLevel1SeedBoard(tutorialStep) : undefined;
  const tutorialFreePlay = level === 1 && tutorialStep >= TUTORIAL_FREE_STEP;
  const showChallengeUi = isSpecialRun || level > 1 || tutorialFreePlay;

  useEffect(() => {
    if (tutorialActive) setTutorialPanelOpen(true);
  }, [tutorialActive, tutorialStep]);

  useEffect(() => {
    if (!isScoreRace || phase !== "playing") return;
    raceStartedAtRef.current = performance.now();
    setRaceClockMs(0);
    const id = window.setInterval(() => {
      setRaceClockMs(performance.now() - raceStartedAtRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [isScoreRace, phase, boardKey]);
  const challengesDone = cfg.challenges.filter(
    (c) => challengeProgress(levelHandCounts, c) >= c.minCount
  ).length;
  const challengesTotal = cfg.challenges.length;

  const completedCfg = completedLevel
    ? challengeMatch?.mission
      ? buildChallengeMissionConfig(challengeMatch.mission, completedLevel)
      : tournamentMatch
        ? tournamentMatch.cfg
        : getLevelConfig(completedLevel)
    : null;

  const persistRun = useCallback((next: RunState) => {
    const saved = loadProgress() ?? defaultProgress();
    const onFrontier = next.level === saved.highestUnlocked;

    // Spread saved so cosmetics (four-color deck), elo, etc. are never dropped mid-run.
    saveProgress({
      ...saved,
      level: onFrontier ? next.level : saved.level,
      levelScore: onFrontier ? next.levelScore : saved.levelScore,
      levelHands: onFrontier ? next.levelHands : saved.levelHands,
      levelHandCounts: onFrontier ? next.levelHandCounts : saved.levelHandCounts,
      lifetimeHandCounts: next.lifetimeHandCounts,
      handsCleared: next.handsCleared,
      bestHand: next.bestHand,
      credits: next.credits,
      energy: saved.energy,
      energyRegenAt: saved.energyRegenAt,
      energyPaidLevel: saved.energyPaidLevel ?? null,
      streak: 0,
      tutorialStep: next.level === 1 ? next.tutorialStep : saved.tutorialStep,
      milestoneChestsClaimed: saved.milestoneChestsClaimed ?? [],
      fourColorDeckOwned: Boolean(saved.fourColorDeckOwned),
      cardSuitStyle: saved.cardSuitStyle === "four_color" ? "four_color" : "classic",
    });
  }, []);

  useEffect(() => {
    persistRun(run);
  }, [run, persistRun]);

  useEffect(() => {
    const syncWalletFromCloud = () => {
      const saved = loadProgress();
      if (!saved) return;
      setRun((prev) => ({ ...prev, credits: saved.credits }));
      refreshWallet();
    };
    window.addEventListener(PROGRESS_IMPORTED_EVENT, syncWalletFromCloud);
    return () => window.removeEventListener(PROGRESS_IMPORTED_EVENT, syncWalletFromCloud);
  }, [refreshWallet]);

  useEffect(
    () => () => {
      if (boardFeedbackTimer.current) window.clearTimeout(boardFeedbackTimer.current);
    },
    []
  );

  const handleBoardFeedback = useCallback((message: string | null, hint = false) => {
    if (boardFeedbackTimer.current) window.clearTimeout(boardFeedbackTimer.current);
    if (!message) {
      setBoardFeedback(null);
      return;
    }
    setBoardFeedback({ text: message, hint });
    if (!hint) {
      boardFeedbackTimer.current = window.setTimeout(() => setBoardFeedback(null), 1500);
    }
  }, []);

  const dismissBoardFeedback = useCallback(() => {
    if (boardFeedbackTimer.current) window.clearTimeout(boardFeedbackTimer.current);
    setBoardFeedback(null);
    boardRef.current?.clearHint();
  }, []);

  const revealHintNow = useCallback((): boolean => {
    const unmet = cfg.challenges.filter(
      (c) => challengeProgress(levelHandCounts, c) < c.minCount
    );
    const goals = unmet.map((c) => ({
      hand: c.hand,
      ranks: c.ranks,
      suit: c.suit,
    }));
    const result = boardRef.current?.revealHint(goals);
    if (!result) {
      handleBoardFeedback(
        "No hint available — there’s no valid 5-card hand on the board right now. Try Shuffle.",
        true
      );
      return false;
    }

    // Only name a goal if this path actually credits it (ranks/suits must match).
    const matchedGoal = findMatchingGoal(result, goals);
    const matchedChallenge = matchedGoal
      ? unmet.find(
          (c) =>
            c.hand === matchedGoal.hand &&
            (matchedGoal.ranks == null ||
              (c.ranks?.length === matchedGoal.ranks.length &&
                c.ranks.every((r, i) => r === matchedGoal.ranks![i]))) &&
            (matchedGoal.suit == null || c.suit === matchedGoal.suit)
        )
      : undefined;

    const label = matchedChallenge
      ? formatChallengeLabel(matchedChallenge)
      : HAND_DISPLAY[result.hand] ?? result.hand.replace(/_/g, " ");

    handleBoardFeedback(`Start here for ${label}`, true);
    return true;
  }, [cfg.challenges, levelHandCounts, handleBoardFeedback]);

  const advanceLevel = useCallback(() => {
    advancingRef.current = false;
    clearEnergyPaidLevel();
    const nextLevel = levelRef.current + 1;
    if (!beginLevelAttempt(nextLevel)) {
      energyBlockedActionRef.current = "advance";
      setShowOutOfEnergy(true);
      setEnergyBlocked(true);
      return;
    }
    setEnergyBlocked(false);
    levelScoreRef.current = 0;
    levelHandsRef.current = 0;
    levelHandCountsRef.current = {};
    setRun((prev) => ({
      ...prev,
      level: prev.level + 1,
      levelScore: 0,
      levelHands: 0,
      levelHandCounts: {},
      bonusMoves: 0,
      tutorialStep: 0,
    }));
    setBoardFeedback(null);
    setBoardKey((k) => k + 1);
    setCompletedLevel(null);
    setCompletedStats(null);
    comboStreakRef.current = 0;
    setComboStreak(0);
    setPhase("playing");
  }, []);

  const openMilestoneChest = useCallback(() => {
    setChestReward((prev) => {
      if (!prev || prev.opened || prev.opening) return prev;
      return { ...prev, opening: true };
    });
    // Mid-shake: swap to the open crate so the lid lifts as gems appear.
    window.setTimeout(() => {
      setChestReward((cur) =>
        cur && cur.opening && !cur.opened ? { ...cur, revealOpen: true } : cur
      );
    }, 420);
    // End of open animation: award gems into the wallet.
    window.setTimeout(() => {
      setChestReward((cur) => {
        if (!cur || !cur.opening) return cur;
        const nextCredits = claimMilestoneChest(cur.level, cur.gems);
        window.setTimeout(() => {
          setRun((run) => ({ ...run, credits: nextCredits }));
          savedSnapshot.current = loadProgress();
        }, 0);
        return { ...cur, opening: false, opened: true, revealOpen: true };
      });
    }, 850);
  }, []);

  const finishMilestoneChest = useCallback(() => {
    if (!chestReward?.opened) return;
    setChestReward(null);
    if (isReplaySession.current || levelRef.current >= MAX_LEVEL) {
      if (isReplaySession.current) onMenu();
      return;
    }
    advanceLevel();
  }, [chestReward, advanceLevel, onMenu]);

  const retryLevel = useCallback(() => {
    advancingRef.current = false;
    if (!challengeEnergyFree && !trySpendEnergyForRetry(level)) {
      energyBlockedActionRef.current = "retry";
      setShowOutOfEnergy(true);
      return;
    }
    refreshWallet();
    setRun((prev) => ({
      ...prev,
      levelScore: 0,
      levelHands: 0,
      levelHandCounts: {},
      bonusMoves: 0,
      tutorialStep:
        level === 1
          ? tutorialStep < TUTORIAL_FREE_STEP
            ? 0
            : TUTORIAL_FREE_STEP
          : prev.tutorialStep,
    }));
    levelScoreRef.current = 0;
    levelHandsRef.current = 0;
    levelHandCountsRef.current = {};
    comboStreakRef.current = 0;
    setComboStreak(0);
    setPhase("playing");
    setBoardKey((k) => k + 1);
  }, [level, tutorialStep, refreshWallet, challengeEnergyFree]);

  const resumeAfterEnergy = useCallback(() => {
    setShowOutOfEnergy(false);
    setShowGemShop(false);
    refreshWallet();
    const saved = loadProgress();
    if (saved) setRun((prev) => ({ ...prev, credits: saved.credits }));
    const action = energyBlockedActionRef.current;
    energyBlockedActionRef.current = null;
    setEnergyBlocked(false);
    if (action === "advance") {
      advanceLevel();
    } else if (action === "retry") {
      retryLevel();
    } else if (action === "start" && startLevel !== undefined) {
      beginLevelAttempt(startLevel);
    }
  }, [refreshWallet, advanceLevel, retryLevel, startLevel]);

  const resolveConfirmSpend = useCallback(() => {
    const action = confirmSpend;
    if (!action) return;
    setConfirmSpend(null);

    if (action === "restart") {
      // retryLevel spends 1 energy (and opens the shop if empty).
      retryLevel();
      return;
    }

    const cost = action === "hint" ? HINT_COST : SHUFFLE_COST;
    if (credits < cost) {
      setGemShopEnergyFocus(false);
      setShowGemShop(true);
      return;
    }
    let performed = true;
    if (action === "hint") {
      performed = revealHintNow();
    } else {
      boardRef.current?.shuffle();
    }
    if (performed) {
      setRun((prev) => ({ ...prev, credits: Math.max(0, prev.credits - cost) }));
      refreshWallet();
    }
  }, [confirmSpend, credits, revealHintNow, refreshWallet, retryLevel]);

  useEffect(() => {
    if (phase === "round_complete" || phase === "campaign_complete") {
      playSfx("win");
      haptic("win");
    } else if (phase === "moves_failed") {
      playSfx("fail");
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing") return;
    if (isSpecialRun) return;
    const kind = pendingBlockerIntro(cfg.blockers, cfg.fixedObstacles);
    if (kind) {
      markBlockerIntroSeen(kind);
      setBlockerIntro(kind);
    }
  }, [level, phase, isSpecialRun, cfg.blockers, cfg.fixedObstacles]);

  const tryAdvanceLevel = useCallback(
    (score: number, handCounts: HandCounts, hands: number) => {
      if (phase !== "playing" || advancingRef.current) return false;
      if (level === 1 && tutorialStep < TUTORIAL_FREE_STEP && !isSpecialRun) return false;
      // Score races always run the full hand budget — goals pay ×10 on the finishing hand.
      if (isScoreRace) {
        if (hands < cfg.moveLimit) return false;
      } else if (!levelRequirementsMet(score, handCounts, cfg)) {
        return false;
      }

      advancingRef.current = true;
      setBoardFeedback(null);
      const stars = isScoreRace ? 0 : computeLevelStars(score, handCounts, hands, cfg);
      const durationMs = Math.max(1, Math.round(performance.now() - raceStartedAtRef.current));
      if (isScoreRace) setRaceClockMs(durationMs);

      if (isTournament && tournamentMatch) {
        setCompletedLevel(level);
        setCompletedStats({ score, hands, stars, handCounts: { ...handCounts } });
        setTournamentSubmitPending(true);
        setTournamentPlace(null);
        setPhase("round_complete");
        void submitTournamentRun(tournamentMatch.tierId, {
          hands,
          score,
          level: tournamentMatch.level,
          board_seed: tournamentMatch.boardSeed,
          target_points: tournamentMatch.cfg.targetPoints,
          duration_ms: durationMs,
        })
          .then((r) => {
            setTournamentPlace(r.place);
            setTournamentSubmitPending(false);
          })
          .catch(() => {
            setTournamentSubmitPending(false);
          });
        return true;
      }

      if (isChallenge && challengeMatch) {
        setCompletedLevel(level);
        setCompletedStats({ score, hands, stars, handCounts: { ...handCounts } });
        setPhase("round_complete");
        challengeSubmittedRef.current = true;
        void submitChallenge(challengeMatch.id, {
          stars,
          moves: hands,
          score,
          duration_ms: durationMs,
        })
          .then((r) => {
            if (typeof r.credits === "number") {
              applyServerCredits(r.credits, r.client_updated_at);
              refreshWallet();
              setRun((prev) => ({ ...prev, credits: r.credits ?? prev.credits }));
            }
            if (r.elo && challengeMatch.youAre) {
              const before = loadProgress()?.elo;
              applyChallengeElo(challengeMatch.youAre, r.elo);
              const after =
                challengeMatch.youAre === "challenger"
                  ? r.elo.challenger_elo
                  : r.elo.opponent_elo;
              if (typeof before === "number") setEloDeltaShown(after - before);
              else if (typeof r.elo.elo_delta === "number") {
                const won =
                  r.challenge.winner_user_id != null &&
                  ((challengeMatch.youAre === "challenger" &&
                    r.challenge.winner_user_id === r.challenge.challenger?.id) ||
                    (challengeMatch.youAre === "opponent" &&
                      r.challenge.winner_user_id === r.challenge.opponent?.id));
                const tied = r.challenge.winner_user_id == null;
                setEloDeltaShown(tied ? 0 : won ? r.elo.elo_delta : -r.elo.elo_delta);
              }
            }
            setChallengeResult(r.challenge);
          })
          .catch(() =>
            fetchChallenge(challengeMatch.id)
              .then((r) => {
                if (r.elo && challengeMatch.youAre) {
                  applyChallengeElo(challengeMatch.youAre, r.elo);
                }
                setChallengeResult(r.challenge);
              })
              .catch(() => {
                setChallengeResult(null);
              })
          );
        return true;
      }

      const savedStars = markLevelComplete(level, stars);
      savedSnapshot.current = loadProgress();
      setCompletedLevel(level);
      setCompletedStats({ score, hands, stars: savedStars, handCounts: { ...handCounts } });

      if (
        !isReplaySession.current &&
        isMilestoneChestLevel(level) &&
        !hasClaimedMilestoneChest(level)
      ) {
        playSfx("chest");
        haptic("chest");
        setChestReward({
          level,
          gems: rollMilestoneChestGems(level),
          opened: false,
          opening: false,
        });
      }

      if (level >= MAX_LEVEL) {
        setPhase("campaign_complete");
      } else {
        setPhase("round_complete");
      }
      return true;
    },
    [cfg, level, phase, tutorialStep, isChallenge, isTournament, isSpecialRun, isScoreRace, challengeMatch, tournamentMatch]
  );

  const handleTutorialStepComplete = useCallback(() => {
    setRun((prev) => {
      const nextStep = Math.min(TUTORIAL_FREE_STEP, prev.tutorialStep + 1);
      return { ...prev, tutorialStep: nextStep };
    });
  }, []);

  const handleHand = useCallback(
    (result: FullHandResult) => {
      const pts = result.totalPoints;
      const nextHands = levelHandsRef.current + 1;
      const prevCounts = levelHandCountsRef.current;
      const nextHandCounts = applyHandToChallengeCounts(
        prevCounts,
        cfg.challenges,
        result
      );
      let goalsJustCleared = 0;
      if (isScoreRace) {
        for (const c of cfg.challenges) {
          const before = challengeProgress(prevCounts, c);
          const after = challengeProgress(nextHandCounts, c);
          if (before < c.minCount && after >= c.minCount) {
            goalsJustCleared += 1;
          }
        }
      }
      let awarded = pts;
      if (!isScoreRace) {
        const nextCombo = comboStreakRef.current + 1;
        comboStreakRef.current = nextCombo;
        setComboStreak(nextCombo);
        awarded = Math.round(pts * comboMultiplier(nextCombo));
      }
      if (isScoreRace && goalsJustCleared > 0) {
        const mission = challengeMatch?.mission;
        const mult = rollGoalPayoutMult(
          typeof mission?.goal_payout_mult_min === "number"
            ? mission.goal_payout_mult_min
            : SCORE_RACE_GOAL_MULT_MIN,
          typeof mission?.goal_payout_mult_max === "number"
            ? mission.goal_payout_mult_max
            : SCORE_RACE_GOAL_MULT_MAX
        );
        awarded = raceHandPoints(pts, goalsJustCleared, mult);
        setGoalBonusFlash({ mult, points: awarded });
        window.setTimeout(() => setGoalBonusFlash(null), 2200);
      } else if (isScoreRace) {
        awarded = raceHandPoints(pts, 0);
      }
      const nextScore = levelScoreRef.current + awarded;
      levelHandsRef.current = nextHands;
      levelScoreRef.current = nextScore;
      levelHandCountsRef.current = nextHandCounts;

      setRun((prev) => {
        const nextBest =
          HAND_RANK_ORDER[result.hand] > HAND_RANK_ORDER[prev.bestHand]
            ? result.hand
            : prev.bestHand;
        const prevLifetime = prev.lifetimeHandCounts ?? {};
        const nextLifetime: HandCounts = {
          ...prevLifetime,
          [result.hand]: (prevLifetime[result.hand] ?? 0) + 1,
        };
        bestHandRef.current = nextBest;
        handsClearedRef.current = prev.handsCleared + 1;
        return {
          ...prev,
          handsCleared: prev.handsCleared + 1,
          levelHands: nextHands,
          levelScore: nextScore,
          levelHandCounts: nextHandCounts,
          lifetimeHandCounts: nextLifetime,
          bestHand: nextBest,
        };
      });
      const advanced = tryAdvanceLevel(nextScore, nextHandCounts, nextHands);
      if (
        !advanced &&
        !isScoreRace &&
        !levelPointsMet(nextScore, cfg) &&
        outOfMoves(effectiveMoveLimit, nextHands)
      ) {
        setPhase("moves_failed");
      }
      return awarded;
    },
    [tryAdvanceLevel, cfg, effectiveMoveLimit, isScoreRace, challengeMatch]
  );

  const handleInvalidSwipe = useCallback(() => {
    if (isScoreRace) return;
    comboStreakRef.current = 0;
    setComboStreak(0);
  }, [isScoreRace]);

  const handleBuyMoves = useCallback((packId: string) => {
    setRun((prev) => {
      const pack = MOVES_PACKS.find((p) => p.id === packId);
      if (!pack || prev.credits < pack.cost) return prev;
      return {
        ...prev,
        credits: prev.credits - pack.cost,
        bonusMoves: prev.bonusMoves + pack.moves,
      };
    });
    setPhase("playing");
  }, []);

  const handleActivation = useCallback(
    (pts: number) => {
      const nextScore = levelScoreRef.current + pts;
      levelScoreRef.current = nextScore;
      setRun((prev) => ({
        ...prev,
        levelScore: nextScore,
      }));
      tryAdvanceLevel(nextScore, levelHandCountsRef.current, levelHandsRef.current);
    },
    [tryAdvanceLevel]
  );

  const submitRunScore = () => {
    if (levelHandsRef.current <= 0 && levelScoreRef.current <= 0) return;
    const saved = loadProgress();
    if (!saved) return;
    const pts = campaignLeaderboardPointsFromProgress(saved);
    if (pts <= 0) return;
    submitScore({
      points: pts,
      hands_cleared: saved.handsCleared,
      best_hand: saved.bestHand,
    }).catch(() => {});
  };

  const leaveToMenu = () => {
    submitRunScore();
    if (isChallenge && challengeMatch?.kind === "quick") {
      void leaveQuickMatch().catch(() => undefined);
    }
    onMenu();
  };

  /** Soft exit — challenges warn before recording a 0 forfeit. */
  const handleExit = () => {
    if (isChallenge && challengeMatch && !challengeSubmittedRef.current) {
      setConfirmExit(true);
      return;
    }
    leaveToMenu();
  };

  const confirmForfeitExit = async () => {
    if (!challengeMatch || challengeSubmittedRef.current) {
      setConfirmExit(false);
      leaveToMenu();
      return;
    }
    setExitBusy(true);
    try {
      await forfeitChallenge(challengeMatch.id);
      challengeSubmittedRef.current = true;
    } catch {
      // Still leave so the player isn’t stuck; server may settle on next poll.
    } finally {
      setExitBusy(false);
      setConfirmExit(false);
    }
    leaveToMenu();
  };

  const finishCampaign = () => {
    submitRunScore();
    clearProgress();
    onMenu();
  };

  // Clear Quick Play / friend result badges once the player has seen the outcome.
  useEffect(() => {
    if (challengeResult?.status === "completed" && challengeResult.id) {
      markChallengeResultsSeen([challengeResult.id]);
    }
  }, [challengeResult?.status, challengeResult?.id]);

  const boardLocked = phase !== "playing" || energyBlocked;

  const energyState = syncEnergyState();
  const energy = energyState.energy;
  void walletTick;

  const handleBuyPower = useCallback(
    (kind: PowerBuyKind, cost: number, name: string) => {
      if (boardLocked) {
        handleBoardFeedback("Power-ups can only be added while the board is active.", true);
        return;
      }
      if (credits < cost) {
        handleBoardFeedback(`You need ${cost} gems to buy ${name}.`, true);
        return;
      }
      const special = powerBuySpecial(kind);
      if (!boardRef.current?.buyPower(special)) {
        handleBoardFeedback("No regular card is available for that power-up.", true);
        return;
      }

      const nextCredits = credits - cost;
      setRun((prev) => ({ ...prev, credits: nextCredits }));
      const saved = loadProgress();
      if (saved) saveProgress({ ...saved, credits: nextCredits });
      refreshWallet();
      handleBoardFeedback(`${name} added to a random card.`);
    },
    [boardLocked, credits, handleBoardFeedback, refreshWallet]
  );

  const confirmBuyPower = useCallback(() => {
    if (!confirmPowerBuy) return;
    const { kind, cost, name } = confirmPowerBuy;
    setConfirmPowerBuy(null);
    handleBuyPower(kind, cost, name);
  }, [confirmPowerBuy, handleBuyPower]);

  const waitDeadlineAt =
    challengeResult?.finish_deadline_at ??
    (challengeResult?.status === "active" ? playDeadlineAt : null) ??
    null;
  const activePlayDeadline =
    phase === "playing" && !challengeSubmittedRef.current ? playDeadlineAt : null;
  const countdownDeadline = waitDeadlineAt || activePlayDeadline;
  const countdownLabel = countdownDeadline
    ? formatFinishCountdown(countdownDeadline, finishClockMs)
    : "";

  useEffect(() => {
    if (!countdownDeadline) return;
    setFinishClockMs(Date.now());
    const id = window.setInterval(() => setFinishClockMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [countdownDeadline]);

  // While waiting for the other player, poll so DQ / completion updates the results screen.
  useEffect(() => {
    if (!isChallenge || !challengeMatch || phase !== "round_complete") return;
    if (challengeResult?.status === "completed") return;
    const pull = () => {
      void fetchChallenge(challengeMatch.id)
        .then((r) => {
          setChallengeResult(r.challenge);
          if (r.elo && challengeMatch.youAre) {
            const before = loadProgress()?.elo;
            applyChallengeElo(challengeMatch.youAre, r.elo);
            const after =
              challengeMatch.youAre === "challenger"
                ? r.elo.challenger_elo
                : r.elo.opponent_elo;
            if (typeof before === "number" && r.challenge.status === "completed") {
              setEloDeltaShown(after - before);
            }
          }
          if (r.challenge.finish_deadline_at) {
            playDeadlineRef.current = r.challenge.finish_deadline_at;
            setPlayDeadlineAt(r.challenge.finish_deadline_at);
          }
        })
        .catch(() => undefined);
    };
    pull();
    const id = window.setInterval(pull, 4000);
    return () => window.clearInterval(id);
  }, [isChallenge, challengeMatch, phase, challengeResult?.status]);

  // During Quick Play, learn if the opponent finished first (10-minute clock).
  useEffect(() => {
    if (!isChallenge || !challengeMatch || phase !== "playing") return;
    if (challengeMatch.kind !== "quick") return;
    const pull = () => {
      void fetchChallenge(challengeMatch.id)
        .then((r) => {
          const deadline = r.challenge.finish_deadline_at ?? null;
          if (deadline && deadline !== playDeadlineRef.current) {
            playDeadlineRef.current = deadline;
            setPlayDeadlineAt(deadline);
          }
          if (r.challenge.status === "completed" || r.challenge.status === "expired") {
            setChallengeResult(r.challenge);
          }
        })
        .catch(() => undefined);
    };
    pull();
    const id = window.setInterval(pull, 8000);
    return () => window.clearInterval(id);
  }, [isChallenge, challengeMatch, phase]);

  useEffect(() => {
    if (energy >= MAX_ENERGY) return;
    const id = window.setInterval(() => refreshWallet(), 60_000);
    return () => window.clearInterval(id);
  }, [energy, refreshWallet]);

  useEffect(() => {
    if (startLevel === undefined) return;
    refreshWallet();
    if (challengeEnergyFree) return;
    if (!levelAttemptCostsEnergy(startLevel)) return;
    if (!beginLevelAttempt(startLevel)) {
      energyBlockedActionRef.current = "start";
      setEnergyBlocked(true);
      setShowOutOfEnergy(true);
    }
  }, [startLevel, refreshWallet, challengeEnergyFree]);

  useEffect(() => {
    return onHardwareBack(() => {
      if (showGemShop) {
        setShowGemShop(false);
        return true;
      }
      if (showOutOfEnergy) {
        setShowOutOfEnergy(false);
        return true;
      }
      if (showProfile) {
        setShowProfile(false);
        return true;
      }
      if (confirmExit) {
        setConfirmExit(false);
        return true;
      }
      if (confirmSpend) {
        setConfirmSpend(null);
        return true;
      }
      if (confirmPowerBuy) {
        setConfirmPowerBuy(null);
        return true;
      }
      if (showSpecials) {
        setShowSpecials(false);
        return true;
      }
      if (phase === "round_complete" || phase === "moves_failed" || phase === "campaign_complete") {
        handleExit();
        return true;
      }
      handleExit();
      return true;
    });
  }, [
    showGemShop,
    showOutOfEnergy,
    showProfile,
    confirmExit,
    confirmSpend,
    confirmPowerBuy,
    showSpecials,
    phase,
    handleExit,
  ]);

  const handleWalletChange = useCallback(() => {
    refreshWallet();
    const saved = loadProgress();
    if (saved) {
      setRun((prev) => ({ ...prev, credits: saved.credits }));
    }
    if (energyBlockedActionRef.current && hasEnergyFromSync()) {
      resumeAfterEnergy();
    }
  }, [refreshWallet, resumeAfterEnergy]);

  function hasEnergyFromSync(): boolean {
    return syncEnergyState().energy >= 1;
  }

  return (
    <div className="game-screen">
      <div className="mobile-shell mobile-shell--framed">
        <header className={`game-hud${tutorialActive || tutorialFreePlay ? " game-hud--lesson" : ""}`}>
          <div
            className={`moves-banner${movesLow ? " moves-banner--low" : ""}${movesOverStar ? " moves-banner--over-star" : ""}${movesCritical || phase === "moves_failed" ? " moves-banner--critical" : ""}`}
            role="status"
            aria-live="polite"
            title={
              threeStarBudgetLost
                ? `3★ budget used — ${movesLeft} move${movesLeft === 1 ? "" : "s"} left to clear the level`
                : `${movesLeftFor3} of ${effectiveThreeStarLimit} moves left for 3★ (${movesLeft} total remaining)`
            }
          >
            <div className="moves-banner__row">
              <button
                type="button"
                className="game-back-btn"
                onClick={handleExit}
                aria-label="Back to menu"
                title="Back to menu"
              >
                ←
              </button>
              <div className="moves-banner__main">
                <div className="moves-banner__head">
                  {isScoreRace ? (
                    <>
                      <span className="moves-banner__count">
                        {levelHands}/{cfg.moveLimit}
                      </span>
                      <span className="moves-banner__label">hands</span>
                      <span className="moves-banner__limit">· {formatRaceClock(raceClockMs)}</span>
                    </>
                  ) : threeStarBudgetLost ? (
                    <>
                      <span className="moves-banner__label moves-banner__label--warn">3★ budget used</span>
                      <span className="moves-banner__limit">
                        · {movesLeft} move{movesLeft === 1 ? "" : "s"} to clear
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="moves-banner__count">{movesLeftFor3}</span>
                      <span className="moves-banner__label">
                        move{movesLeftFor3 === 1 ? "" : "s"} left for 3★
                      </span>
                      <span className="moves-banner__limit">/ {effectiveThreeStarLimit}</span>
                    </>
                  )}
                  <button
                    type="button"
                    className="moves-banner__gems"
                    onClick={() => {
                      setGemShopEnergyFocus(false);
                      setShowGemShop(true);
                    }}
                    title="Gems — tap to buy more"
                  >
                    <span className="moves-banner__gems-icon" aria-hidden>
                      <img src="/assets/header/icon_gems.svg" alt="" width={16} height={16} />
                    </span>
                    <span className="moves-banner__gems-val">{credits}</span>
                  </button>
                </div>
                <div className="moves-banner__track">
                  <div
                    className="moves-banner__fill"
                    style={{ width: `${Math.max(0, (movesLeftFor3 / effectiveThreeStarLimit) * 100)}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="moves-banner__mute hud-chip-btn"
                onClick={() => setMuted(toggleGameMuted())}
                aria-label={muted ? "Unmute sounds" : "Mute sounds"}
                title={muted ? "Unmute sounds" : "Mute sounds"}
              >
                {muted ? "🔇" : "🔊"}
              </button>
              <button
                type="button"
                className="moves-banner__profile hud-chip-btn hud-labeled-chip"
                onClick={() => setShowProfile(true)}
                title={username ? "Your profile" : "Guest profile"}
              >
                <span className="hud-labeled-chip__label">Profile</span>
                <span className="hud-labeled-chip__body moves-banner__profile-icon" aria-hidden>
                  <img src="/assets/header/icon_profile.svg" alt="" width={22} height={22} />
                </span>
              </button>
            </div>
          </div>

          <div className="game-hud__row">
            <div
              className="level-badge hud-labeled-chip"
              title={
                isTournament
                  ? tournamentMatch?.tierName ?? "Tournament"
                  : isChallenge
                    ? cfg.label
                    : `Level ${level} of ${MAX_LEVEL} · ${cfg.label}`
              }
            >
              <span className="hud-labeled-chip__label">
                {isTournament ? "Cup" : isChallenge ? "Duel" : "Level"}
              </span>
              <span className="hud-labeled-chip__body">
                <span className="level-badge__num">
                  {isTournament ? "★" : isChallenge ? "VS" : formatLevelId(level)}
                </span>
              </span>
            </div>

            <div
              className="score-chip score-chip--compact score-chip--target hud-labeled-chip"
              title={
                isScoreRace
                  ? `Score ${levelScore.toLocaleString()} · hand ${levelHands}/${cfg.moveLimit} · ${formatRaceClock(raceClockMs)}`
                  : `Target: ${levelScore.toLocaleString()} / ${cfg.targetPoints.toLocaleString()} points`
              }
            >
              <span className="hud-labeled-chip__label">{isScoreRace ? "Score" : "Target"}</span>
              <span className="hud-labeled-chip__body">
                {isScoreRace ? (
                  <>
                    <span className="score-chip__value">{levelScore.toLocaleString()}</span>
                    <span className="score-chip__sep">·</span>
                    <span className="score-chip__target">
                      {levelHands}/{cfg.moveLimit}
                    </span>
                    <span className="score-chip__sep">·</span>
                    <span className="score-chip__target">{formatRaceClock(raceClockMs)}</span>
                  </>
                ) : (
                  <>
                    <span className="score-chip__icon" aria-hidden>$</span>
                    <span className="score-chip__value">{levelScore.toLocaleString()}</span>
                    <span className="score-chip__sep">/</span>
                    <span className="score-chip__target">{cfg.targetPoints.toLocaleString()}</span>
                  </>
                )}
              </span>
            </div>

            <button
              type="button"
              className="energy-chip hud-chip-btn hud-labeled-chip"
              onClick={() => {
                setGemShopEnergyFocus(true);
                setShowGemShop(true);
              }}
              title="Energy — max 12, +1 every 2 hours"
            >
              <span className="hud-labeled-chip__label">Energy</span>
              <span className="hud-labeled-chip__body">
                <span className="energy-chip__icon" aria-hidden>⚡</span>
                <span className="energy-chip__val">{energy}/{MAX_ENERGY}</span>
              </span>
            </button>

          </div>
        </header>

        {activePlayDeadline && countdownLabel && (
          <div className="game-goalbar" role="status" aria-live="polite">
            <div className="game-goalbar__goals">
              <span className="tutorial-goal-chip">
                Opponent finished · {countdownLabel} left or DQ
              </span>
            </div>
          </div>
        )}

        {showChallengeUi && cfg.challenges.length > 0 && (
          <div
            className={`game-goalbar${cfg.challenges.length >= 4 ? " game-goalbar--many" : ""}`}
            aria-label="Level goals"
          >
            <div className="game-goalbar__goals">
                {cfg.challenges.map((c) => {
                  const have = challengeProgress(levelHandCounts, c);
                  const done = have >= c.minCount;
                  return (
                    <span
                      key={challengeKey(c)}
                      className={`tutorial-goal-chip${done ? " tutorial-goal-chip--done" : ""}`}
                      title={
                        isScoreRace
                          ? `${formatChallenge(c)} — clear for a random ×${SCORE_RACE_GOAL_MULT_MIN}–×${SCORE_RACE_GOAL_MULT_MAX} bonus`
                          : formatChallenge(c)
                      }
                    >
                      {done ? "✓" : "○"} {formatChallengeLabel(c)} ({Math.min(have, c.minCount)}/{c.minCount})
                    </span>
                  );
                })}
            </div>
            <button
              type="button"
              className={`game-goalbar__open${pointsMet && !challengesComplete ? " game-goalbar__open--alert" : ""}`}
              onClick={() => setShowChallenges(true)}
              title="Mission goals — point target and hand challenges"
              aria-label={`Goals ${challengesDone} of ${challengesTotal} complete`}
            >
              <span className="game-goalbar__open-label">Goals</span>
              <span className="game-goalbar__open-count">
                {challengesDone}/{challengesTotal}
              </span>
              <span className="game-goalbar__open-chev" aria-hidden>
                ›
              </span>
            </button>
            {goalBonusFlash && (
              <p className="game-goalbar__bonus" role="status">
                Goal ×{goalBonusFlash.mult} · +{goalBonusFlash.points.toLocaleString()}
              </p>
            )}
          </div>
        )}

        {goalBonusFlash && (
          <div className="race-award-toast" role="status" aria-live="polite">
            <span className="race-award-toast__mult">×{goalBonusFlash.mult}</span>
            <span className="race-award-toast__pts">+{goalBonusFlash.points.toLocaleString()}</span>
            <span className="race-award-toast__label">Goal bonus!</span>
          </div>
        )}

        {!isScoreRace && comboLabel(comboStreak) && (
          <p className="combo-bar combo-bar--hud" role="status" aria-live="polite">
            {comboLabel(comboStreak)} · {comboStreak} hands
          </p>
        )}

        <div className="mobile-shell__play">
          {tutorialActive && tutorialConfig && (
            <div
              className={`tutorial-overlay${tutorialPanelOpen ? " tutorial-overlay--open" : " tutorial-overlay--collapsed"}`}
            >
              {tutorialPanelOpen ? (
                <div className="tutorial-overlay__panel" role="region" aria-label="Lesson tips">
                  <div className="tutorial-overlay__head">
                    <span className="tutorial-overlay__tag">Lesson {tutorialConfig.lesson}/3</span>
                    <span className="tutorial-overlay__title">{tutorialConfig.title}</span>
                    <button
                      type="button"
                      className="tutorial-overlay__toggle"
                      onClick={() => setTutorialPanelOpen(false)}
                      aria-expanded={true}
                      aria-label="Hide lesson tips"
                    >
                      Hide
                    </button>
                  </div>
                  <p className="tutorial-overlay__summary">{tutorialConfig.summary}</p>
                  <details className="tutorial-overlay__details">
                    <summary className="tutorial-overlay__more">More info</summary>
                    <p className="tutorial-overlay__text">{tutorialConfig.message}</p>
                  </details>
                </div>
              ) : (
                <button
                  type="button"
                  className="tutorial-overlay__chip"
                  onClick={() => setTutorialPanelOpen(true)}
                  aria-expanded={false}
                  aria-label={`Show lesson ${tutorialConfig.lesson} tips`}
                >
                  <span>Lesson {tutorialConfig.lesson}/3</span>
                  <span className="tutorial-overlay__chip-title">{tutorialConfig.title}</span>
                  <span className="tutorial-overlay__chip-expand" aria-hidden>
                    Show
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="play-arena">
            <main className={`board-stage${boardLocked ? " board-stage--locked" : ""}`}>
              <div className="board-stage__frame">
                <GameBoard
                  ref={boardRef}
                  key={boardKey}
                  embedded
                  locked={boardLocked}
                  seedBoard={isSpecialRun ? undefined : level1SeedBoard}
                  boardSeed={tournamentMatch?.boardSeed ?? challengeMatch?.boardSeed}
                  guidedPath={isSpecialRun ? undefined : tutorialConfig?.guidedPath}
                  tutorialExpectedHand={isSpecialRun ? undefined : tutorialConfig?.expectedHand}
                  tutorialWrongSwipeHint={isSpecialRun ? undefined : tutorialConfig?.wrongSwipeHint}
                  onTutorialStepComplete={
                    !isSpecialRun && tutorialActive ? handleTutorialStepComplete : undefined
                  }
                  blockerConfig={cfg.blockers}
                  fixedObstacles={cfg.fixedObstacles}
                  preferJokerGoals={preferJokerGoals}
                  onHand={handleHand}
                  onActivation={handleActivation}
                  onInvalidSwipe={handleInvalidSwipe}
                  onFeedback={handleBoardFeedback}
                />
              </div>

              {boardFeedback && (
                boardFeedback.hint ? (
                  <div className="board-hint-banner" role="status" aria-live="polite">
                    <p className="board-hint-banner__text">{boardFeedback.text}</p>
                    <button
                      type="button"
                      className="board-hint-banner__dismiss"
                      onClick={dismissBoardFeedback}
                      aria-label="Dismiss hint message"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <div className="board-hand-toast" role="status" aria-live="polite">
                    {boardFeedback.text}
                  </div>
                )
              )}
            </main>
          </div>

          <nav className="action-bar action-bar--bottom" aria-label="Game actions">
            <button
              type="button"
              className="action-btn action-btn--restart"
              onClick={() => setConfirmSpend("restart")}
              disabled={boardLocked || tutorialActive}
              title={
                tutorialActive
                  ? "Finish the lesson first"
                  : challengeEnergyFree
                    ? "Restart this duel — free"
                    : "Restart this level — costs 1 energy"
              }
            >
              <span className="action-btn__icon">↺</span>
              <span className="action-btn__label">Restart</span>
              <span className="action-btn__cost action-btn__cost--energy">
                {challengeEnergyFree ? "Free" : "⚡1"}
              </span>
            </button>
            <button
              type="button"
              className="action-btn action-btn--hint"
              onClick={() => setConfirmSpend("hint")}
              disabled={boardLocked || tutorialActive}
              title={tutorialActive ? "Finish the lesson first" : `Show a card to start toward a goal hand — costs ${HINT_COST} gem`}
            >
              <span className="action-btn__icon">💡</span>
              <span className="action-btn__label">Hint</span>
              <span className="action-btn__cost action-btn__cost--gem">💎{HINT_COST}</span>
            </button>
            <button
              type="button"
              className="action-btn action-btn--shuffle"
              onClick={() => setConfirmSpend("shuffle")}
              disabled={boardLocked || tutorialActive}
              title={tutorialActive ? "Finish the lesson first" : `Shuffle the board — costs ${SHUFFLE_COST} gem`}
            >
              <span className="action-btn__icon">🔀</span>
              <span className="action-btn__label">Shuffle</span>
              <span className="action-btn__cost action-btn__cost--gem">💎{SHUFFLE_COST}</span>
            </button>
            <button
              type="button"
              className="action-btn action-btn--specials"
              onClick={() => setShowSpecials(true)}
              title="How arrow, bomb, joker, and rainbow power-ups work"
            >
              <span className="action-btn__powers-art" aria-hidden>
                <SpecialArt type="joker" className="special-art--btn" />
              </span>
              <span className="action-btn__label">Powers</span>
            </button>
            <button
              type="button"
              className="action-btn action-btn--scores"
              onClick={() => setShowScores(true)}
              title="Points awarded for each poker hand"
            >
              <span className="action-btn__icon">📋</span>
              <span className="action-btn__label">Payouts</span>
            </button>
          </nav>
        </div>
      </div>

      {phase === "round_complete" && completedLevel !== null && completedCfg && isChallenge &&
        gamePortal(
        <div className="modal-overlay levelup-overlay round-complete-overlay">
          <div className="modal levelup-modal round-complete-modal">
            <div className="levelup-badge round-complete-badge">
              {isQuickRace ? "RACE OVER!" : "CHALLENGE CLEAR!"}
            </div>
            <h2>{isQuickRace ? "Quick Play" : "Shared board duel"}</h2>
            <p className="levelup-label">
              {isQuickRace
                ? "Highest score wins · time breaks ties"
                : completedCfg.label}
            </p>
            {!isQuickRace && (
            <div className="round-complete-stars" aria-label={`${completedStats?.stars ?? 0} of 3 stars`}>
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`round-complete-star${i <= (completedStats?.stars ?? 0) ? " round-complete-star--lit" : ""}`}
                  aria-hidden
                >
                  ★
                </span>
              ))}
            </div>
            )}
            <div className="levelup-perks">
              <div className="perk">
                <span className="perk-icon">{isQuickRace ? "💰" : "💰"}</span>
                <span>
                  {isQuickRace
                    ? `${(completedStats?.score ?? 0).toLocaleString()} pts · ${completedStats?.hands ?? 0}/${cfg.moveLimit} hands · ${formatDurationMs(raceClockMs)}`
                    : `${completedStats?.score.toLocaleString() ?? 0} pts · ${completedStats?.hands ?? 0} moves`}
                </span>
              </div>
              {(() => {
                if (!challengeResult) {
                  return (
                    <div className="perk">
                      <span className="perk-icon">…</span>
                      <span>Submitting result…</span>
                    </div>
                  );
                }
                const mine =
                  challengeResult.you_are === "challenger"
                    ? challengeResult.challenger_result
                    : challengeResult.opponent_result;
                const theirs =
                  challengeResult.you_are === "challenger"
                    ? challengeResult.opponent_result
                    : challengeResult.challenger_result;
                const myId =
                  challengeResult.you_are === "challenger"
                    ? challengeResult.challenger?.id
                    : challengeResult.opponent?.id;
                const opponentName =
                  challengeResult.you_are === "challenger"
                    ? challengeResult.opponent?.username
                    : challengeResult.challenger?.username;
                const isQuick = (challengeResult.kind ?? challengeMatch?.kind) === "quick";
                const formatAttempt = (a: NonNullable<typeof mine>) =>
                  isQuick
                    ? a.forfeited
                      ? "Forfeit"
                      : `${a.score.toLocaleString()} pts · ${formatDurationMs(a.duration_ms)}`
                    : `${a.stars}★ / ${a.moves}m / ${a.score.toLocaleString()} pts`;
                if (!theirs) {
                  return (
                    <>
                      <div className="perk">
                        <span className="perk-icon">📤</span>
                        <span>
                          Your result locked in ·{" "}
                          {mine
                            ? formatAttempt(mine)
                            : isQuick
                              ? `${(completedStats?.score ?? 0).toLocaleString()} pts · ${formatDurationMs(raceClockMs)}`
                              : `${completedStats?.stars ?? 0}★ / ${completedStats?.hands ?? 0}m / ${(completedStats?.score ?? 0).toLocaleString()} pts`}
                        </span>
                      </div>
                      <div className="perk">
                        <span className="perk-icon">⏳</span>
                        <span>
                          Waiting for {opponentName ?? "opponent"}
                          {isQuick && countdownLabel
                            ? ` · ${countdownLabel} left or DQ`
                            : isQuick
                              ? " · they have 10 minutes"
                              : "…"}
                        </span>
                      </div>
                    </>
                  );
                }
                const wager = challengeResult.wager_gems || 0;
                const pot = wager * 2;
                const outcome =
                  challengeResult.winner_user_id == null
                    ? "Tie"
                    : challengeResult.winner_user_id === myId
                      ? "You win!"
                      : "You lose";
                const gemNote =
                  wager < 1
                    ? null
                    : challengeResult.winner_user_id == null
                      ? `Wager returned · ${wager}💎`
                      : challengeResult.winner_user_id === myId
                        ? `You won the pot · +${pot}💎`
                        : `Pot lost · ${wager}💎`;
                return (
                  <>
                    <div className="perk">
                      <span className="perk-icon">🏆</span>
                      <span>{outcome}</span>
                    </div>
                    {isQuick && eloDeltaShown != null && (
                      <div className="perk">
                        <span className="perk-icon">📈</span>
                        <span>
                          Rating {eloDeltaShown > 0 ? "+" : ""}
                          {eloDeltaShown}
                          {eloDeltaShown === 0 ? " (no change)" : ""}
                        </span>
                      </div>
                    )}
                    {gemNote && (
                      <div className="perk">
                        <span className="perk-icon">💎</span>
                        <span>{gemNote}</span>
                      </div>
                    )}
                    <div className="perk">
                      <span className="perk-icon">👤</span>
                      <span>
                        You {mine ? formatAttempt(mine) : "—"}
                        {" · "}
                        {opponentName ?? "Opp"} {formatAttempt(theirs)}
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>
            <button type="button" className="btn ghost" onClick={onMenu}>
              Back to lobby
            </button>
          </div>
        </div>
        )}

      {phase === "round_complete" && completedLevel !== null && completedCfg && isTournament && tournamentMatch &&
        gamePortal(
        <div className="modal-overlay levelup-overlay round-complete-overlay">
          <div className="modal levelup-modal round-complete-modal">
            <div className="levelup-badge round-complete-badge">CUP CLEAR!</div>
            <h2>{tournamentMatch.tierName}</h2>
            <p className="levelup-label">Tournament run complete</p>
            <div className="levelup-perks">
              <div className="perk">
                <span className="perk-icon">💰</span>
                <span>
                  {(completedStats?.score ?? 0).toLocaleString()} pts · {completedStats?.hands ?? 0}/
                  {tournamentMatch.cfg.moveLimit} hands · {formatDurationMs(raceClockMs)}
                </span>
              </div>
              <div className="perk">
                <span className="perk-icon">🏁</span>
                <span>
                  {tournamentSubmitPending
                    ? "Submitting rank…"
                    : tournamentPlace != null
                      ? `Your best rank: #${tournamentPlace}`
                      : "Result saved"}
                </span>
              </div>
              <div className="perk">
                <span className="perk-icon">★</span>
                <span>Highest score wins · time breaks ties</span>
              </div>
            </div>
            <button type="button" className="btn ghost" onClick={onMenu}>
              Back to lobby
            </button>
          </div>
        </div>
        )}

      {phase === "round_complete" && completedLevel !== null && completedCfg && !isSpecialRun &&
        gamePortal(
        <div className="modal-overlay levelup-overlay round-complete-overlay">
          <div className="modal levelup-modal round-complete-modal">
            <div className="levelup-badge round-complete-badge">ROUND COMPLETE!</div>
            <h2>Level {completedLevel} cleared</h2>
            <p className="levelup-label">{completedCfg.label}</p>
            <div className="round-complete-confetti" aria-hidden>
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
            <div className="round-complete-stars" aria-label={`${completedStats?.stars ?? 0} of 3 stars`}>
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`round-complete-star${i <= (completedStats?.stars ?? 0) ? " round-complete-star--lit" : ""}`}
                  style={{ animationDelay: `${0.12 * i}s` }}
                  aria-hidden
                >
                  ★
                </span>
              ))}
            </div>
            <div className="levelup-perks">
              <div className="perk">
                <span className="perk-icon">💰</span>
                <span>{completedStats?.score.toLocaleString() ?? 0} pts this round</span>
              </div>
              <div className="perk">
                <span className="perk-icon">🃏</span>
                <span>{completedStats?.hands ?? 0} hands cleared</span>
              </div>
              {completedCfg.challenges.map((c) => {
                const have = completedStats
                  ? challengeProgress(completedStats.handCounts, c)
                  : 0;
                const done = have >= c.minCount;
                return (
                  <div className="perk" key={challengeKey(c)}>
                    <span className="perk-icon">{done ? "✓" : "○"}</span>
                    <span>{formatChallenge(c)}</span>
                  </div>
                );
              })}
              {(completedStats?.stars ?? 0) < 3 && (
                <div className="perk perk--hint">
                  <span className="perk-icon">💡</span>
                  <span>
                    {(completedStats?.stars ?? 0) < 2
                      ? `Hit ${completedCfg.targetPoints.toLocaleString()} pts with milestones in ≤${twoStarMoveTarget} moves for 2★`
                      : `Hit ${completedCfg.targetPoints.toLocaleString()} pts with milestones in ≤${starMoveTarget} moves for 3★`}
                  </span>
                </div>
              )}
              <div className="perk">
                <span className="perk-icon">⭐</span>
                <span>Up next: {nextCfg.label}</span>
              </div>
            </div>
            <p className="round-complete-hint">
              {chestReward
                ? "Milestone chest ready — open it for gems!"
                : guestMode
                  ? "Create a free account to save this win and unlock Level 2."
                  : isReplaySession.current
                    ? "Replay complete — head back to the map when you're ready."
                    : `Ready for level ${level + 1}?`}
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (chestReward) return;
                if (guestMode) {
                  onGuestNeedAccount?.();
                  return;
                }
                if (isReplaySession.current) {
                  onMenu();
                  return;
                }
                advanceLevel();
              }}
              disabled={Boolean(chestReward)}
            >
              {chestReward
                ? "Open chest first"
                : guestMode
                  ? "Save progress →"
                  : isReplaySession.current
                    ? "Back to map →"
                    : "Continue →"}
            </button>
          </div>
        </div>
        )}

      {chestReward &&
        gamePortal(
          <div className="modal-overlay levelup-overlay milestone-chest-overlay">
            <div className="modal levelup-modal milestone-chest-modal" role="dialog" aria-labelledby="milestone-chest-title">
              <div className="levelup-badge round-complete-badge">MILESTONE!</div>
              <h2 id="milestone-chest-title">Level {chestReward.level} chest</h2>
              <p className="levelup-label">
                {chestReward.opened
                  ? "Gems added to your balance"
                  : chestReward.opening
                    ? "Opening…"
                    : "Tap the chest to open your reward"}
              </p>
              <button
                type="button"
                className={`milestone-chest${
                  chestReward.opened
                    ? " milestone-chest--open"
                    : chestReward.opening
                      ? " milestone-chest--opening"
                      : ""
                }${chestReward.revealOpen ? " milestone-chest--revealed" : ""}`}
                onClick={() => {
                  if (!chestReward.opened && !chestReward.opening) openMilestoneChest();
                }}
                disabled={chestReward.opening}
                aria-label={chestReward.opened ? `${chestReward.gems} gems` : "Open chest"}
              >
                <span className="milestone-chest__burst" aria-hidden>
                  <span /><span /><span /><span /><span /><span />
                </span>
                <span className="milestone-chest__art-wrap">
                  <img
                    src="/assets/pixellab/star-chest.png"
                    alt=""
                    className="milestone-chest__art milestone-chest__art--closed"
                  />
                  <img
                    src="/assets/pixellab/star-chest-open.png"
                    alt=""
                    className="milestone-chest__art milestone-chest__art--open"
                  />
                </span>
                {(chestReward.opened || chestReward.revealOpen) && (
                  <span className="milestone-chest__gems">
                    <img src="/assets/header/icon_gems.svg" alt="" width={22} height={22} />
                    +{chestReward.gems}
                  </span>
                )}
              </button>
              {chestReward.opened ? (
                <button type="button" className="btn" onClick={finishMilestoneChest}>
                  Continue
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={openMilestoneChest}
                  disabled={chestReward.opening}
                >
                  {chestReward.opening ? "Opening…" : "Open chest"}
                </button>
              )}
            </div>
          </div>
        )}

      {phase === "moves_failed" &&
        gamePortal(
        <div className="modal-overlay levelup-overlay">
          <div className="modal levelup-modal moves-failed-modal game-over-modal">
            <div className="levelup-badge moves-failed-badge game-over-badge">OUT OF MOVES</div>
            <h2>Keep going?</h2>
            <p className="levelup-label">
              Level {formatLevelId(level)} — used all {effectiveMoveLimit} hands.
              {levelHands > starMoveTarget && (
                <> You&apos;re over the {starMoveTarget}-move budget for 3★.</>
              )}
            </p>
            <div className="moves-failed-progress" aria-hidden>
              <div
                className="moves-failed-progress__fill"
                style={{
                  width: `${Math.min(100, Math.round((levelScore / Math.max(1, cfg.targetPoints)) * 100))}%`,
                }}
              />
            </div>
            <p className="moves-failed-progress__label">
              {Math.min(100, Math.round((levelScore / Math.max(1, cfg.targetPoints)) * 100))}% of the
              point target
              {levelScore < cfg.targetPoints
                ? ` · ${(cfg.targetPoints - levelScore).toLocaleString()} pts short`
                : " · points cleared"}
            </p>
            <div className="levelup-perks">
              <div className="perk">
                <span className="perk-icon">💰</span>
                <span>{levelScore.toLocaleString()} / {cfg.targetPoints.toLocaleString()} pts</span>
              </div>
              <div className="perk">
                <span className="perk-icon">⭐</span>
                <span>
                  3★ needs ≤{starMoveTarget} moves · you used {levelHands}
                </span>
              </div>
              <div className="perk">
                <span className="perk-icon">💎</span>
                <span>{credits} gems available</span>
              </div>
            </div>

            <p className="moves-failed-buy-title">Buy more moves with gems</p>
            <ul className="moves-pack-list">
              {MOVES_PACKS.map((pack) => {
                const affordable = canAffordMovesPack(credits, pack.id);
                return (
                  <li key={pack.id}>
                    <button
                      type="button"
                      className={`moves-pack-btn${affordable ? "" : " moves-pack-btn--disabled"}`}
                      onClick={() => handleBuyMoves(pack.id)}
                      disabled={!affordable}
                    >
                      <span className="moves-pack-btn__moves">{pack.label}</span>
                      <span className="moves-pack-btn__cost">{pack.cost} 💎</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {cfg.challenges.some((c) => challengeProgress(levelHandCounts, c) < c.minCount) && (
              <p className="moves-failed-hint">
                Still needed:{" "}
                {cfg.challenges
                  .filter((c) => challengeProgress(levelHandCounts, c) < c.minCount)
                  .map((c) => formatChallengeLabel(c))
                  .join(" · ")}
              </p>
            )}

            {!MOVES_PACKS.some((p) => canAffordMovesPack(credits, p.id)) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setGemShopEnergyFocus(false);
                  setShowGemShop(true);
                }}
              >
                Get gems to keep going
              </button>
            )}

            <button type="button" className="btn btn-restart-level" onClick={retryLevel}>
              Restart level
            </button>
            <button type="button" className="btn ghost" onClick={handleExit}>
              {isChallenge ? "Exit duel…" : "Back to levels"}
            </button>
          </div>
        </div>
        )}

      {phase === "campaign_complete" &&
        gamePortal(
        <div className="modal-overlay levelup-overlay">
          <div className="modal levelup-modal">
            <div className="levelup-badge">YOU WIN!</div>
            <h2>All {MAX_LEVEL} levels cleared</h2>
            <p className="levelup-label">Ultimate champion</p>
            <div className="levelup-perks">
              <div className="perk">
                <span className="perk-icon">💰</span>
                <span>{campaignLeaderboardPoints(level, levelScore).toLocaleString()} campaign pts</span>
              </div>
              <div className="perk">
                <span className="perk-icon">🃏</span>
                <span>{handsCleared} hands cleared</span>
              </div>
              <div className="perk">
                <span className="perk-icon">👑</span>
                <span>Best: {HAND_DISPLAY[bestHand]}</span>
              </div>
            </div>
            <button type="button" className="btn" onClick={finishCampaign}>
              Finish →
            </button>
          </div>
        </div>
        )}

      {confirmExit &&
        gamePortal(
          <div
            className="modal-overlay scores-overlay"
            onClick={() => {
              if (!exitBusy) setConfirmExit(false);
            }}
            role="presentation"
          >
            <div
              className="modal scores-modal spend-confirm-modal"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-labelledby="exit-forfeit-title"
            >
              <div className="spend-confirm__icon" aria-hidden>
                🚪
              </div>
              <h2 id="exit-forfeit-title">Exit this duel?</h2>
              <p className="scores-note spend-confirm__note">
                {isQuickRace ? (
                  <>
                    If you leave now, you <strong>forfeit</strong> (counts as a loss on turns).
                    If your opponent also forfeits, the match is a <strong>draw</strong>.
                  </>
                ) : (
                  <>
                    If you leave now, your score will be recorded as{" "}
                    <strong>0★ / 0 moves / 0 pts</strong>.
                  </>
                )}
              </p>
              <div className="spend-confirm__actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={exitBusy}
                  onClick={() => setConfirmExit(false)}
                >
                  Stay
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={exitBusy}
                  onClick={() => void confirmForfeitExit()}
                >
                  {exitBusy ? "Leaving…" : "Exit with 0"}
                </button>
              </div>
            </div>
          </div>
        )}

      {confirmSpend &&
        gamePortal(
          (() => {
            const isEnergy = confirmSpend === "restart" && !challengeEnergyFree;
            const cost =
              confirmSpend === "hint"
                ? HINT_COST
                : confirmSpend === "shuffle"
                  ? SHUFFLE_COST
                  : challengeEnergyFree
                    ? 0
                    : 1;
            const icon =
              confirmSpend === "hint" ? "💡" : confirmSpend === "shuffle" ? "🔀" : "↺";
            const title =
              confirmSpend === "hint"
                ? "Get a hint?"
                : confirmSpend === "shuffle"
                  ? "Shuffle the board?"
                  : "Restart this level?";
            const desc =
              confirmSpend === "hint"
                ? "Reveal a card to start a goal hand."
                : confirmSpend === "shuffle"
                  ? "Reshuffle every card on the board."
                  : challengeEnergyFree
                    ? "Start this duel over with a fresh board — free for you."
                    : "Start this level over with a fresh board.";
            const currencyIcon = isEnergy ? "⚡" : "💎";
            const currencyName = isEnergy ? "energy" : "gem";
            const balance = isEnergy ? energy : credits;
            const balanceUnit = isEnergy ? "energy" : "gems";
            const canAfford = confirmSpend === "restart" && challengeEnergyFree ? true : balance >= cost;
            const confirmLabel =
              confirmSpend === "restart" && challengeEnergyFree
                ? "Restart"
                : canAfford
                  ? `Use ${currencyIcon} ${cost}`
                  : isEnergy
                    ? "Get energy"
                    : "Get gems";
            return (
              <div
                className="modal-overlay scores-overlay"
                onClick={() => setConfirmSpend(null)}
                role="presentation"
              >
                <div
                  className="modal scores-modal spend-confirm-modal"
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-labelledby="spend-confirm-title"
                >
                  <div className="spend-confirm__icon" aria-hidden>
                    {icon}
                  </div>
                  <h2 id="spend-confirm-title">{title}</h2>
                  <p className="scores-note spend-confirm__note">
                    {desc}
                    {confirmSpend === "restart" && challengeEnergyFree ? null : (
                      <>
                        {" "}
                        This costs{" "}
                        <strong>
                          {currencyIcon} {cost} {currencyName}
                        </strong>
                        .
                      </>
                    )}
                  </p>
                  {!(confirmSpend === "restart" && challengeEnergyFree) && (
                    <p className="spend-confirm__balance">
                      You have {currencyIcon} {balance} {balanceUnit}
                    </p>
                  )}
                  <div className="spend-confirm__actions">
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => setConfirmSpend(null)}
                    >
                      Cancel
                    </button>
                    <button type="button" className="btn" onClick={resolveConfirmSpend}>
                      {confirmLabel}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()
        )}

      {confirmPowerBuy &&
        gamePortal(
          <div
            className="modal-overlay scores-overlay powers-confirm-overlay"
            onClick={() => setConfirmPowerBuy(null)}
            role="presentation"
          >
            <div
              className="modal scores-modal spend-confirm-modal"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-labelledby="power-confirm-title"
            >
              <div className="spend-confirm__icon powers-confirm__art" aria-hidden>
                <SpecialArt type={confirmPowerBuy.art} className="special-art--tile" />
              </div>
              <h2 id="power-confirm-title">Buy {confirmPowerBuy.name}?</h2>
              <p className="scores-note spend-confirm__note">
                This will cost <strong>💎 {confirmPowerBuy.cost} gems</strong> and be randomly added
                to your gameboard.
              </p>
              <p className="spend-confirm__balance">You have 💎 {credits} gems</p>
              <div className="spend-confirm__actions">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setConfirmPowerBuy(null)}
                >
                  Cancel
                </button>
                <button type="button" className="btn" onClick={confirmBuyPower}>
                  Use 💎 {confirmPowerBuy.cost}
                </button>
              </div>
            </div>
          </div>
        )}

      {blockerIntro &&
        gamePortal(
        <div
          className="modal-overlay scores-overlay"
          onClick={() => setBlockerIntro(null)}
          role="presentation"
        >
          <div
            className="modal scores-modal blocker-intro-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="blocker-intro-title"
          >
            <div className="blocker-intro__icon" aria-hidden>
              {blockerIntroContent(blockerIntro).icon}
            </div>
            <h2 id="blocker-intro-title">{blockerIntroContent(blockerIntro).title}</h2>
            <ul className="blocker-intro__list">
              {blockerIntroContent(blockerIntro).lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <button type="button" className="btn" onClick={() => setBlockerIntro(null)}>
              Got it
            </button>
          </div>
        </div>
        )}

      {showChallenges && (
        <div
          className="modal-overlay scores-overlay"
          onClick={() => setShowChallenges(false)}
          role="presentation"
        >
          <div
            className="modal scores-modal challenges-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="challenges-title"
          >
            <h2 id="challenges-title">Mission goals</h2>
            <p className="scores-note">
              {isTournament
                ? tournamentMatch?.tierName ?? "Tournament"
                : isChallenge
                  ? cfg.label
                  : `Level ${formatLevelId(level)} · ${cfg.label}`}
            </p>

            <div className="challenges-modal__points">
              <span className="challenges-modal__points-label">Main goal</span>
              <span className="challenges-modal__points-val">
                Score {cfg.targetPoints.toLocaleString()} pts within {oneStarMoveTarget} moves
              </span>
              <span className="challenges-modal__points-sub">
                3★ budget: {effectiveThreeStarLimit} moves · {movesLeftFor3} left for 3★
                {movesLeft !== movesLeftFor3
                  ? ` · ${movesLeft} total to clear`
                  : ""}
                {cfg.challenges.length > 0
                  ? ` · ${cfg.challenges.length} milestone hand${cfg.challenges.length === 1 ? "" : "s"} along the way`
                  : ""}
              </span>
            </div>

            <h3 className="specials-subtitle">Star rating — score target and move budget</h3>
            <ul className="star-criteria-list star-criteria-list--modal">
              <li
                className={`star-criteria${pointsMet && challengesComplete && levelHands <= oneStarMoveTarget ? " star-criteria--done" : ""}`}
              >
                <span className="star-criteria__stars">★</span>
                <span>
                  <strong>Clear the level</strong> — score {cfg.targetPoints.toLocaleString()} pts, hit every
                  milestone hand, within {oneStarMoveTarget} moves.
                </span>
              </li>
              <li
                className={`star-criteria${pointsMet && challengesComplete && movesEfficientFor2 ? " star-criteria--done" : ""}`}
              >
                <span className="star-criteria__stars">★★</span>
                <span>
                  <strong>Speed run</strong> — hit {cfg.targetPoints.toLocaleString()} pts and milestones in{" "}
                  {twoStarMoveTarget} moves or fewer.
                </span>
              </li>
              <li
                className={`star-criteria${pointsMet && movesEfficientFor3 && challengesComplete ? " star-criteria--done" : ""}`}
              >
                <span className="star-criteria__stars">★★★</span>
                <span>
                  <strong>Perfect run</strong> — hit {cfg.targetPoints.toLocaleString()} pts and milestones in{" "}
                  {starMoveTarget} moves or fewer.
                </span>
              </li>
            </ul>

            {cfg.challenges.length > 0 && (
              <>
                <h3 className="specials-subtitle">Milestone hands</h3>
                <ul className="challenge-list challenge-list--modal">
                  {cfg.challenges.map((c) => {
                    const have = challengeProgress(levelHandCounts, c);
                    const done = have >= c.minCount;
                    return (
                      <li
                        key={challengeKey(c)}
                        className={`challenge-item challenge-item--modal${done ? " challenge-item--done" : ""}`}
                      >
                        <span className="challenge-item__mark">{done ? "✓" : "○"}</span>
                        <span className="challenge-item__text">{formatChallenge(c)}</span>
                        <span className="challenge-item__prog">
                          {have}/{c.minCount}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {(cfg.blockers || cfg.fixedObstacles.length > 0) && (
              <p className="scores-note scores-note--blockers">
                🧊 {blockersGuideText(cfg.fixedObstacles.length > 0)}
              </p>
            )}

            {pointsMet && !challengesComplete && (
              <p className="challenges-modal__warn">
                Points reached — finish the milestone hands below to clear the level.
              </p>
            )}

            <button
              type="button"
              className="btn scores-close"
              onClick={() => setShowChallenges(false)}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {showScores && (
        <div
          className="modal-overlay scores-overlay"
          onClick={() => setShowScores(false)}
          role="presentation"
        >
          <div
            className="modal scores-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="scores-title"
          >
            <h2 id="scores-title">Hand payouts</h2>
            <p className="scores-note">Every hand uses exactly 5 cards — base points shown below.</p>
            <ul className="scores-list">
              {HAND_SCORE_LIST.map(({ hand, points }) => (
                <li key={hand} className="scores-row">
                  <span className="scores-hand">
                    {HAND_DISPLAY[hand]}
                    <span className="scores-hand__blurb">{HAND_BLURB[hand]}</span>
                  </span>
                  <span className="scores-pts">{points.toLocaleString()}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn scores-close"
              onClick={() => setShowScores(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {showSpecials && (
        <HomeKitShell
          tone="shop"
          title="Powers"
          lead="Earn powers from poker hands or add one to a random card."
          brandIcon={HOME_ASSETS.nav.shop}
          onClose={() => setShowSpecials(false)}
          chip={
            <span className="hk-kit__chip">
              <img src={HOME_ASSETS.header.gems} alt="" />
              {credits.toLocaleString()}
            </span>
          }
        >
          <div className="powers-shop">
            {(cfg.blockers || cfg.fixedObstacles.length > 0) && (
              <p className="powers-shop__tip">
                Glass breaks in one hit. Crates need two — or one bomb blast.
              </p>
            )}

            <section className="powers-shop__section" aria-labelledby="buy-powers-title">
              <h3 id="buy-powers-title">Buy now</h3>
              <ul className="powers-shop__list">
                {POWER_BUY_OPTIONS.map((power) => (
                  <li key={power.kind} className="powers-shop-card">
                    <div className="powers-shop-card__art">
                      <SpecialArt type={power.art} className="special-art--tile" />
                    </div>
                    <div className="powers-shop-card__copy">
                      <strong>{power.name}</strong>
                      <span>{power.description}</span>
                    </div>
                    <button
                      type="button"
                      className="powers-shop-card__buy"
                      disabled={boardLocked || credits < power.cost}
                      onClick={() =>
                        setConfirmPowerBuy({
                          kind: power.kind,
                          cost: power.cost,
                          name: power.name,
                          art: power.art,
                        })
                      }
                    >
                      <img src={HOME_ASSETS.header.gems} alt="" />
                      {power.cost}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="powers-shop__section" aria-labelledby="power-guide-title">
              <h3 id="power-guide-title">How powers work</h3>
              <ul className="powers-guide-list">
                {SPECIALS_GUIDE.map((sp) => (
                  <li key={sp.type}>
                    <SpecialArt type={sp.type} className="special-art--tiny" />
                    <span>
                      <strong>{sp.name}</strong>
                      <small>{sp.effect}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="powers-rewards" aria-label="Rewards by hand">
              <h3 className="powers-rewards__title">Rewards by hand</h3>
              <ul className="powers-rewards__list">
                {SPECIALS_EARN_BY_HAND.map(({ hand, types }) => (
                  <li key={hand} className="powers-rewards__row">
                    <span className="powers-rewards__hand">{HAND_DISPLAY[hand]}</span>
                    <span className="powers-rewards__icons">
                      {types.map((type, index) => (
                        <SpecialArt key={`${hand}-${index}`} type={type} className="special-art--tiny" />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </HomeKitShell>
      )}

      {showProfile && (
        <ProfileModal
          username={username}
          onClose={() => setShowProfile(false)}
          onSignOut={onSignOut}
        />
      )}

      {showGemShop && (
        <GemShopModal
          emphasizeEnergy={gemShopEnergyFocus}
          onClose={() => setShowGemShop(false)}
          onBalanceChange={handleWalletChange}
        />
      )}

      {showOutOfEnergy && !showGemShop && (
        <OutOfEnergyModal
          onClose={() => setShowOutOfEnergy(false)}
          onRefilled={resumeAfterEnergy}
          onOpenTreasury={() => {
            setShowOutOfEnergy(false);
            setGemShopEnergyFocus(true);
            setShowGemShop(true);
          }}
        />
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { ProfileModal } from "../components/ProfileModal";
import { WelcomeOnboarding } from "../components/WelcomeOnboarding";
import { MultiplayerModal } from "../components/MultiplayerModal";
import { TournamentModal } from "../components/TournamentModal";
import { GemShopModal } from "../components/GemShopModal";
import { Leaderboard } from "../components/Leaderboard";
import {
  GameModeCard,
  HomeBottomNav,
  HomeHeader,
  HomeHeroBanner,
  HomeKitShell,
  HOME_ASSETS,
  type HomeNavTab,
} from "../components/home";
import { loadProgress, applyServerCredits } from "../lib/progress";
import { claimDailyBonus, getDailyBonusStatus } from "../lib/dailyBonus";
import { haptic, playSfx } from "../lib/gameFeedback";
import { MAX_LEVEL } from "../lib/levels";
import type { ChallengeDto } from "../lib/api";
import {
  ackTournamentPendingPrizes,
  fetchTournamentPendingPrizes,
} from "../lib/api";
import type { TournamentBoardPick } from "../lib/tournamentTiers";
import { useNotificationSummary } from "../lib/useNotificationSummary";
import { onHardwareBack } from "../lib/nativeBack";
import { TournamentPrizePopup, type PrizePopupItem } from "../components/TournamentPrizePopup";

interface Props {
  username: string | null;
  loggedIn: boolean;
  onSignOut: () => void;
  onSessionChange?: () => void;
  onPlay: () => void;
  onPlayChallenge: (challenge: ChallengeDto) => void;
  onPlayTournament: (board: TournamentBoardPick) => void;
  onTryLevel1?: () => void;
  guestNeedAccount?: boolean;
  onGuestAccountPromptSeen?: () => void;
  openChallengeSheet?: boolean;
  onChallengeSheetOpened?: () => void;
}

type HomeMenu = "leaderboard" | "rules" | "account" | "shop" | null;
type PlaySheet = "challenge" | "tournament" | null;

export function OnboardingScreen({
  username,
  loggedIn,
  onSignOut,
  onSessionChange,
  onPlay,
  onPlayChallenge,
  onPlayTournament,
  onTryLevel1,
  guestNeedAccount = false,
  onGuestAccountPromptSeen,
  openChallengeSheet,
  onChallengeSheetOpened,
}: Props) {
  const [menu, setMenu] = useState<HomeMenu>(null);
  const [playSheet, setPlaySheet] = useState<PlaySheet>(null);
  const [walletTick, setWalletTick] = useState(0);
  const [prizePopup, setPrizePopup] = useState<PrizePopupItem[] | null>(null);
  const { summary, refresh: refreshNotifs } = useNotificationSummary(loggedIn);
  const saved = loadProgress();
  const dailyBonus = getDailyBonusStatus();
  void walletTick;

  useEffect(() => {
    if (!openChallengeSheet) return;
    setPlaySheet("challenge");
    onChallengeSheetOpened?.();
  }, [openChallengeSheet, onChallengeSheetOpened]);

  useEffect(() => {
    if (!loggedIn) {
      setPrizePopup(null);
      return;
    }
    let cancelled = false;
    void fetchTournamentPendingPrizes()
      .then((r) => {
        if (cancelled) return;
        if (typeof r.credits === "number") {
          applyServerCredits(r.credits, r.client_updated_at);
          setWalletTick((t) => t + 1);
        }
        if (r.prizes.length === 0) return;
        setPrizePopup(
          r.prizes.map((p) => ({
            id: p.id,
            tierName: p.tier_name ?? p.tier_id,
            place: p.place,
            gems: p.gems,
          }))
        );
      })
      .catch(() => {
        /* offline / guest — ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  const dismissPrizes = useCallback(async () => {
    const ids = prizePopup?.map((p) => p.id);
    setPrizePopup(null);
    try {
      const r = await ackTournamentPendingPrizes(ids);
      if (typeof r.credits === "number") {
        applyServerCredits(r.credits, r.client_updated_at);
        setWalletTick((t) => t + 1);
      }
    } catch {
      /* already granted; ack can retry next launch */
    }
  }, [prizePopup]);

  useEffect(() => {
    return onHardwareBack(() => {
      if (prizePopup) {
        void dismissPrizes();
        return true;
      }
      if (playSheet) {
        setPlaySheet(null);
        return true;
      }
      if (menu) {
        setMenu(null);
        return true;
      }
      return false;
    });
  }, [playSheet, menu, prizePopup, dismissPrizes]);

  const closeMenu = () => setMenu(null);

  const handleAccountChange = () => {
    onSessionChange?.();
    setWalletTick((t) => t + 1);
  };

  const cleared = (saved?.completedLevels ?? []).length;
  const gems = saved?.credits ?? 0;
  const progressPct = Math.min(100, Math.round((cleared / MAX_LEVEL) * 100));

  const openTab = (tab: HomeNavTab) => {
    if (tab === "play") {
      setMenu(null);
      return;
    }
    if (tab === "scores") setMenu("leaderboard");
    else if (tab === "rules") setMenu("rules");
    else if (tab === "shop") setMenu("shop");
    else setMenu("account");
  };

  const activeTab: HomeNavTab =
    menu === "leaderboard"
      ? "scores"
      : menu === "rules"
        ? "rules"
        : menu === "shop"
          ? "shop"
          : menu === "account"
            ? "settings"
            : "play";

  return (
    <div className="bg-home-page flex min-h-dvh justify-center text-home-text">
      <div className="home-screen-shell relative flex w-full max-w-[420px] flex-col gap-4 px-4">
        <HomeHeader
          gems={gems}
          loggedIn={loggedIn}
          username={username}
          onShop={() => setMenu("shop")}
          onProfile={() => setMenu(menu === "account" ? null : "account")}
        />

        {loggedIn ? (
          <>
            <HomeHeroBanner />

            <div className={`daily-bonus${dailyBonus.canClaim ? " daily-bonus--ready" : ""}`}>
              <div>
                <strong>Daily bonus</strong>
                <span>
                  Day {dailyBonus.nextDay}/7 · +{dailyBonus.reward} gems
                  {dailyBonus.claimedToday ? " · claimed" : ""}
                </span>
              </div>
              <button
                type="button"
                className="daily-bonus__cta"
                disabled={!dailyBonus.canClaim}
                onClick={() => {
                  const granted = claimDailyBonus();
                  if (granted > 0) {
                    playSfx("daily");
                    haptic("daily");
                    setWalletTick((t) => t + 1);
                  }
                }}
              >
                {dailyBonus.canClaim ? `Claim +${dailyBonus.reward}` : "Come back tomorrow"}
              </button>
            </div>

            <div className="flex flex-col gap-3" role="group" aria-label="Play modes">
              <GameModeCard
                glow="purple"
                label="Solo"
                title="Enter table"
                subtitle="Campaign levels, stars & energy"
                progress={{
                  label: `${cleared} / ${MAX_LEVEL} cleared`,
                  percent: progressPct,
                }}
                onClick={onPlay}
              />
              <GameModeCard
                glow="blue"
                label="Head to Head"
                title="Find a match"
                subtitle="Quick play or challenge a friend"
                badge={summary.total}
                onClick={() => setPlaySheet("challenge")}
              />
              <GameModeCard
                glow="green"
                label="Tournament"
                title="Enter a cup"
                subtitle="Entry fees, prize pools & top-3 payouts"
                onClick={() => setPlaySheet("tournament")}
              />
            </div>

            <HomeBottomNav active={activeTab} onSelect={openTab} />
          </>
        ) : (
          <WelcomeOnboarding
            onAuthSuccess={() => {
              onGuestAccountPromptSeen?.();
              handleAccountChange();
            }}
            onTryLevel1={onTryLevel1}
            startAtAuth={guestNeedAccount}
          />
        )}
      </div>

      {menu === "leaderboard" && (
        <HomeKitShell
          tone="scores"
          title="Top Scores"
          lead="Stars, Quick Play Rating, friends, and cup winners."
          brandIcon={HOME_ASSETS.nav.scores}
          onClose={closeMenu}
        >
          <Leaderboard />
        </HomeKitShell>
      )}

      {menu === "rules" && (
        <HomeKitShell
          tone="rules"
          title="Rules"
          lead="Swipe five cards. Make poker hands. Beat the goal."
          brandIcon={HOME_ASSETS.nav.rules}
          onClose={closeMenu}
        >
          <ol className="hk-kit__rules">
            {[
              <>
                <strong>Swipe</strong> exactly five adjacent cards.
              </>,
              <>Make poker hands to clear cards and score points.</>,
              <>Reach the point goal before moves run out.</>,
              <>Earn up to 3★ per level for speed and challenges.</>,
              <>Use gems for extra moves; energy refills +1 every 2 hours (max 12).</>,
            ].map((text, i) => (
              <li key={i}>
                <span className="hk-kit__rules-num">{i + 1}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </HomeKitShell>
      )}

      {menu === "account" && (
        <ProfileModal
          username={username}
          onClose={closeMenu}
          onAccountChange={handleAccountChange}
          onSignOut={() => {
            onSignOut();
            closeMenu();
          }}
        />
      )}

      {menu === "shop" && (
        <GemShopModal
          onClose={closeMenu}
          onBalanceChange={() => {
            handleAccountChange();
          }}
        />
      )}

      {playSheet === "challenge" && (
        <MultiplayerModal
          onClose={() => {
            setPlaySheet(null);
            void refreshNotifs();
          }}
          friendRequestCount={summary.friend_requests}
          challengeCount={summary.challenges}
          onNotificationsChange={() => void refreshNotifs()}
          onPlayChallenge={(c) => {
            setPlaySheet(null);
            void refreshNotifs();
            onPlayChallenge(c);
          }}
        />
      )}

      {playSheet === "tournament" && (
        <TournamentModal
          onClose={() => setPlaySheet(null)}
          onBalanceChange={() => setWalletTick((t) => t + 1)}
          onOpenShop={() => {
            setPlaySheet(null);
            setMenu("shop");
          }}
          onPlayTournament={(board) => {
            setPlaySheet(null);
            onPlayTournament(board);
          }}
        />
      )}

      {prizePopup && prizePopup.length > 0 && (
        <TournamentPrizePopup prizes={prizePopup} onDismiss={() => void dismissPrizes()} />
      )}
    </div>
  );
}

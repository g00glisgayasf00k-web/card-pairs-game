import { useState, useEffect, useCallback } from "react";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { LevelSelectScreen } from "./screens/LevelSelectScreen";
import { GameScreen } from "./screens/GameScreen";
import { ResetPasswordScreen } from "./screens/ResetPasswordScreen";
import { clearSession, getUsername, isLoggedIn } from "./lib/session";
import { clearProgress } from "./lib/progress";
import { initProgressSync, pullRemoteProgress, stopProgressSync } from "./lib/progressSync";
import {
  onNotificationOpen,
  stopPushNotifications,
  syncPushTokenAfterLogin,
} from "./lib/nativePush";
import { bindHardwareBackButton } from "./lib/nativeShell";
import { startSessionHeartbeat } from "./lib/sessionHeartbeat";
import type { ChallengeDto } from "./lib/api";
import type { ChallengeMatch } from "./screens/GameScreen";
import type { TournamentBoardPick } from "./lib/tournamentTiers";

type Screen = "onboard" | "levels" | "game";
export type PlayTheme = "solo" | "challenge" | "compete";

function readResetTokenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("reset");
}

function clearResetTokenFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("reset");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("onboard");
  const [playLevel, setPlayLevel] = useState<number | undefined>(undefined);
  const [challengeMatch, setChallengeMatch] = useState<ChallengeMatch | null>(null);
  const [tournamentMatch, setTournamentMatch] = useState<TournamentBoardPick | null>(null);
  const [playTheme, setPlayTheme] = useState<PlayTheme>("solo");
  const [loggedIn, setLoggedIn] = useState(() => isLoggedIn());
  const [username, setUsername] = useState<string | null>(() => getUsername());
  const [resetToken, setResetToken] = useState<string | null>(() => readResetTokenFromUrl());
  const [openChallengeSheet, setOpenChallengeSheet] = useState(false);
  const [guestPlay, setGuestPlay] = useState(false);
  const [guestNeedAccount, setGuestNeedAccount] = useState(false);

  useEffect(() => {
    if (!loggedIn) {
      stopProgressSync();
      void stopPushNotifications();
      return;
    }
    initProgressSync();
    void syncPushTokenAfterLogin();
    const stopHeartbeat = startSessionHeartbeat();
    return () => {
      stopProgressSync();
      stopHeartbeat();
    };
  }, [loggedIn]);

  useEffect(() => {
    onNotificationOpen((data) => {
      const type = data.type ?? "";
      if (
        type === "friend_request" ||
        type === "friend_accepted" ||
        type === "challenge" ||
        type === "challenge_complete"
      ) {
        setScreen("onboard");
        setOpenChallengeSheet(true);
      }
    });
    return () => onNotificationOpen(null);
  }, []);

  useEffect(() => {
    // Don't pull cloud progress when entering a match — a stale classic deck style
    // on the server was snapping the four-colour cosmetic back to 2-colour.
    if (!loggedIn || screen === "onboard" || screen === "game") return;
    void pullRemoteProgress();
  }, [screen, loggedIn]);

  const leaveGameToLobby = useCallback(() => {
    const wasMatch = Boolean(challengeMatch || tournamentMatch);
    setPlayLevel(undefined);
    setChallengeMatch(null);
    setTournamentMatch(null);
    if (guestPlay) {
      setGuestPlay(false);
      setScreen("onboard");
      return;
    }
    setScreen(wasMatch ? "onboard" : "levels");
  }, [challengeMatch, tournamentMatch, guestPlay]);

  useEffect(() => {
    return bindHardwareBackButton(() => {
      if (resetToken) {
        clearResetTokenFromUrl();
        setResetToken(null);
        setScreen("onboard");
        return true;
      }
      if (screen === "game") {
        leaveGameToLobby();
        return true;
      }
      if (screen === "levels") {
        setScreen("onboard");
        return true;
      }
      // Home: stay in app (listeners may have closed a sheet). Don't exit.
      return true;
    });
  }, [screen, resetToken, leaveGameToLobby]);

  const handleSignOut = () => {
    stopProgressSync();
    void stopPushNotifications();
    clearProgress();
    clearSession();
    setUsername(null);
    setLoggedIn(false);
    setScreen("onboard");
    setPlayLevel(undefined);
    setChallengeMatch(null);
    setTournamentMatch(null);
    setPlayTheme("solo");
    setOpenChallengeSheet(false);
    setGuestPlay(false);
    setGuestNeedAccount(false);
  };

  const startGuestLevel1 = () => {
    setGuestPlay(true);
    setGuestNeedAccount(false);
    setChallengeMatch(null);
    setTournamentMatch(null);
    setPlayTheme("solo");
    setPlayLevel(1);
    setScreen("game");
  };

  const startLevel = (globalLevel: number) => {
    if (!isLoggedIn()) {
      setScreen("onboard");
      return;
    }
    setGuestPlay(false);
    setChallengeMatch(null);
    setTournamentMatch(null);
    setPlayTheme("solo");
    setPlayLevel(globalLevel);
    setScreen("game");
  };

  const startChallenge = (challenge: ChallengeDto) => {
    if (!isLoggedIn()) return;
    setPlayTheme(challenge.kind === "quick" ? "compete" : "challenge");
    setPlayLevel(undefined);
    setTournamentMatch(null);
    setChallengeMatch({
      id: challenge.id,
      level: challenge.level,
      boardSeed: challenge.board_seed,
      mission: challenge.mission ?? null,
      kind: challenge.kind,
      wagerGems: challenge.wager_gems,
      youAre: challenge.you_are,
      finishDeadlineAt: challenge.finish_deadline_at ?? null,
    });
    setScreen("game");
  };

  const startTournament = (board: TournamentBoardPick) => {
    if (!isLoggedIn()) return;
    setPlayTheme("compete");
    setPlayLevel(undefined);
    setChallengeMatch(null);
    setTournamentMatch(board);
    setScreen("game");
  };

  const goToLevels = () => {
    if (!isLoggedIn()) return;
    setChallengeMatch(null);
    setTournamentMatch(null);
    setPlayTheme("solo");
    setScreen("levels");
  };

  if (resetToken) {
    return (
      <ResetPasswordScreen
        token={resetToken}
        onDone={() => {
          clearResetTokenFromUrl();
          setResetToken(null);
          setScreen("onboard");
        }}
      />
    );
  }

  if (screen === "game" && (loggedIn || guestPlay)) {
    return (
      <div className={`app app--game app--theme-${playTheme}`} data-play-theme={playTheme}>
        <GameScreen
          username={username}
          startLevel={tournamentMatch?.level ?? challengeMatch?.level ?? playLevel}
          challengeMatch={challengeMatch}
          tournamentMatch={tournamentMatch}
          onMenu={leaveGameToLobby}
          onSignOut={handleSignOut}
          guestMode={guestPlay && !loggedIn}
          onGuestNeedAccount={() => {
            setGuestPlay(false);
            setGuestNeedAccount(true);
            setScreen("onboard");
            setPlayLevel(undefined);
          }}
        />
      </div>
    );
  }

  if (screen === "levels" && loggedIn) {
    return (
      <div className={`app app--levels app--theme-${playTheme}`} data-play-theme={playTheme}>
        <LevelSelectScreen
          onBack={() => setScreen("onboard")}
          onSelectLevel={startLevel}
        />
      </div>
    );
  }

  return (
    <div className="app app--home">
      <OnboardingScreen
        username={username}
        loggedIn={loggedIn}
        onSignOut={handleSignOut}
        onSessionChange={() => {
          setLoggedIn(isLoggedIn());
          setUsername(getUsername());
        }}
        onPlay={goToLevels}
        onPlayChallenge={startChallenge}
        onPlayTournament={startTournament}
        onTryLevel1={startGuestLevel1}
        guestNeedAccount={guestNeedAccount}
        onGuestAccountPromptSeen={() => setGuestNeedAccount(false)}
        openChallengeSheet={openChallengeSheet}
        onChallengeSheetOpened={() => setOpenChallengeSheet(false)}
      />
    </div>
  );
}

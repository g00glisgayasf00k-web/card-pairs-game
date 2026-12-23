import type { Card, SpecialType, Suit } from "../lib/pokerHands";
import { isBlocked, type Blocker } from "../lib/blockers";
import { SpecialArt } from "./SpecialArt";

const SUIT_SYMBOL: Record<Suit, string> = {
  hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠",
};

const SPECIAL_CLASS: Record<SpecialType, string> = {
  arrow_h: "special-arrow-h",
  arrow_v: "special-arrow-v",
  bomb: "special-bomb",
  joker: "special-joker",
  rainbow: "special-rainbow",
};

interface Props {
  card: Card;
  blocker?: Blocker | null;
  selected?: boolean;
  guided?: boolean;
  hinted?: boolean;
  popping?: boolean;
}

export function PlayingCard({ card, blocker, selected, guided, hinted, popping }: Props) {
  const suit = SUIT_SYMBOL[card.suit];
  const sp   = card.special;

  if (sp) {
    const powerLabel: Record<SpecialType, string> = {
      arrow_h: "Row arrow — tap to clear row",
      arrow_v: "Column arrow — tap to clear column",
      bomb: "Bomb — tap to clear surrounding cards",
      joker: "Joker — swipe as a wild card",
      rainbow: "Rainbow — drag onto a suit to clear it",
    };
    return (
      <div
        className={[
          "playing-card",
          "power-card",
          SPECIAL_CLASS[sp],
          selected && !popping ? "selected" : "",
          guided && !popping && !hinted ? "guided" : "",
          hinted && !popping ? "hinted" : "",
          popping ? "pop" : "",
        ].filter(Boolean).join(" ")}
        aria-label={powerLabel[sp]}
      >
        <span className="power-card__shadow" aria-hidden />
        <SpecialArt type={sp} className="special-art--power-card" />

        {blocker && isBlocked(blocker) && (
          <div
            className={[
              "blocker-overlay",
              `blocker-overlay--${blocker.kind}`,
              blocker.kind === "vault" && blocker.hp >= 4 ? "blocker-overlay--iron" : "",
              blockerDamagedClass(blocker),
            ]
              .filter(Boolean)
              .join(" ")}
            aria-hidden
          >
            <span className="blocker-overlay__icon">{blockerIcon(blocker)}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={[
        "playing-card",
        `suit-${card.suit}`,
        sp ? SPECIAL_CLASS[sp] : "",
        selected && !popping ? "selected" : "",
        guided && !popping && !hinted ? "guided" : "",
        hinted && !popping ? "hinted" : "",
        popping ? "pop" : "",
      ].filter(Boolean).join(" ")}
      aria-label={`${card.rank} of ${card.suit}${sp ? ` (${sp})` : ""}`}
    >
      <div className="card-face">
        <div className="corner corner-tl">
          {sp !== "rainbow" && <span className="c-rank">{card.rank}</span>}
        </div>

        {!sp && (
          <div className="center-pip" aria-hidden>{suit}</div>
        )}

        {/* Special card — big centred icon */}
        {sp && (
          <div className="special-center" aria-hidden>
            <SpecialArt type={sp} className="special-art--card" />
          </div>
        )}
      </div>

      {blocker && isBlocked(blocker) && (
        <div
          className={[
            "blocker-overlay",
            `blocker-overlay--${blocker.kind}`,
            blocker.kind === "vault" && blocker.hp >= 4 ? "blocker-overlay--iron" : "",
            blockerDamagedClass(blocker),
          ]
            .filter(Boolean)
            .join(" ")}
          aria-hidden
        >
          <span className="blocker-overlay__icon">{blockerIcon(blocker)}</span>
        </div>
      )}
    </div>
  );
}

function blockerIcon(blocker: Blocker): string {
  if (blocker.kind === "glass") return "🧊";
  if (blocker.kind === "crate") return "📦";
  if (blocker.kind === "vault") return blocker.hp >= 4 ? "🛡️" : "🔐";
  return "🪨";
}

function blockerDamagedClass(blocker: Blocker): string {
  if (blocker.kind === "crate" && blocker.hp === 1) return "blocker-overlay--damaged";
  if (blocker.kind === "vault" && blocker.hp === 1) return "blocker-overlay--damaged";
  if (blocker.kind === "vault" && blocker.hp === 2) return "blocker-overlay--cracked";
  return "";
}

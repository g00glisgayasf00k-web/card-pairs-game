import { useId } from "react";
import type { SpecialType } from "../lib/pokerHands";

interface Props {
  type: SpecialType;
  className?: string;
}

function CardShell({
  uid,
  faceTop = "#fffdf8",
  faceMid = "#f7f1e4",
  faceBot = "#e4d8c0",
  rim = "#d4af37",
}: {
  uid: string;
  faceTop?: string;
  faceMid?: string;
  faceBot?: string;
  rim?: string;
}) {
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-face`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={faceTop} />
          <stop offset="0.48" stopColor={faceMid} />
          <stop offset="1" stopColor={faceBot} />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset="0.42" stopColor={rim} />
          <stop offset="1" stopColor="#7a5a10" />
        </linearGradient>
        <linearGradient id={`${uid}-foil`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff4b0" />
          <stop offset="0.5" stopColor="#e0b423" />
          <stop offset="1" stopColor="#9a7010" />
        </linearGradient>
      </defs>
      <rect x="4.2" y="1.8" width="41.6" height="66.4" rx="5.2" fill={`url(#${uid}-rim)`} />
      <rect x="6.6" y="4.1" width="36.8" height="61.8" rx="3.8" fill={`url(#${uid}-face)`} />
      <rect
        x="8.4"
        y="5.9"
        width="33.2"
        height="58.2"
        rx="2.8"
        fill="none"
        stroke="rgba(255,255,255,0.62)"
        strokeWidth="0.7"
      />
      <ellipse cx="17.5" cy="11.2" rx="8.4" ry="3.1" fill="rgba(255,255,255,0.42)" />
    </>
  );
}

function CornerIndex({
  rank,
  suit,
  color,
  flip = false,
}: {
  rank: string;
  suit: string;
  color: string;
  flip?: boolean;
}) {
  return (
    <g transform={flip ? "rotate(180 25 35)" : undefined}>
      <text
        x="11.2"
        y="14.4"
        fontSize="7.2"
        fontWeight="800"
        fill={color}
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        {rank}
      </text>
      <text
        x="11.4"
        y="21.2"
        fontSize="6.4"
        fill={color}
        fontFamily="Georgia, 'Times New Roman', serif"
      >
        {suit}
      </text>
    </g>
  );
}

function Spade({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0-6.2c2.5 2.7 5.6 4.4 5.6 7.4A5.6 5.6 0 0 1 0 6.7a5.6 5.6 0 0 1-5.6-5.5c0-3 3.1-4.7 5.6-7.4z" fill={fill} />
      <path d="M0 6.2v3.4M-2.5 9.6h5" stroke={fill} strokeWidth="1.35" strokeLinecap="round" />
    </g>
  );
}

function Heart({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 6.4C-6.8 1.6-7.4-3.4-4.2-5.6-2.2-7 0-5.4 0-3.6 0-5.4 2.2-7 4.2-5.6 7.4-3.4 6.8 1.6 0 6.4z"
      fill={fill}
    />
  );
}

function Diamond({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0-7.2 5.4 0 0 7.2-5.4 0z"
      fill={fill}
    />
  );
}

function Club({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx="0" cy="-3.1" r="3.15" fill={fill} />
      <circle cx="-3.3" cy="1.5" r="3.15" fill={fill} />
      <circle cx="3.3" cy="1.5" r="3.15" fill={fill} />
      <path d="M0 2.4v4.2M-2.4 6.6h4.8" stroke={fill} strokeWidth="1.3" strokeLinecap="round" />
    </g>
  );
}

function ArrowArt({ vertical, uid }: { vertical: boolean; uid: string }) {
  const ink = vertical ? "#0f766e" : "#1d4ed8";
  const suit = vertical ? "♦" : "♠";
  return (
    <svg viewBox="0 0 50 70" className="power-piece__svg" aria-hidden>
      <CardShell
        uid={uid}
        faceTop="#fffefb"
        faceMid={vertical ? "#eefaf7" : "#eef4ff"}
        faceBot={vertical ? "#d5ebe4" : "#d7e3f6"}
        rim={vertical ? "#14b8a6" : "#3b82f6"}
      />
      <CornerIndex rank={vertical ? "↕" : "↔"} suit={suit} color={ink} />
      <CornerIndex rank={vertical ? "↕" : "↔"} suit={suit} color={ink} flip />
      <g transform={vertical ? "rotate(90 25 36)" : undefined}>
        {vertical ? (
          <>
            <Diamond x={12.5} y={36} s={0.72} fill="#0f766e" />
            <Diamond x={37.5} y={36} s={0.72} fill="#0f766e" />
          </>
        ) : (
          <>
            <Spade x={12.2} y={35.4} s={0.62} fill="#1e3a8a" />
            <Spade x={37.8} y={35.4} s={0.62} fill="#1e3a8a" />
          </>
        )}
        <path
          d="M16.5 36h17M16.5 36l5.2-5.2M16.5 36l5.2 5.2M33.5 36l-5.2-5.2M33.5 36l-5.2 5.2"
          fill="none"
          stroke={`url(#${uid}-foil)`}
          strokeWidth="3.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18.2 34.6h13.6"
          fill="none"
          stroke="rgba(255,255,255,0.7)"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function BombArt({ uid }: { uid: string }) {
  const spots = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg viewBox="0 0 50 70" className="power-piece__svg" aria-hidden>
      <defs>
        <radialGradient id={`${uid}-chip`} cx="34%" cy="28%" r="72%">
          <stop offset="0" stopColor="#4b5563" />
          <stop offset="0.42" stopColor="#111827" />
          <stop offset="1" stopColor="#020617" />
        </radialGradient>
        <linearGradient id={`${uid}-chip-rim`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3b0" />
          <stop offset="1" stopColor="#c9a227" />
        </linearGradient>
      </defs>
      <CardShell uid={uid} faceTop="#2a3344" faceMid="#151b27" faceBot="#0b1018" rim="#d4af37" />
      <CornerIndex rank="A" suit="♠" color="#f5d76e" />
      <CornerIndex rank="A" suit="♠" color="#f5d76e" flip />
      <circle cx="25" cy="37.5" r="15.2" fill={`url(#${uid}-chip-rim)`} />
      <circle cx="25" cy="37.5" r="13.1" fill={`url(#${uid}-chip)`} />
      {spots.map((deg) => (
        <rect
          key={deg}
          x="23.7"
          y="23.1"
          width="2.6"
          height="4.1"
          rx="0.7"
          fill="#f5d76e"
          transform={`rotate(${deg} 25 37.5)`}
        />
      ))}
      <circle cx="25" cy="37.5" r="8.4" fill="none" stroke="#f5d76e" strokeWidth="1.05" />
      <Spade x={25} y={37.2} s={0.78} fill="#f8fafc" />
      <ellipse cx="19.4" cy="31.2" rx="4.6" ry="2.3" fill="rgba(255,255,255,0.22)" />
      <circle className="power-piece__fuse" cx="36.8" cy="24.6" r="2.35" fill="#fde68a" />
      <circle className="power-piece__fuse" cx="36.8" cy="24.6" r="1.05" fill="#fff7ed" />
    </svg>
  );
}

function JokerArt({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 50 70" className="power-piece__svg" aria-hidden>
      <CardShell uid={uid} faceTop="#fffaff" faceMid="#f6edff" faceBot="#e4d4f5" rim="#a855f7" />
      <text
        x="11.4"
        y="38"
        fontSize="5.4"
        fontWeight="800"
        fill="#7c3aed"
        fontFamily="Georgia, 'Times New Roman', serif"
        transform="rotate(-90 11.4 38)"
        letterSpacing="1.1"
      >
        JOKER
      </text>
      <text
        x="38.6"
        y="32"
        fontSize="5.4"
        fontWeight="800"
        fill="#7c3aed"
        fontFamily="Georgia, 'Times New Roman', serif"
        transform="rotate(90 38.6 32)"
        letterSpacing="1.1"
      >
        JOKER
      </text>
      <path d="M15.2 29.4c1.1-8.4 5.2-14.6 9.8-15.6 4.6 1 8.7 7.2 9.8 15.6z" fill="#7c3aed" />
      <path d="M16.2 23.6c-5.2-1.2-7.4 2.6-6.2 5.1 3.8-1.2 6.1-1.1 8.2.2z" fill="#6d28d9" />
      <path d="M33.8 23.6c5.2-1.2 7.4 2.6 6.2 5.1-3.8-1.2-6.1-1.1-8.2.2z" fill="#6d28d9" />
      <circle cx="10.4" cy="28.8" r="2.15" fill="#facc15" />
      <circle cx="39.6" cy="28.8" r="2.15" fill="#facc15" />
      <circle cx="25" cy="14.2" r="2.35" fill="#facc15" />
      <ellipse cx="25" cy="30.8" rx="10.6" ry="3" fill="#f5c542" />
      <circle cx="25" cy="40.2" r="8.4" fill="#fde68a" />
      <circle cx="22.1" cy="38.7" r="1.15" fill="#1f2937" />
      <circle cx="27.9" cy="38.7" r="1.15" fill="#1f2937" />
      <path
        d="M21.4 43.4c1.5 1.9 5.7 1.9 7.2 0"
        fill="none"
        stroke="#b45309"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="20.5" cy="41.6" r="1.25" fill="#fb7185" />
      <circle cx="29.5" cy="41.6" r="1.25" fill="#fb7185" />
      <path d="M18.8 48.6c2.2 2.4 10.2 2.4 12.4 0" fill="none" stroke="#7c3aed" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function RainbowArt({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 50 70" className="power-piece__svg" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-rainbow`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb7185" />
          <stop offset="0.25" stopColor="#fbbf24" />
          <stop offset="0.5" stopColor="#4ade80" />
          <stop offset="0.75" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <CardShell uid={uid} faceTop="#fffefb" faceMid="#fff8ee" faceBot="#efe4d0" rim="#c084fc" />
      <rect
        x="8.1"
        y="5.6"
        width="33.8"
        height="58.8"
        rx="3.2"
        fill="none"
        stroke={`url(#${uid}-rainbow)`}
        strokeWidth="1.7"
      />
      <Heart x={17.6} y={24.5} s={0.92} fill="#e11d48" />
      <Diamond x={32.4} y={24.2} s={0.88} fill="#ea580c" />
      <Club x={17.6} y={46.8} s={0.9} fill="#111827" />
      <Spade x={32.4} y={46.4} s={0.9} fill="#1e3a8a" />
      <circle cx="25" cy="35.4" r="4.1" fill="#fff7d6" stroke="#d4af37" strokeWidth="1.1" />
      <path
        d="M25 32.4 26.1 34.7l2.5.3-1.9 1.7.5 2.5L25 38.1l-2.2 1.1.5-2.5-1.9-1.7 2.5-.3z"
        fill="#d4af37"
      />
    </svg>
  );
}

/** Glossy poker special cards used on the board, shop, and guide. */
export function SpecialArt({ type, className }: Props) {
  const uid = useId().replace(/:/g, "");
  return (
    <span
      className={["special-token", "power-piece", `special-token--${type}`, `power-piece--${type}`, className]
        .filter(Boolean)
        .join(" ")}
      aria-hidden
    >
      {type === "arrow_h" && <ArrowArt vertical={false} uid={uid} />}
      {type === "arrow_v" && <ArrowArt vertical uid={uid} />}
      {type === "bomb" && <BombArt uid={uid} />}
      {type === "joker" && <JokerArt uid={uid} />}
      {type === "rainbow" && <RainbowArt uid={uid} />}
    </span>
  );
}

import { useId } from "react";
import type { SpecialType } from "../lib/pokerHands";

interface Props {
  type: SpecialType;
  className?: string;
}

function RocketArt({ vertical, uid }: { vertical: boolean; uid: string }) {
  return (
    <svg viewBox="0 0 72 72" className="power-piece__svg" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff7c2" />
          <stop offset="0.38" stopColor="#f5c542" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id={`${uid}-nose`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fecaca" />
          <stop offset="0.45" stopColor="#ef4444" />
          <stop offset="1" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={`${uid}-fin`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#93c5fd" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
        <radialGradient id={`${uid}-shine`} cx="35%" cy="30%" r="55%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={vertical ? "rotate(-90 36 36)" : undefined}>
        <ellipse cx="36" cy="58" rx="18" ry="4.2" fill="rgba(0,0,0,0.22)" />
        <path d="M8 36c2-3 5-4 8-3l4-9 8 6h16c6 0 12 3 16 6-4 3-10 6-16 6H28l-8 6-4-9c-3 1-6 0-8-3z" fill={`url(#${uid}-body)`} />
        <path d="M44 30c7 1.4 12 3.6 16 6-4 2.4-9 4.6-16 6 1.6-2 2.4-4 2.4-6s-.8-4-2.4-6z" fill={`url(#${uid}-nose)`} />
        <path d="M22 27l-7-10 13 6z" fill={`url(#${uid}-fin)`} />
        <path d="M22 45l-7 10 13-6z" fill={`url(#${uid}-fin)`} />
        <path d="M16 36c-6-1-10 1-12 0 2-1 6 1 12 0z" fill="#fb923c" />
        <path d="M14 36c-5 2-8 0-10 0 2 0 5-2 10 0z" fill="#fde68a" />
        <circle cx="36" cy="36" r="5" fill="#1e3a8a" />
        <circle cx="36" cy="36" r="2.8" fill="#7dd3fc" />
        <ellipse cx="32" cy="31" rx="9" ry="4" fill={`url(#${uid}-shine)`} />
      </g>
    </svg>
  );
}

function BombArt({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 72 72" className="power-piece__svg" aria-hidden>
      <defs>
        <radialGradient id={`${uid}-bomb`} cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#fda4af" />
          <stop offset="0.4" stopColor="#ef4444" />
          <stop offset="1" stopColor="#7f1d1d" />
        </radialGradient>
        <linearGradient id={`${uid}-band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <ellipse cx="36" cy="60" rx="16" ry="4" fill="rgba(0,0,0,0.24)" />
      <circle cx="36" cy="40" r="20" fill={`url(#${uid}-bomb)`} />
      <rect x="22" y="36" width="28" height="8" rx="3" fill={`url(#${uid}-band)`} />
      <path d="M42 22c4-6 10-8 14-6" fill="none" stroke="#78350f" strokeWidth="2.4" strokeLinecap="round" />
      <circle className="power-piece__fuse" cx="57" cy="15" r="3.4" fill="#fde68a" />
      <circle className="power-piece__fuse" cx="57" cy="15" r="1.6" fill="#fff7ed" />
      <ellipse cx="28" cy="32" rx="7" ry="4.5" fill="rgba(255,255,255,0.55)" />
    </svg>
  );
}

function JokerArt({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 72 72" className="power-piece__svg" aria-hidden>
      <defs>
        <linearGradient id={`${uid}-hat`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9d5ff" />
          <stop offset="0.4" stopColor="#a855f7" />
          <stop offset="1" stopColor="#6b21a8" />
        </linearGradient>
        <linearGradient id={`${uid}-brim`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <ellipse cx="36" cy="60" rx="18" ry="4" fill="rgba(0,0,0,0.22)" />
      <path d="M18 46c2-16 8-28 18-30 10 2 16 14 18 30z" fill={`url(#${uid}-hat)`} />
      <path d="M20 28c-8-2-12 4-10 8 6-2 10-2 14 0z" fill="#7c3aed" />
      <path d="M52 28c8-2 12 4 10 8-6-2-10-2-14 0z" fill="#7c3aed" />
      <circle cx="12" cy="36" r="4.2" fill="#facc15" />
      <circle cx="60" cy="36" r="4.2" fill="#facc15" />
      <circle cx="36" cy="16" r="4.6" fill="#facc15" />
      <ellipse cx="36" cy="48" rx="20" ry="6" fill={`url(#${uid}-brim)`} />
      <ellipse cx="30" cy="30" rx="7" ry="4" fill="rgba(255,255,255,0.45)" />
    </svg>
  );
}

function LightBallArt({ uid }: { uid: string }) {
  return (
    <svg viewBox="0 0 72 72" className="power-piece__svg power-piece__svg--ball" aria-hidden>
      <defs>
        <radialGradient id={`${uid}-ball`} cx="34%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.28" stopColor="#fde68a" />
          <stop offset="0.55" stopColor="#fb7185" />
          <stop offset="0.78" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#7c3aed" />
        </radialGradient>
      </defs>
      <ellipse cx="36" cy="60" rx="15" ry="3.8" fill="rgba(0,0,0,0.22)" />
      <circle cx="36" cy="36" r="20" fill={`url(#${uid}-ball)`} />
      <path d="M18 36h36" stroke="rgba(255,255,255,0.35)" strokeWidth="1.4" />
      <path d="M36 16v40" stroke="rgba(255,255,255,0.28)" strokeWidth="1.4" />
      <ellipse cx="28" cy="28" rx="7" ry="4.5" fill="rgba(255,255,255,0.7)" />
    </svg>
  );
}

/** Glossy board piece inspired by casual match-3 power-ups. */
export function SpecialArt({ type, className }: Props) {
  const uid = useId().replace(/:/g, "");
  return (
    <span
      className={["special-token", "power-piece", `special-token--${type}`, `power-piece--${type}`, className]
        .filter(Boolean)
        .join(" ")}
      aria-hidden
    >
      {type === "arrow_h" && <RocketArt vertical={false} uid={uid} />}
      {type === "arrow_v" && <RocketArt vertical uid={uid} />}
      {type === "bomb" && <BombArt uid={uid} />}
      {type === "joker" && <JokerArt uid={uid} />}
      {type === "rainbow" && <LightBallArt uid={uid} />}
    </span>
  );
}

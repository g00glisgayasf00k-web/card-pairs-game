import { HOME_ASSETS } from "../components/home/homeAssets";
import { GAME_PATH, PLAY_STORE_URL, PRIVACY_URL } from "../lib/siteLinks";
import { goToGame } from "../lib/routes";

const FEATURES = [
  {
    title: "1000 Solo levels",
    body: "Clear worlds, earn stars, and open milestone chests across a huge campaign.",
    icon: HOME_ASSETS.cards.purple.icon,
    glow: "landing-feature--purple",
  },
  {
    title: "Head to Head",
    body: "Quick Play matchmaking or challenge a friend — same poker board, highest score wins.",
    icon: HOME_ASSETS.cards.blue.icon,
    glow: "landing-feature--blue",
  },
  {
    title: "Tournament cups",
    body: "Daily, Weekly, and Monthly stakes with gem prize pools for top finishers.",
    icon: HOME_ASSETS.cards.green.icon,
    glow: "landing-feature--green",
  },
] as const;

const STEPS = [
  "Swipe five adjacent cards on the board.",
  "Form real poker hands — pair through royal flush.",
  "Hit point targets and milestone goals to clear each level.",
] as const;

export function LandingPage() {
  return (
    <div className="landing">
      <header className="landing-header">
        <a href="/" className="landing-brand" aria-label="Royal Poker Match home">
          <img src={HOME_ASSETS.header.logo} alt="Royal Poker Match" className="landing-brand__logo" />
        </a>
        <nav className="landing-nav" aria-label="Site">
          <a href="#features">Features</a>
          <a href="#how">How to play</a>
          <a href={PRIVACY_URL}>Privacy</a>
        </nav>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero__copy">
            <p className="landing-eyebrow">Casual card puzzle · Not gambling</p>
            <h1>Swipe real poker hands. Clear the board. Climb the campaign.</h1>
            <p className="landing-lead">
              Royal Poker Match blends match-game swipes with real poker scoring — Solo levels,
              online races, and tournament cups. Free to play in your browser or on Android.
            </p>
            <div className="landing-cta-row">
              <a href={GAME_PATH} className="landing-btn landing-btn--primary" onClick={(e) => {
                e.preventDefault();
                goToGame();
              }}>
                Play free online
              </a>
              <a
                href={PLAY_STORE_URL}
                className="landing-btn landing-btn--secondary"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get it on Google Play
              </a>
            </div>
          </div>
          <div className="landing-hero__art" aria-hidden>
            <img
              src={HOME_ASSETS.hero.cardsHand}
              alt=""
              className="landing-hero__cards"
            />
            <img
              src={HOME_ASSETS.hero.chipsStack}
              alt=""
              className="landing-hero__chips"
            />
          </div>
        </section>

        <section id="features" className="landing-section">
          <h2>Three ways to play</h2>
          <div className="landing-features">
            {FEATURES.map((f) => (
              <article key={f.title} className={`landing-feature ${f.glow}`}>
                <img src={f.icon} alt="" className="landing-feature__icon" />
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="landing-section landing-section--split">
          <div>
            <h2>How it works</h2>
            <ol className="landing-steps">
              {STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="landing-note">
              Powers like arrows, bombs, and jokers help you break glass, crates, and vaults on
              later worlds. Strategy puzzle — no real-money betting.
            </p>
          </div>
          <figure className="landing-shot">
            <img
              src={HOME_ASSETS.hero.onboardingLandscape}
              alt="Royal Poker Match gameplay on a phone"
            />
          </figure>
        </section>

        <section className="landing-section landing-cta-band">
          <h2>Ready for your next hand?</h2>
          <p>Progress syncs with a free account. Play in the browser or install the Android app.</p>
          <div className="landing-cta-row landing-cta-row--center">
            <a href={GAME_PATH} className="landing-btn landing-btn--primary" onClick={(e) => {
              e.preventDefault();
              goToGame();
            }}>
              Play now
            </a>
            <a
              href={PLAY_STORE_URL}
              className="landing-btn landing-btn--ghost"
              target="_blank"
              rel="noopener noreferrer"
            >
              Download on Google Play
            </a>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <img src={HOME_ASSETS.header.logoStacked} alt="" aria-hidden />
        <p>© {new Date().getFullYear()} Royal Poker Match</p>
        <p className="landing-footer__links">
          <a href={PRIVACY_URL}>Privacy policy</a>
          <span aria-hidden>·</span>
          <a href={GAME_PATH} onClick={(e) => { e.preventDefault(); goToGame(); }}>Play online</a>
          <span aria-hidden>·</span>
          <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">Google Play</a>
        </p>
      </footer>
    </div>
  );
}

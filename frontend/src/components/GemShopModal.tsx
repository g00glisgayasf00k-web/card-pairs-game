import { useCallback, useEffect, useRef, useState } from "react";
import {
  ENERGY_BUY_TEN_COST,
  MAX_ENERGY,
  buyTenEnergy,
  grantEnergyFromVideo,
  syncEnergyState,
} from "../lib/energy";
import { clearGemRewardAd, mountGemRewardAd } from "../lib/adsense";
import { nativeAdsAvailable, showRewardedEnergyAd, showRewardedGemAd } from "../lib/nativeAds";
import { GEM_SHOP_PACKS } from "../lib/credits";
import {
  FOUR_COLOR_DECK_COST,
  buyFourColorDeck,
  getCardSuitStyle,
  setCardSuitStyle,
} from "../lib/cardStyle";
import { fetchPaymentConfig, type PaymentConfig, type PaymentPack } from "../lib/payments";
import {
  googlePlayBillingAvailable,
  loadGooglePlayPrices,
  purchaseGemPackOnGooglePlay,
  recoverPendingGooglePurchases,
} from "../lib/googlePlayBilling";
import { applyServerCredits, loadProgress, saveProgress } from "../lib/progress";
import {
  ENERGY_VIDEO_REWARD,
  GEM_VIDEO_REWARD,
  MAX_ENERGY_VIDEO_ADS_PER_DAY,
  MAX_GEM_VIDEO_ADS_PER_DAY,
  VIDEO_AD_DURATION_MS,
  energyVideoAdsRemaining,
  gemVideoAdsRemaining,
  recordEnergyVideoAd,
  recordGemVideoAd,
} from "../lib/treasuryAds";
import { trackAdWatch } from "../lib/reportAdWatch";
import { ResourceBar } from "./ResourceBar";
import { SquareCheckoutModal } from "./SquareCheckoutModal";
import { HOME_ASSETS, HomeKitShell } from "./home";

interface Props {
  onClose: () => void;
  onBalanceChange: () => void;
  emphasizeEnergy?: boolean;
}

type AdKind = "gems" | "energy";

const FEATURED_PACK_ID = "treasure";

const FALLBACK_PACKS: PaymentPack[] = GEM_SHOP_PACKS.map((p) => ({
  id: p.id,
  gems: p.gems,
  label: p.label,
  price_cents: 0,
  currency: "USD",
  price_label: p.priceLabel,
}));

function VideoAdOverlay({
  kind,
  progress,
  onCancel,
}: {
  kind: AdKind;
  progress: number;
  onCancel: () => void;
}) {
  const adHostRef = useRef<HTMLDivElement>(null);
  const isGemAd = kind === "gems";
  const rewardLabel =
    kind === "gems" ? `+${GEM_VIDEO_REWARD} gems` : `+${ENERGY_VIDEO_REWARD} energy`;

  useEffect(() => {
    if (!isGemAd) return;
    const host = adHostRef.current;
    if (!host) return;
    void mountGemRewardAd(host);
    return () => clearGemRewardAd(host);
  }, [isGemAd]);

  return (
    <div className="royal-shop-ad" role="status" aria-live="polite">
      <div className="royal-shop-ad__panel">
        <span className="royal-shop-ad__badge">Sponsored</span>
        <div className="royal-shop-ad__screen">
          {isGemAd ? (
            <div
              ref={adHostRef}
              className="royal-shop-ad__slot"
              aria-label="Advertisement — watch to earn free gems"
            />
          ) : (
            <>
              <span className="royal-shop-ad__play" aria-hidden>
                ▶
              </span>
              <p className="royal-shop-ad__title">Royal Poker Match</p>
              <p className="royal-shop-ad__tagline">Play your hand — match pairs, beat the table.</p>
            </>
          )}
        </div>
        <div className="royal-shop-ad__progress" aria-hidden>
          <span className="royal-shop-ad__progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="royal-shop-ad__hint">
          {progress >= 1 ? `Reward unlocked: ${rewardLabel}` : "Watching… reward in a moment"}
        </p>
        {progress < 0.35 && (
          <button type="button" className="royal-shop-ad__skip" onClick={onCancel}>
            Skip
          </button>
        )}
      </div>
    </div>
  );
}

export function GemShopModal({ onClose, onBalanceChange, emphasizeEnergy = false }: Props) {
  const [balanceTick, setBalanceTick] = useState(0);
  const [adKind, setAdKind] = useState<AdKind | null>(null);
  const [adProgress, setAdProgress] = useState(0);
  const [gemAdBusy, setGemAdBusy] = useState(false);
  const [energyAdBusy, setEnergyAdBusy] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [checkoutPack, setCheckoutPack] = useState<PaymentPack | null>(null);
  const [googlePrices, setGooglePrices] = useState<Record<string, string>>({});
  const [googlePurchaseBusy, setGooglePurchaseBusy] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseNote, setPurchaseNote] = useState<string | null>(null);

  const loggedIn = typeof localStorage !== "undefined" && !!localStorage.getItem("token");
  const useGooglePlay = googlePlayBillingAvailable();
  const squareEnabled = Boolean(paymentConfig?.square?.enabled && loggedIn && !useGooglePlay);
  const googleEnabled = Boolean(paymentConfig?.google_play?.enabled && loggedIn && useGooglePlay);
  const purchasesEnabled = squareEnabled || googleEnabled;
  const basePacks = useGooglePlay
    ? paymentConfig?.google_play?.packs
    : paymentConfig?.square?.packs;
  const shopPacks = basePacks?.length ? basePacks : FALLBACK_PACKS;

  const saved = loadProgress();
  const { energy } = syncEnergyState();
  const gems = saved?.credits ?? 0;
  const energyFull = energy >= MAX_ENERGY;
  const canBuyEnergy = !energyFull && gems >= ENERGY_BUY_TEN_COST;
  const gemAdsLeft = gemVideoAdsRemaining();
  const energyAdsLeft = energyVideoAdsRemaining();
  const canWatchGemAd = gemAdsLeft > 0 && !adKind && !gemAdBusy;
  const canWatchEnergyAd = energyAdsLeft > 0 && energy < MAX_ENERGY && !adKind && !energyAdBusy;

  const refresh = useCallback(() => {
    setBalanceTick((t) => t + 1);
    onBalanceChange();
  }, [onBalanceChange]);

  // Re-read balances when refresh runs.
  void balanceTick;

  const finishAd = useCallback(
    (kind: AdKind) => {
      const progress = loadProgress();
      if (!progress) return;

      if (kind === "gems") {
        if (!recordGemVideoAd()) return;
        saveProgress({ ...progress, credits: progress.credits + GEM_VIDEO_REWARD });
        trackAdWatch("gem");
      } else {
        if (!recordEnergyVideoAd()) return;
        grantEnergyFromVideo(ENERGY_VIDEO_REWARD);
        trackAdWatch("energy");
      }
      refresh();
    },
    [refresh]
  );

  useEffect(() => {
    void fetchPaymentConfig()
      .then(setPaymentConfig)
      .catch(() => setPaymentConfig(null));
  }, []);

  useEffect(() => {
    if (!googleEnabled || !paymentConfig?.google_play?.packs?.length) return;
    void loadGooglePlayPrices(paymentConfig.google_play.packs)
      .then(setGooglePrices)
      .catch(() => setGooglePrices({}));
  }, [googleEnabled, paymentConfig]);

  useEffect(() => {
    if (!googleEnabled) return;
    void recoverPendingGooglePurchases()
      .then((result) => {
        if (!result || result.recovered < 1) return;
        applyServerCredits(result.credits);
        setPurchaseNote(
          result.recovered === 1
            ? "Recovered a pending Google Play purchase."
            : `Recovered ${result.recovered} pending Google Play purchases.`
        );
        refresh();
      })
      .catch(() => {
        /* shop can still sell; restore button remains */
      });
  }, [googleEnabled, refresh]);

  useEffect(() => {
    if (!adKind) return;

    const start = Date.now();
    const timer = window.setInterval(() => {
      const progress = Math.min(1, (Date.now() - start) / VIDEO_AD_DURATION_MS);
      setAdProgress(progress);
      if (progress >= 1) {
        window.clearInterval(timer);
        finishAd(adKind);
        setAdKind(null);
        setAdProgress(0);
      }
    }, 40);

    return () => window.clearInterval(timer);
  }, [adKind, finishAd]);

  const handlePurchaseSuccess = (credits: number) => {
    applyServerCredits(credits);
    setCheckoutPack(null);
    setPurchaseError(null);
    setPurchaseNote("Gems added to your wallet.");
    refresh();
  };

  const handleRestorePurchases = async () => {
    if (!googleEnabled || restoreBusy) return;
    setRestoreBusy(true);
    setPurchaseError(null);
    setPurchaseNote(null);
    try {
      const result = await recoverPendingGooglePurchases();
      if (result && result.recovered > 0) {
        applyServerCredits(result.credits);
        setPurchaseNote(
          result.recovered === 1
            ? "Recovered a pending Google Play purchase."
            : `Recovered ${result.recovered} pending Google Play purchases.`
        );
        refresh();
      } else {
        setPurchaseNote("No pending Google Play purchases to restore.");
      }
    } catch (err) {
      setPurchaseError(err instanceof Error ? err.message : "Could not restore purchases");
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleGooglePurchase = async (pack: PaymentPack) => {
    if (!googleEnabled || googlePurchaseBusy) return;
    setPurchaseError(null);
    setGooglePurchaseBusy(pack.id);
    try {
      const { credits } = await purchaseGemPackOnGooglePlay(pack);
      handlePurchaseSuccess(credits);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Purchase failed";
      if (!/cancel/i.test(msg)) {
        setPurchaseError(msg);
      }
    } finally {
      setGooglePurchaseBusy(null);
    }
  };

  const handleBuyEnergy = () => {
    if (buyTenEnergy()) refresh();
  };

  const fourColorOwned = Boolean(saved?.fourColorDeckOwned);
  const fourColorEquipped = getCardSuitStyle() === "four_color";
  const canBuyFourColor = Boolean(saved && !fourColorOwned && gems >= FOUR_COLOR_DECK_COST);

  const handleFourColorDeck = () => {
    if (fourColorOwned) {
      setCardSuitStyle(fourColorEquipped ? "classic" : "four_color");
      refresh();
      return;
    }
    if (!buyFourColorDeck()) return;
    refresh();
  };

  const startAd = (kind: AdKind) => {
    if (kind === "gems" && !canWatchGemAd) return;
    if (kind === "energy" && !canWatchEnergyAd) return;
    setAdProgress(0);
    setAdKind(kind);
  };

  // Free gems: real AdMob rewarded video on the native app, web fallback otherwise.
  const handleGemAd = async () => {
    if (!canWatchGemAd || gemAdBusy) return;
    if (nativeAdsAvailable()) {
      setGemAdBusy(true);
      try {
        const rewarded = await showRewardedGemAd();
        if (rewarded && recordGemVideoAd()) {
          const progress = loadProgress();
          if (progress) {
            saveProgress({ ...progress, credits: progress.credits + GEM_VIDEO_REWARD });
          }
          trackAdWatch("gem");
          refresh();
        }
      } finally {
        setGemAdBusy(false);
      }
      return;
    }
    startAd("gems");
  };

  // Energy boost: real AdMob rewarded video on the native app, web fallback otherwise.
  const handleEnergyAd = async () => {
    if (!canWatchEnergyAd || energyAdBusy) return;
    if (nativeAdsAvailable()) {
      setEnergyAdBusy(true);
      try {
        const rewarded = await showRewardedEnergyAd();
        if (rewarded && recordEnergyVideoAd()) {
          grantEnergyFromVideo(ENERGY_VIDEO_REWARD);
          trackAdWatch("energy");
          refresh();
        }
      } finally {
        setEnergyAdBusy(false);
      }
      return;
    }
    startAd("energy");
  };

  const cancelAd = () => {
    setAdKind(null);
    setAdProgress(0);
  };

  const green = HOME_ASSETS.cards.green;
  const gemsIcon = HOME_ASSETS.header.gems;
  const chestIcon = HOME_ASSETS.home.chest;

  const freeRewardsSection = (
    <section className="hk-shop__section">
      <h3 className="hk-shop__title">Free rewards</h3>
      <p className="hk-shop__note">Watch a short video — limits reset at UK midnight.</p>
      <ul className="hk-shop__list">
        <li>
          <div
            className="hk-shop-card hk-shop-card--row"
            style={{ backgroundImage: `url(${green.base})` }}
          >
            <span className="hk-shop-card__glow" style={{ backgroundImage: `url(${green.glow})` }} aria-hidden />
            <span className="hk-shop-card__icon-wrap" aria-hidden>
              <span className="hk-shop-card__ring" style={{ backgroundImage: `url(${green.circle})` }} />
              <img className="hk-shop-card__icon" src={gemsIcon} alt="" />
            </span>
            <div className="hk-shop-card__body">
              <span className="hk-shop-card__label">Watch video</span>
              <span className="hk-shop-card__detail">
                +{GEM_VIDEO_REWARD} gems · {gemAdsLeft}/{MAX_GEM_VIDEO_ADS_PER_DAY} left today
              </span>
            </div>
            <button
              type="button"
              className="hk-shop-card__cta hk-shop-card__cta--free"
              onClick={() => void handleGemAd()}
              disabled={!canWatchGemAd || gemAdBusy}
            >
              {gemAdBusy ? "Loading…" : "▶ Free"}
            </button>
          </div>
        </li>
        <li>
          <div
            className="hk-shop-card hk-shop-card--row"
            style={{ backgroundImage: `url(${green.base})` }}
          >
            <span className="hk-shop-card__glow" style={{ backgroundImage: `url(${green.glow})` }} aria-hidden />
            <span className="hk-shop-card__icon-wrap" aria-hidden>
              <span className="hk-shop-card__ring" style={{ backgroundImage: `url(${green.circle})` }} />
              <span className="hk-shop-card__icon hk-shop-card__icon--emoji">⚡</span>
            </span>
            <div className="hk-shop-card__body">
              <span className="hk-shop-card__label">Energy boost</span>
              <span className="hk-shop-card__detail">
                +{ENERGY_VIDEO_REWARD} energy · {energyAdsLeft}/{MAX_ENERGY_VIDEO_ADS_PER_DAY} left today
              </span>
            </div>
            <button
              type="button"
              className="hk-shop-card__cta hk-shop-card__cta--free"
              onClick={() => void handleEnergyAd()}
              disabled={!canWatchEnergyAd || energyAdBusy}
            >
              {energyAdBusy ? "Loading…" : "▶ Free"}
            </button>
          </div>
        </li>
      </ul>
    </section>
  );

  const paymentsConfigured = Boolean(
    paymentConfig?.square?.enabled || paymentConfig?.google_play?.enabled
  );
  const purchaseProviderLabel = useGooglePlay ? "Google Play" : "Square";

  const purchaseBanner = !paymentsConfigured ? (
    <p className="hk-shop__banner" role="status">
      Gem purchases are not available yet. Free video rewards are still available below.
    </p>
  ) : !loggedIn ? (
    <p className="hk-shop__banner" role="status">
      Sign in to buy gems with {purchaseProviderLabel}. Free video rewards are still available below.
    </p>
  ) : purchaseError ? (
    <p className="hk-shop__banner hk-shop__banner--error" role="alert">
      {purchaseError}
    </p>
  ) : purchaseNote ? (
    <p className="hk-shop__banner" role="status">
      {purchaseNote}
    </p>
  ) : null;

  const energySection = (
    <section className="hk-shop__section">
      <h3 className={`hk-shop__title${emphasizeEnergy ? " hk-shop__title--alert" : ""}`}>
        {emphasizeEnergy ? "Need energy to play" : "Refill energy"}
      </h3>
      <p className="hk-shop__note">
        Max {MAX_ENERGY} energy · +1 every 2 hours · each level attempt costs 1
      </p>
      <div
        className={`hk-shop-card hk-shop-card--row${!canBuyEnergy ? " hk-shop-card--locked" : ""}`}
        style={{ backgroundImage: `url(${green.base})` }}
      >
        <span className="hk-shop-card__glow" style={{ backgroundImage: `url(${green.glow})` }} aria-hidden />
        <span className="hk-shop-card__icon-wrap" aria-hidden>
          <span className="hk-shop-card__ring" style={{ backgroundImage: `url(${green.circle})` }} />
          <span className="hk-shop-card__icon hk-shop-card__icon--emoji">⚡</span>
        </span>
        <div className="hk-shop-card__body">
          <span className="hk-shop-card__label">Full bar</span>
          <span className="hk-shop-card__detail">
            {energyFull
              ? `Energy already full (${MAX_ENERGY}/${MAX_ENERGY})`
              : `Refill to ${MAX_ENERGY} instantly`}
          </span>
        </div>
        <button
          type="button"
          className="hk-shop-card__cta"
          onClick={handleBuyEnergy}
          disabled={!canBuyEnergy}
        >
          {energyFull ? (
            "Full"
          ) : (
            <>
              {ENERGY_BUY_TEN_COST}
              <img src={gemsIcon} alt="" width={14} height={14} />
            </>
          )}
        </button>
      </div>
    </section>
  );

  const cosmeticsSection = (
    <section className="hk-shop__section">
      <h3 className="hk-shop__title">Cosmetics</h3>
      <p className="hk-shop__note">Deck looks — default is classic red &amp; black.</p>
      <div
        className={`hk-shop-card hk-shop-card--row${!fourColorOwned && !canBuyFourColor ? " hk-shop-card--locked" : ""}`}
        style={{ backgroundImage: `url(${green.base})` }}
      >
        <span className="hk-shop-card__glow" style={{ backgroundImage: `url(${green.glow})` }} aria-hidden />
        <span className="hk-shop-card__icon-wrap" aria-hidden>
          <span className="hk-shop-card__ring" style={{ backgroundImage: `url(${green.circle})` }} />
          <span className="hk-shop-card__icon hk-shop-card__icon--emoji" aria-hidden>
            ♥♦
          </span>
        </span>
        <div className="hk-shop-card__body">
          <span className="hk-shop-card__label">Four-color deck</span>
          <span className="hk-shop-card__detail">
            {fourColorOwned
              ? fourColorEquipped
                ? "Equipped — hearts red, diamonds blue, clubs green, spades black"
                : "Owned — tap to equip four colors"
              : "Unlock blue diamonds &amp; green clubs (classic red/black stays free)"}
          </span>
        </div>
        <button
          type="button"
          className="hk-shop-card__cta"
          onClick={handleFourColorDeck}
          disabled={!fourColorOwned && !canBuyFourColor}
        >
          {fourColorOwned ? (
            fourColorEquipped ? (
              "Unequip"
            ) : (
              "Equip"
            )
          ) : (
            <>
              {FOUR_COLOR_DECK_COST}
              <img src={gemsIcon} alt="" width={14} height={14} />
            </>
          )}
        </button>
      </div>
    </section>
  );

  const gemsSection = (
    <section className="hk-shop__section">
      <h3 className="hk-shop__title">Buy gems</h3>
      <p className="hk-shop__note">
        {purchasesEnabled
          ? useGooglePlay
            ? "Purchases are handled securely by Google Play."
            : "Secure card checkout powered by Square."
          : paymentsConfigured
            ? "Sign in to purchase gem packs."
            : "Gem packs will be available here soon."}
      </p>
      {googleEnabled && (
        <button
          type="button"
          className="hk-shop__restore"
          onClick={() => void handleRestorePurchases()}
          disabled={restoreBusy}
        >
          {restoreBusy ? "Checking Play purchases…" : "Restore pending purchases"}
        </button>
      )}
      <ul className="hk-shop__grid">
        {shopPacks.map((pack) => {
          const featured = pack.id === FEATURED_PACK_ID;
          const priceLabel = googlePrices[pack.id] ?? pack.price_label;
          const busy = googlePurchaseBusy === pack.id;
          return (
            <li key={pack.id}>
              <div
                className={`hk-shop-card${featured ? " hk-shop-card--featured" : ""}${!purchasesEnabled ? " hk-shop-card--locked" : ""}`}
                style={{ backgroundImage: `url(${green.base})` }}
              >
                <span className="hk-shop-card__glow" style={{ backgroundImage: `url(${green.glow})` }} aria-hidden />
                {featured && <span className="hk-shop-card__badge">Best value</span>}
                <span className="hk-shop-card__icon-wrap" aria-hidden>
                  <span className="hk-shop-card__ring" style={{ backgroundImage: `url(${green.circle})` }} />
                  <img
                    className="hk-shop-card__icon"
                    src={featured ? chestIcon : gemsIcon}
                    alt=""
                  />
                </span>
                <div className="hk-shop-card__body">
                  <span className="hk-shop-card__label">{pack.label}</span>
                  <span className="hk-shop-card__detail">+{pack.gems.toLocaleString()} gems</span>
                </div>
                <button
                  type="button"
                  className="hk-shop-card__cta"
                  onClick={() => {
                    if (!purchasesEnabled || busy) return;
                    if (googleEnabled) {
                      void handleGooglePurchase(pack);
                    } else {
                      setCheckoutPack(pack);
                    }
                  }}
                  disabled={!purchasesEnabled || busy}
                >
                  {busy ? "Processing…" : purchasesEnabled ? priceLabel : "Sign in"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const sections = emphasizeEnergy
    ? [energySection, freeRewardsSection, cosmeticsSection, gemsSection]
    : [freeRewardsSection, energySection, cosmeticsSection, gemsSection];

  return (
    <>
      <HomeKitShell
        tone="shop"
        title="Shop"
        lead="Gems & energy for the table."
        brandIcon={HOME_ASSETS.nav.shop}
        chip={
          <span className="hk-kit__chip">
            <img src={HOME_ASSETS.header.gems} alt="" />
            {gems.toLocaleString()}
          </span>
        }
        onClose={onClose}
      >
        <div className="hk-shop">
          <div className="hk-shop__wallet">
            <ResourceBar gems={gems} energy={energy} maxEnergy={MAX_ENERGY} />
          </div>

          {emphasizeEnergy && (
            <p className="hk-shop__alert" role="status">
              You&apos;re out of energy — watch a free video below to keep playing.
            </p>
          )}

          {purchaseBanner}
          {sections}

          {adKind && (
            <VideoAdOverlay kind={adKind} progress={adProgress} onCancel={cancelAd} />
          )}
        </div>
      </HomeKitShell>

      {checkoutPack && paymentConfig?.square?.enabled && (
        <SquareCheckoutModal
          pack={checkoutPack}
          config={paymentConfig.square}
          onClose={() => setCheckoutPack(null)}
          onSuccess={(credits) => handlePurchaseSuccess(credits)}
        />
      )}
    </>
  );
}

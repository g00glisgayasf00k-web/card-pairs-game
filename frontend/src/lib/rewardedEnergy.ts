import { nativeAdsAvailable, showRewardedEnergyAd } from "./nativeAds";
import { grantEnergyFromVideo, MAX_ENERGY, syncEnergyState } from "./energy";
import {
  ENERGY_VIDEO_REWARD,
  energyVideoAdsRemaining,
  recordEnergyVideoAd,
} from "./treasuryAds";
import { trackAdWatch } from "./reportAdWatch";

export function canWatchEnergyRewardAd(): boolean {
  const { energy } = syncEnergyState();
  return energyVideoAdsRemaining() > 0 && energy < MAX_ENERGY;
}

/**
 * Native: AdMob rewarded video.
 * Web: caller should run the 3s overlay, then call `grantEnergyRewardAfterAd`.
 */
export async function watchNativeEnergyRewardAd(): Promise<boolean> {
  if (!canWatchEnergyRewardAd()) return false;
  if (!nativeAdsAvailable()) return false;
  const rewarded = await showRewardedEnergyAd();
  if (!rewarded) return false;
  return grantEnergyRewardAfterAd();
}

export function grantEnergyRewardAfterAd(): boolean {
  if (!recordEnergyVideoAd()) return false;
  const granted = grantEnergyFromVideo(ENERGY_VIDEO_REWARD);
  if (granted) trackAdWatch("energy");
  return granted;
}

export { ENERGY_VIDEO_REWARD, energyVideoAdsRemaining };

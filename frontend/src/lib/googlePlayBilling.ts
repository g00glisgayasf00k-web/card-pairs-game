import { Capacitor } from "@capacitor/core";
import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import type { PaymentPack } from "./payments";
import { verifyGooglePurchase } from "./payments";

const GOOGLE_PRODUCT_TO_PACK: Record<string, string> = {
  gems_handful: "handful",
  gems_pouch: "pouch",
  gems_vault: "vault",
  gems_treasure: "treasure",
};

/** Google Play Billing — Android app only. */
export function googlePlayBillingAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

let initPromise: Promise<void> | null = null;

async function ensureBillingReady(): Promise<void> {
  if (!googlePlayBillingAvailable()) return;
  if (!initPromise) {
    initPromise = NativePurchases.isBillingSupported()
      .then((res) => {
        if (!res.isBillingSupported) {
          throw new Error("Google Play Billing is not available on this device");
        }
      })
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

async function consumeQuietly(purchaseToken: string): Promise<void> {
  try {
    await NativePurchases.consumePurchase({ purchaseToken });
  } catch {
    // Gems already granted — consumption failure should not block the user.
  }
}

async function grantVerifiedPurchase(
  packId: string,
  productId: string,
  purchaseToken: string
): Promise<{ credits: number; gemsAdded: number }> {
  const verified = await verifyGooglePurchase(packId, productId, purchaseToken);
  await consumeQuietly(purchaseToken);
  return { credits: verified.credits, gemsAdded: verified.gems_added };
}

/** Load localized Play Store prices for gem packs. */
export async function loadGooglePlayPrices(
  packs: PaymentPack[]
): Promise<Record<string, string>> {
  if (!googlePlayBillingAvailable()) return {};
  await ensureBillingReady();

  const ids = packs.map((p) => p.google_product_id).filter(Boolean) as string[];
  if (!ids.length) return {};

  const { products } = await NativePurchases.getProducts({
    productIdentifiers: ids,
    productType: PURCHASE_TYPE.INAPP,
  });

  const out: Record<string, string> = {};
  for (const pack of packs) {
    const pid = pack.google_product_id;
    if (!pid) continue;
    const product = products.find((p) => p.identifier === pid);
    if (product?.priceString) out[pack.id] = product.priceString;
  }
  return out;
}

export async function purchaseGemPackOnGooglePlay(
  pack: PaymentPack
): Promise<{ credits: number; gemsAdded: number }> {
  if (!googlePlayBillingAvailable()) {
    throw new Error("Google Play purchases are only available in the Android app");
  }
  const productId = pack.google_product_id;
  if (!productId) throw new Error("This pack is not configured for Google Play");

  await ensureBillingReady();

  const result = await NativePurchases.purchaseProduct({
    productIdentifier: productId,
    productType: PURCHASE_TYPE.INAPP,
    autoAcknowledgePurchases: true,
    isConsumable: true,
  });

  const purchaseToken = result.purchaseToken;
  if (!purchaseToken) {
    throw new Error("Purchase did not return a token");
  }

  return grantVerifiedPurchase(pack.id, productId, purchaseToken);
}

/**
 * Recover paid-but-ungranted Play purchases after a crash, network drop, or
 * failed consume. Safe to call on shop open and after login.
 */
export async function recoverPendingGooglePurchases(): Promise<{
  credits: number;
  recovered: number;
} | null> {
  if (!googlePlayBillingAvailable()) return null;
  await ensureBillingReady();

  const { purchases } = await NativePurchases.getPurchases({
    productType: PURCHASE_TYPE.INAPP,
  });

  let credits: number | null = null;
  let recovered = 0;

  for (const purchase of purchases) {
    const token = purchase.purchaseToken;
    const productId = purchase.productIdentifier;
    if (!token || !productId) continue;
    if (purchase.purchaseState && purchase.purchaseState !== "1") continue;
    const packId = GOOGLE_PRODUCT_TO_PACK[productId];
    if (!packId) continue;
    try {
      const granted = await grantVerifiedPurchase(packId, productId, token);
      credits = granted.credits;
      recovered += 1;
    } catch {
      // Leave the purchase unconsumed so the next launch can retry.
    }
  }

  if (credits == null) return recovered > 0 ? { credits: 0, recovered } : null;
  return { credits, recovered };
}

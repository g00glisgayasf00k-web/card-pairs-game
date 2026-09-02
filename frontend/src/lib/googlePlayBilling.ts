import { Capacitor } from "@capacitor/core";
import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import type { PaymentPack } from "./payments";
import { verifyGooglePurchase } from "./payments";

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
    isConsumable: false,
  });

  const purchaseToken = result.purchaseToken;
  if (!purchaseToken) {
    throw new Error("Purchase did not return a token");
  }

  const verified = await verifyGooglePurchase(pack.id, productId, purchaseToken);

  try {
    await NativePurchases.consumePurchase({ purchaseToken });
  } catch {
    // Gems already granted — consumption failure should not block the user.
  }

  return { credits: verified.credits, gemsAdded: verified.gems_added };
}

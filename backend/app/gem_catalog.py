"""Authoritative gem pack catalog for Square (web) and Google Play (Android)."""

GEM_PACKS: dict[str, dict] = {
    "handful": {
        "gems": 100,
        "label": "Handful",
        "price_cents": 99,
        "currency": "USD",
        "google_product_id": "gems_handful",
    },
    "pouch": {
        "gems": 300,
        "label": "Pouch",
        "price_cents": 279,
        "currency": "USD",
        "google_product_id": "gems_pouch",
    },
    "vault": {
        "gems": 500,
        "label": "Vault",
        "price_cents": 449,
        "currency": "USD",
        "google_product_id": "gems_vault",
    },
    "treasure": {
        "gems": 1000,
        "label": "Treasure",
        "price_cents": 899,
        "currency": "USD",
        "google_product_id": "gems_treasure",
    },
}


def get_gem_pack(pack_id: str) -> dict | None:
    return GEM_PACKS.get(pack_id)


def get_pack_by_google_product(product_id: str) -> tuple[str, dict] | None:
    pid = (product_id or "").strip()
    if not pid:
        return None
    for pack_id, pack in GEM_PACKS.items():
        if pack.get("google_product_id") == pid:
            return pack_id, pack
    return None


def pack_list_public() -> list[dict]:
    return [
        {
            "id": pack_id,
            "gems": pack["gems"],
            "label": pack["label"],
            "price_cents": pack["price_cents"],
            "currency": pack["currency"],
            "price_label": f"${pack['price_cents'] / 100:.2f}",
            "google_product_id": pack["google_product_id"],
        }
        for pack_id, pack in GEM_PACKS.items()
    ]

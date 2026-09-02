"""Google Play Developer API — verify one-time product purchases."""

from __future__ import annotations

import json
import os

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

ANDROID_PUBLISHER_SCOPE = "https://www.googleapis.com/auth/androidpublisher"


class GooglePlayError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def google_play_configured() -> bool:
    package = (os.environ.get("GOOGLE_PLAY_PACKAGE_NAME") or "com.royalpokermatch").strip()
    raw = (os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON") or "").strip()
    return bool(package and raw)


def _package_name() -> str:
    return (os.environ.get("GOOGLE_PLAY_PACKAGE_NAME") or "com.royalpokermatch").strip()


def _access_token() -> str:
    raw = (os.environ.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON") or "").strip()
    if not raw:
        raise GooglePlayError("Google Play billing is not configured", 503)
    try:
        info = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise GooglePlayError("Invalid GOOGLE_PLAY_SERVICE_ACCOUNT_JSON", 503) from exc

    creds = service_account.Credentials.from_service_account_info(
        info, scopes=[ANDROID_PUBLISHER_SCOPE]
    )
    creds.refresh(Request())
    if not creds.token:
        raise GooglePlayError("Could not obtain Google Play API token", 503)
    return creds.token


def verify_product_purchase(product_id: str, purchase_token: str) -> dict:
    """
    Verify a one-time (consumable) product purchase.
    Returns the Google purchase resource on success.
    """
    package_name = _package_name()
    token = (purchase_token or "").strip()
    pid = (product_id or "").strip()
    if not pid or not token:
        raise GooglePlayError("product_id and purchase_token are required", 400)

    url = (
        "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
        f"{package_name}/purchases/products/{pid}/tokens/{token}"
    )
    resp = requests.get(
        url,
        headers={"Authorization": f"Bearer {_access_token()}"},
        timeout=20,
    )
    if resp.status_code == 404:
        raise GooglePlayError("Purchase not found", 404)
    if resp.status_code >= 400:
        raise GooglePlayError(
            f"Google Play verification failed ({resp.status_code})",
            502 if resp.status_code >= 500 else 400,
        )

    data = resp.json()
    # purchaseState: 0 purchased, 1 canceled, 2 pending
    state = int(data.get("purchaseState", -1))
    if state != 0:
        raise GooglePlayError("Purchase is not completed", 409)

    return data

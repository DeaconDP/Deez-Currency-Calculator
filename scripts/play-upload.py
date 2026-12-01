#!/usr/bin/env python3
"""Google Play publishing for DeacsCurrencyConverter (Android Publisher API v3). Python 3 stdlib only.

Dry run by default: anything that would change Google Play is only printed unless --apply is given.
Reads (status, opening a scratch edit to look at the current state) always run.

Commands:
  status                   open an edit, list tracks, releases and bundles, then delete the edit (read-only)
  upload --track T --aab P edits.insert -> bundles.upload -> tracks.update -> edits.commit
                           [--status draft|completed] (default draft) [--notes TEXT | --notes-file F]
                           production needs --yes-production
  listing                  push store/play/en-US text + contact details; --images also replaces the icon,
                           feature graphic and phone screenshots from store/play/images
  products                 create/update the one-time in-app products from store/iap.toml (same product IDs
                           as the App Store) via monetization.onetimeproducts, then activate their purchase
                           option. Base price from price_usd (Play converts every region), per-region
                           overrides from play_region_prices. Dry run prints the diff only.

Auth: the shared Play service account ~/.config/coh-release/play-service-account.json (override with
PLAY_SERVICE_ACCOUNT). A JWT is signed with `openssl dgst -sha256 -sign` (the private key goes to openssl
through a pipe, never to disk or the terminal) and swapped for an access token at the account's token_uri.
The account holds account-level Admin in Play Console. If Play says "The caller does not have permission",
that Admin tick is missing.

Examples:
  python3 scripts/play-upload.py status
  python3 scripts/play-upload.py upload --track internal --aab build/android/DeacsCurrencyConverter-1.0.3-10004.aab
  python3 scripts/play-upload.py upload --track internal --aab build/android/... --apply
  python3 scripts/play-upload.py listing --images --apply
  python3 scripts/play-upload.py products            # dry run: shows what would be created/changed
  python3 scripts/play-upload.py products --apply
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import mimetypes
import os
import struct
import subprocess
import sys
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

PACKAGE = "com.worldbuildio.currencyconverter"
API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications"
UPLOAD_API = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications"
SERVICE_ACCOUNT = Path(os.environ.get("PLAY_SERVICE_ACCOUNT",
                                     Path.home() / ".config/coh-release/play-service-account.json"))
SCOPE = "https://www.googleapis.com/auth/androidpublisher"
REPO = Path(__file__).resolve().parents[1]
PLAY_DIR = REPO / "store/play"
LANGUAGE = "en-US"
TRACKS = ("internal", "alpha", "beta", "production")
LIVE_STATUSES = ("completed", "inProgress", "halted")
LIMITS = {"title": 30, "shortDescription": 80, "fullDescription": 4000}
IAP_FILE = REPO / "store/iap.toml"
PRODUCT_LIMITS = {"title": 55, "description": 200}  # OneTimeProductListing
PURCHASE_OPTION = "buy"  # the single "buy" purchase option per product (legacy-compatible for older Billing Library)


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status
        self.message = message


# --------------------------------------------------------------------------------------------------
# Auth + HTTP
# --------------------------------------------------------------------------------------------------
def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _rs256(key_pem: str, message: bytes) -> bytes:
    """Sign with openssl; the key travels through a pipe fd so it never touches disk or argv."""
    r, w = os.pipe()
    try:
        proc = subprocess.Popen(["openssl", "dgst", "-sha256", "-sign", f"/dev/fd/{r}"],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                pass_fds=(r,))
    except FileNotFoundError:
        os.close(r)
        os.close(w)
        raise SystemExit("openssl not found on PATH (needed to sign the service-account JWT).")
    os.close(r)
    with os.fdopen(w, "w") as f:
        f.write(key_pem)
    out, err = proc.communicate(message, timeout=60)
    if proc.returncode != 0 or not out:
        raise SystemExit(f"openssl could not sign the service-account JWT: {err.decode(errors='replace').strip()}")
    return out


def access_token() -> str:
    try:
        sa = json.loads(SERVICE_ACCOUNT.read_text())
        email, key = sa["client_email"], sa["private_key"]
        token_uri = sa.get("token_uri", "https://oauth2.googleapis.com/token")
    except (OSError, ValueError, KeyError) as e:
        raise SystemExit(f"Can't read the Play service account {SERVICE_ACCOUNT} ({type(e).__name__}).")
    now = int(time.time())
    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    claims = _b64url(json.dumps({"iss": email, "scope": SCOPE, "aud": token_uri,
                                 "iat": now, "exp": now + 3600}).encode())
    signing_input = f"{header}.{claims}".encode()
    jwt = f"{header}.{claims}.{_b64url(_rs256(key, signing_input))}"
    body = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                   "assertion": jwt}).encode()
    req = urllib.request.Request(token_uri, data=body, method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            token = json.loads(resp.read()).get("access_token")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Token exchange failed: HTTP {e.code} {_error_message(e.read())}")
    except urllib.error.URLError as e:
        raise SystemExit(f"Network error fetching an access token: {e.reason}")
    if not token:
        raise SystemExit("Token exchange returned no access_token.")
    return token


def _error_message(raw: bytes) -> str:
    try:
        body = json.loads(raw)
        err = body.get("error", body)
        return str(err.get("message", err)) if isinstance(err, dict) else str(err)
    except ValueError:
        return raw.decode("utf-8", "replace")[:500]


class Play:
    """Reads always run; writes run only with apply=True, otherwise they are logged as [dry run]."""

    def __init__(self, package: str, apply: bool):
        self.package = package
        self.apply = apply
        self._token: str | None = None

    def _headers(self) -> dict:
        if self._token is None:
            self._token = access_token()
        return {"Authorization": f"Bearer {self._token}"}

    def call(self, method: str, path: str, *, write: bool, upload: bool = False, params: dict | None = None,
             body: Any = None, data: bytes | None = None, content_type: str | None = None,
             dry_result: Any = None, allow_404: bool = False) -> Any:
        if write and not self.apply:
            size = f" ({len(data):,} bytes)" if data is not None else ""
            query = f" {params}" if params else ""
            print(f"  [dry run] {method} {path}{query}{size}")
            return dry_result if dry_result is not None else {}
        url = f"{UPLOAD_API if upload else API}/{self.package}{path}"
        if params:
            url += "?" + urllib.parse.urlencode(params)
        headers = self._headers()
        payload = data
        if body is not None:
            payload = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        elif content_type:
            headers["Content-Type"] = content_type
        if method in ("POST", "PUT", "PATCH") and payload is None:
            payload = b""
        req = urllib.request.Request(url, data=payload, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=900) as resp:
                raw = resp.read()
        except urllib.error.HTTPError as e:
            if allow_404 and e.code == 404:
                return None
            raise ApiError(e.code, _error_message(e.read())) from None
        except urllib.error.URLError as e:
            raise SystemExit(f"Network error talking to Google Play: {e.reason}")
        return json.loads(raw) if raw.strip() else {}

    def get(self, path: str, **kw) -> Any:
        return self.call("GET", path, write=False, **kw)


class Edit:
    """A scratch edit. edits.insert changes nothing on the store, so it runs even in a dry run to read the
    current state. It is deleted on exit unless committed."""

    def __init__(self, play: Play):
        self.play = play
        self.id: str | None = None
        self.committed = False

    def __enter__(self) -> "Edit":
        res = self.play.call("POST", "/edits", write=False, body={})
        self.id = res["id"]
        print(f"  edit {self.id} opened")
        return self

    def __exit__(self, exc_type, exc, tb):
        if self.id and not self.committed:
            try:
                self.play.call("DELETE", f"/edits/{self.id}", write=False)
                print(f"  edit {self.id} deleted")
            except ApiError as e:  # edits expire on their own
                print(f"  (could not delete edit {self.id}: {e})")
        return False

    def path(self, rest: str = "") -> str:
        return f"/edits/{self.id}{rest}"

    def commit(self) -> None:
        if not self.play.apply:
            print("  [dry run] edits.commit skipped; nothing was changed on Google Play. Add --apply to do it.")
            return
        try:
            self.play.call("POST", self.path(":commit"), write=True)
        except ApiError as e:
            if e.status == 400 and "changesNotSentForReview" in e.message:
                print("  Play can't send these changes for review automatically; committing with "
                      "changesNotSentForReview=true. Send them for review in Play Console > Publishing overview.")
                self.play.call("POST", self.path(":commit"), write=True, params={"changesNotSentForReview": "true"})
            else:
                raise
        self.committed = True
        print(f"  edit {self.id} committed")


# --------------------------------------------------------------------------------------------------
# Commands
# --------------------------------------------------------------------------------------------------
def cmd_status(play: Play, args) -> int:
    print(f"Google Play status for {play.package} (read-only)")
    with Edit(play) as edit:
        details = play.get(edit.path("/details")) or {}
        print(f"  default language {details.get('defaultLanguage')}, contact {details.get('contactEmail')}, "
              f"website {details.get('contactWebsite')}")
        tracks = (play.get(edit.path("/tracks")) or {}).get("tracks", [])
        print("  tracks:")
        for t in tracks:
            releases = t.get("releases", [])
            if not releases:
                print(f"    {t['track']}: (no releases)")
            for r in releases:
                frac = f" {r['userFraction']:.0%}" if "userFraction" in r else ""
                print(f"    {t['track']}: {r.get('name', '')!s} codes={r.get('versionCodes', [])} "
                      f"status={r.get('status')}{frac}")
        bundles = (play.get(edit.path("/bundles")) or {}).get("bundles", [])
        print(f"  bundles uploaded: {[b.get('versionCode') for b in bundles] or 'none'}")
        listing = play.get(edit.path(f"/listings/{LANGUAGE}"), allow_404=True) or {}
        print(f"  listing {LANGUAGE}: title={listing.get('title')!r}, short={len(listing.get('shortDescription', ''))} "
              f"chars, full={len(listing.get('fullDescription', ''))} chars")
    return 0


def bundle_info(aab: Path, package: str) -> list[str]:
    problems = []
    try:
        with zipfile.ZipFile(aab) as z:
            manifest = z.read("base/manifest/AndroidManifest.xml")
            if not any(n.startswith("META-INF/") and n.endswith((".RSA", ".EC", ".DSA")) for n in z.namelist()):
                problems.append("the bundle has no META-INF signature; Play needs it signed with the upload key")
    except (zipfile.BadZipFile, KeyError) as e:
        return [f"{aab} is not a readable app bundle ({e})"]
    if package.encode() not in manifest:
        problems.append(f"the bundle's manifest doesn't mention package {package}")
    return problems


def release_notes(args) -> list[dict]:
    text = args.notes
    if args.notes_file:
        text = Path(args.notes_file).read_text(encoding="utf-8").strip()
    if not text:
        return []
    if len(text) > 500:
        raise SystemExit(f"Release notes are {len(text)} chars; Play allows 500.")
    return [{"language": LANGUAGE, "text": text}]


def cmd_upload(play: Play, args) -> int:
    aab = Path(args.aab)
    if not aab.is_file():
        print(f"No bundle at {aab}.")
        return 1
    if args.track == "production" and not args.yes_production:
        print("Refusing to touch the production track without --yes-production.")
        return 2
    data = aab.read_bytes()
    print(f"Bundle {aab.name}: {len(data) / 1_048_576:.1f} MB, sha256 {hashlib.sha256(data).hexdigest()[:16]}…")
    problems = bundle_info(aab, play.package)
    for p in problems:
        print(f"  problem: {p}")
    if problems:
        return 1
    notes = release_notes(args)
    status = args.status
    with Edit(play) as edit:
        tracks = (play.get(edit.path("/tracks")) or {}).get("tracks", [])
        published = any(r.get("status") in LIVE_STATUSES for t in tracks for r in t.get("releases", []))
        if not published and status != "draft":
            print("  This app has never been published, so Play only accepts draft releases: using draft.")
            status = "draft"
        bundle = play.call("POST", edit.path("/bundles"), write=True, upload=True, params={"uploadType": "media"},
                           data=data, content_type="application/octet-stream", dry_result={"versionCode": 0})
        code = int(bundle.get("versionCode", 0))
        print(f"  bundle versionCode {code or '(known after upload)'}")
        release: dict[str, Any] = {"versionCodes": [str(code)], "status": status}
        if args.name:
            release["name"] = args.name
        if notes:
            release["releaseNotes"] = notes
        play.call("PUT", edit.path(f"/tracks/{args.track}"), write=True,
                  body={"track": args.track, "releases": [release]})
        print(f"  track {args.track}: {json.dumps(release)}")
        edit.commit()
    if status == "draft":
        print(f"  The release is a DRAFT. Roll it out in Play Console > Test and release > {args.track}.")
    return 0


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8").strip()


def png_info(path: Path) -> tuple[int, int, int]:
    b = path.read_bytes()[:26]
    if b[:8] != b"\x89PNG\r\n\x1a\n":
        raise SystemExit(f"{path} is not a PNG")
    w, h, _depth, color = struct.unpack(">IIBB", b[16:26])
    return w, h, color


def image_sets(images: Path) -> dict[str, list[Path]]:
    return {
        "icon": [images / "icon-512.png"],
        "featureGraphic": sorted(images.glob("feature-graphic.*"))[:1],
        "phoneScreenshots": sorted(p for p in (images / "phone").glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")),
    }


def cmd_listing(play: Play, args) -> int:
    d = Path(args.play_dir) / LANGUAGE
    listing = {"language": LANGUAGE, "title": _read(d / "title.txt"),
               "shortDescription": _read(d / "short_description.txt"),
               "fullDescription": _read(d / "full_description.txt")}
    for k, limit in LIMITS.items():
        print(f"  {k}: {len(listing[k])}/{limit} chars")
        if len(listing[k]) > limit:
            print(f"  {k} is too long.")
            return 1
    details = {"defaultLanguage": LANGUAGE, "contactEmail": _read(d / "contact_email.txt"),
               "contactWebsite": _read(d / "contact_website.txt")}
    images: dict[str, list[Path]] = {}
    if args.images:
        images = image_sets(Path(args.play_dir) / "images")
        for kind, files in images.items():
            if not files or any(not f.is_file() for f in files):
                print(f"  missing {kind} image(s) in {Path(args.play_dir) / 'images'}")
                return 1
        w, h, color = png_info(images["icon"][0])
        if (w, h) != (512, 512) or color != 6:
            print(f"  icon must be a 512x512 32-bit PNG (got {w}x{h}, PNG colour type {color})")
            return 1
        if not 2 <= len(images["phoneScreenshots"]) <= 8:
            print("  Play needs 2-8 phone screenshots.")
            return 1
    print(f"  privacy policy URL ({_read(d / 'privacy_url.txt')}) is set in Play Console > App content, "
          "not through this API.")
    with Edit(play) as edit:
        play.call("PATCH", edit.path("/details"), write=True, body=details)
        print(f"  details: {details}")
        play.call("PUT", edit.path(f"/listings/{LANGUAGE}"), write=True, body=listing)
        print(f"  listing {LANGUAGE}: title {listing['title']!r}")
        for kind, files in images.items():
            play.call("DELETE", edit.path(f"/listings/{LANGUAGE}/{kind}"), write=True)
            for f in files:
                ctype = mimetypes.guess_type(f.name)[0] or "image/png"
                play.call("POST", edit.path(f"/listings/{LANGUAGE}/{kind}"), write=True, upload=True,
                          params={"uploadType": "media"}, data=f.read_bytes(), content_type=ctype)
            print(f"  {kind}: {len(files)} file(s) {[f.name for f in files]}")
        edit.commit()
    return 0


def _money(currency: str, amount: str) -> dict:
    units, _, frac = amount.partition(".")
    return {"currencyCode": currency, "units": str(int(units)), "nanos": int((frac + "000000000")[:9])}


def _money_str(m: dict | None) -> str:
    if not m:
        return "-"
    return f"{m.get('currencyCode')} {int(m.get('units', 0) or 0) + int(m.get('nanos', 0) or 0) / 1e9:.2f}"


def load_products(path: Path) -> list[dict]:
    """The App Store config is the source: [[non_consumable]] (and [[consumable]]) in store/iap.toml."""
    try:
        data = tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as e:
        raise SystemExit(f"Can't read {path}: {e}")
    out = []
    for item in data.get("non_consumable", []) + data.get("consumable", []):
        pid = item["product_id"]
        if pid != pid.lower():
            raise SystemExit(f"{pid}: Play product IDs must be lowercase.")
        loc = next((l for l in item.get("localization", []) if l.get("locale") == LANGUAGE), None)
        if not loc:
            raise SystemExit(f"{pid}: no {LANGUAGE} localization in {path}.")
        for field, value in (("title", loc["name"]), ("description", loc["description"])):
            if len(value) > PRODUCT_LIMITS[field]:
                raise SystemExit(f"{pid}: {field} is {len(value)} chars; Play allows {PRODUCT_LIMITS[field]}.")
        overrides = {}
        for region, spec in (item.get("play_region_prices") or {}).items():
            currency, _, amount = spec.partition(" ")
            overrides[region.upper()] = _money(currency, amount)
        out.append({"id": pid, "title": loc["name"], "description": loc["description"],
                    "usd": item["price_usd"], "overrides": overrides})
    return out


def build_product(play: Play, prod: dict) -> tuple[dict, str]:
    """The full OneTimeProduct body plus the regions version its prices were converted at.
    pricing:convertRegionPrices is a POST but changes nothing, so it runs in a dry run too."""
    conv = play.call("POST", "/pricing:convertRegionPrices", write=False,
                     body={"price": _money("USD", prod["usd"])})
    version = (conv.get("regionVersion") or {}).get("version")
    regions = []
    for code, cp in sorted((conv.get("convertedRegionPrices") or {}).items()):
        price = prod["overrides"].get(code, cp["price"])
        regions.append({"regionCode": code, "price": price, "availability": "AVAILABLE"})
    missing = set(prod["overrides"]) - {r["regionCode"] for r in regions}
    if missing:
        raise SystemExit(f"{prod['id']}: play_region_prices regions not offered by Play: {sorted(missing)}")
    other = conv.get("convertedOtherRegionsPrice") or {}
    option = {
        "purchaseOptionId": PURCHASE_OPTION,
        "buyOption": {"legacyCompatible": True, "multiQuantityEnabled": False},
        "regionalPricingAndAvailabilityConfigs": regions,
        "newRegionsConfig": {"usdPrice": other.get("usdPrice"), "eurPrice": other.get("eurPrice"),
                             "availability": "AVAILABLE"},
    }
    body = {"packageName": play.package, "productId": prod["id"],
            "listings": [{"languageCode": LANGUAGE, "title": prod["title"], "description": prod["description"]}],
            "purchaseOptions": [option]}
    return body, version


def cmd_products(play: Play, args) -> int:
    products = load_products(Path(args.iap))
    print(f"One-time products for {play.package} from {args.iap}")
    for prod in products:
        pid = prod["id"]
        want, version = build_product(play, prod)
        have = play.get(f"/oneTimeProducts/{pid}", allow_404=True)
        regions = {r["regionCode"]: r["price"]
                   for r in want["purchaseOptions"][0]["regionalPricingAndAvailabilityConfigs"]}
        print(f"\n  {pid}: {prod['title']!r} / {prod['description']!r}")
        print(f"    US {_money_str(regions.get('US'))}, {len(regions)} regions (regions version {version})"
              + "".join(f", {r} {_money_str(m)} (manual)" for r, m in prod["overrides"].items()))
        if have is None:
            print("    + create (product does not exist on Play yet)")
        else:
            diffs = []
            if have.get("listings") != want["listings"]:
                diffs.append(f"listing {have.get('listings')} -> {want['listings']}")
            have_opt = next((o for o in have.get("purchaseOptions", [])
                             if o.get("purchaseOptionId") == PURCHASE_OPTION), {})
            have_prices = {r["regionCode"]: r.get("price")
                           for r in have_opt.get("regionalPricingAndAvailabilityConfigs", [])}
            changed = sorted(r for r in regions if _money_str(have_prices.get(r)) != _money_str(regions[r]))
            if changed:
                shown = ", ".join(f"{r} {_money_str(have_prices.get(r))} -> {_money_str(regions[r])}"
                                  for r in changed[:8])
                diffs.append(f"{len(changed)} region price(s): {shown}{' ...' if len(changed) > 8 else ''}")
            if not diffs and have_opt.get("state") == "ACTIVE":
                print("    = up to date")
                continue
            for d in diffs:
                print(f"    ~ {d}")
            if have_opt.get("state") != "ACTIVE":
                print(f"    ~ purchase option {PURCHASE_OPTION} is {have_opt.get('state') or 'missing'}; will activate")
        play.call("PATCH", f"/onetimeproducts/{pid}", write=True, body=want,
                  params={"allowMissing": "true", "updateMask": "listings,purchaseOptions",
                          "regionsVersion.version": version})
        play.call("POST", f"/oneTimeProducts/{pid}/purchaseOptions:batchUpdateStates", write=True,
                  body={"requests": [{"activatePurchaseOptionRequest": {
                      "packageName": play.package, "productId": pid, "purchaseOptionId": PURCHASE_OPTION}}]})
        if play.apply:
            print(f"    done: {pid} saved and purchase option {PURCHASE_OPTION} activated")
    return 0


def make_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--package", default=PACKAGE, help=f"Android package (default {PACKAGE})")
    p.add_argument("--apply", action="store_true", help="actually change Google Play (default: dry run)")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status", help="tracks, releases and bundles (read-only)")
    up = sub.add_parser("upload", help="upload an .aab and put it on a track")
    up.add_argument("--track", choices=TRACKS, required=True)
    up.add_argument("--aab", required=True)
    up.add_argument("--status", choices=("draft", "completed"), default="draft")
    up.add_argument("--notes", help="release notes (en-US, max 500 chars)")
    up.add_argument("--notes-file", help="read release notes from this file")
    up.add_argument("--name", help="release name shown in Play Console (default: Play picks the versionName)")
    up.add_argument("--yes-production", action="store_true", help="required for --track production")
    li = sub.add_parser("listing", help="push store/play text and contact details")
    li.add_argument("--images", action="store_true", help="also replace icon, feature graphic and phone screenshots")
    li.add_argument("--play-dir", default=str(PLAY_DIR))
    pr = sub.add_parser("products", help="create/update one-time in-app products from store/iap.toml")
    pr.add_argument("--iap", default=str(IAP_FILE), help="storekit-ship iap.toml (default store/iap.toml)")
    # Also accept --apply after the subcommand (as the examples above write it). SUPPRESS keeps the
    # global value when the flag isn't repeated here.
    for sp in sub.choices.values():
        sp.add_argument("--apply", action="store_true", default=argparse.SUPPRESS,
                        help="actually change Google Play (default: dry run)")
    return p


def main(argv: list[str] | None = None) -> int:
    args = make_parser().parse_args(argv)
    play = Play(args.package, args.apply)
    if not args.apply and args.cmd != "status":
        print("DRY RUN: reads run, writes are only printed. Add --apply to change Google Play.")
    try:
        return {"status": cmd_status, "upload": cmd_upload, "listing": cmd_listing,
                "products": cmd_products}[args.cmd](play, args)
    except ApiError as e:
        if e.status == 404 and "not found" in e.message.lower():
            print(f"Package not found: {play.package} has no app record in Play Console yet "
                  f"(create the app first). [{e.message}]")
            return 3
        print(f"Google Play API error {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())

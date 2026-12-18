"""Attach a freely licensed photo (Wikimedia Commons, via Wikidata) to each player profile.

Only the image URL and its licence/author are stored; the photo itself is never copied
into the repository. Photos without a free licence (CC / public domain) are skipped.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import re

from common import http_get, load_players, log, read_json, write_json, PLAYERS

SPARQL = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
FREE = re.compile(r"^(cc[ -]?by|cc[ -]?by[ -]?sa|cc0|public domain|pd)", re.I)


def strip_tags(s: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def wikidata_lookup(fide_ids: list[str]) -> dict:
    values = " ".join(f'"{i}"' for i in fide_ids)
    query = f"""
SELECT ?fide ?item ?image ?article ?born ?countryLabel ?sportLabel WHERE {{
  VALUES ?fide {{ {values} }}
  ?item wdt:P1440 ?fide .
  OPTIONAL {{ ?item wdt:P18 ?image . }}
  OPTIONAL {{ ?item wdt:P569 ?born . }}
  OPTIONAL {{ ?item wdt:P1532 ?sport . }}
  OPTIONAL {{ ?item wdt:P27 ?country . }}
  OPTIONAL {{ ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}"""
    r = http_get(SPARQL, params={"query": query, "format": "json"})
    out = {}
    for b in r.json()["results"]["bindings"]:
        fid = b["fide"]["value"]
        rec = out.setdefault(fid, {"item": b["item"]["value"].rsplit("/", 1)[-1]})
        if "image" in b and "image" not in rec:
            rec["image"] = b["image"]["value"].rsplit("/", 1)[-1]
        if "article" in b:
            rec["article"] = b["article"]["value"]
        if "born" in b and "born" not in rec:
            y = b["born"]["value"][:4]
            if y.isdigit():
                rec["born"] = int(y)
        for k in ("sportLabel", "countryLabel"):
            if k in b and "country" not in rec and not b[k]["value"].startswith("Q"):
                rec["country"] = b[k]["value"]
    return out


def commons_info(filenames: list[str]) -> dict:
    from urllib.parse import unquote

    titles = "|".join("File:" + unquote(f) for f in filenames)
    r = http_get(COMMONS_API, params={
        "action": "query", "titles": titles, "prop": "imageinfo", "iiprop": "url|extmetadata",
        "iiurlwidth": 480, "format": "json"})
    out = {}
    for page in r.json().get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [None])[0]
        if not info:
            continue
        meta = info.get("extmetadata", {})
        lic = strip_tags(meta.get("LicenseShortName", {}).get("value", ""))
        out[page["title"][5:].replace(" ", "_")] = {
            "url": info.get("thumburl") or info.get("url"),
            "file_page": info.get("descriptionurl"),
            "license": lic,
            "license_url": meta.get("LicenseUrl", {}).get("value"),
            "artist": strip_tags(meta.get("Artist", {}).get("value", ""))[:200],
            "credit_source": "Wikimedia Commons",
        }
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true", help="re-check players already checked")
    args = ap.parse_args()
    from urllib.parse import unquote

    players = [p for p in load_players() if args.refresh or not p.get("photo_checked")]
    log(f"Looking up photos for {len(players)} players")
    today = dt.date.today().isoformat()
    for i in range(0, len(players), 150):
        batch = players[i:i + 150]
        found = wikidata_lookup([p["fide_id"] for p in batch])
        files = [unquote(f["image"]).replace(" ", "_") for f in found.values() if f.get("image")]
        info = {}
        for j in range(0, len(files), 40):
            info.update(commons_info(files[j:j + 40]))
        for p in batch:
            path = PLAYERS / p["_slug"] / "profile.json"
            prof = read_json(path)
            rec = found.get(p["fide_id"], {})
            if rec.get("item"):
                prof["wikidata_id"] = rec["item"]
            if rec.get("article"):
                prof["wikipedia_url"] = rec["article"]
            if rec.get("born") and not prof.get("birth_year"):
                prof["birth_year"] = rec["born"]
            if rec.get("country"):
                prof["country"] = rec["country"]
            img = rec.get("image")
            meta = info.get(unquote(img).replace(" ", "_")) if img else None
            if meta and FREE.match(meta["license"] or ""):
                prof["photo"] = meta
            else:
                prof.pop("photo", None)
            prof["photo_checked"] = today
            srcs = [s for s in prof.get("sources", []) if not s.startswith("Photo:") and not s.startswith("Wikidata")]
            if rec.get("item"):
                srcs.append("Wikidata (CC0)")
            if prof.get("photo"):
                srcs.append("Photo: Wikimedia Commons (see photo.license)")
            prof["sources"] = srcs
            write_json(path, prof)
        log(f"  {min(i + 150, len(players))}/{len(players)}")


if __name__ == "__main__":
    main()

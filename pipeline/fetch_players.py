"""Create/refresh database/players/<slug>/profile.json for the top N active FIDE players.

Source: the official FIDE standard rating list (public download from ratings.fide.com).
Only facts FIDE itself publishes are kept: name, federation, titles, rating, birth year.
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import xml.etree.ElementTree as ET
import zipfile

from common import (PLAYERS, fide_display_name, http_get, log, player_slug, read_json,
                    write_json)

FIDE_URL = "https://ratings.fide.com/download/standard_rating_list_xml.zip"
KEEP_FROM_OLD = ("photo", "wikidata_id", "wikipedia_url", "photo_checked")


def iter_fide_players(blob: bytes):
    with zipfile.ZipFile(io.BytesIO(blob)) as zf:
        name = next(n for n in zf.namelist() if n.lower().endswith(".xml"))
        with zf.open(name) as fh:
            for _, el in ET.iterparse(fh):
                if el.tag != "player":
                    continue
                rec = {child.tag: (child.text or "").strip() for child in el}
                el.clear()
                yield rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=1000)
    args = ap.parse_args()

    log(f"Downloading FIDE rating list: {FIDE_URL}")
    blob = http_get(FIDE_URL, timeout=600).content
    active = []
    for rec in iter_fide_players(blob):
        flag = rec.get("flag", "").lower()
        try:
            rating = int(rec.get("rating") or 0)
        except ValueError:
            continue
        if rating <= 0 or "i" in flag:  # 'i' = inactive in FIDE lists
            continue
        active.append((rating, rec))
    active.sort(key=lambda t: -t[0])
    top = active[: args.top]
    log(f"Active rated players: {len(active)}; keeping top {len(top)}")

    today = dt.date.today().isoformat()
    index = []
    for rank, (rating, rec) in enumerate(top, start=1):
        fide_id = rec["fideid"]
        display = fide_display_name(rec["name"])
        slug = player_slug(display, fide_id)
        path = PLAYERS / slug / "profile.json"
        old = read_json(path, {}) or {}
        birth = rec.get("birthday") or ""
        profile = {
            "fide_id": fide_id,
            "name": display,
            "fide_name": rec["name"],
            "federation": rec.get("country") or None,
            "title": rec.get("title") or None,
            "women_title": rec.get("w_title") or None,
            "other_titles": rec.get("o_title") or None,
            "standard_rating": rating,
            "rank": rank,
            "birth_year": int(birth[:4]) if birth[:4].isdigit() else None,
            "fide_profile_url": f"https://ratings.fide.com/profile/{fide_id}",
            "rating_list_checked": today,
            "sources": ["FIDE standard rating list (ratings.fide.com)"],
        }
        for k in KEEP_FROM_OLD:
            if k in old:
                profile[k] = old[k]
        if profile.get("photo"):
            profile["sources"].append("Photo: Wikimedia Commons (see photo.license)")
        write_json(path, profile)
        (PLAYERS / slug / "games").mkdir(parents=True, exist_ok=True)
        keep = PLAYERS / slug / "games" / ".gitkeep"
        if not keep.exists():
            keep.write_text("")
        index.append({"slug": slug, "fide_id": fide_id, "name": display, "rank": rank,
                      "rating": rating, "title": profile["title"], "federation": profile["federation"]})

    # Players who fell out of the top list keep their folders; they simply get no rank.
    current = {p["slug"] for p in index}
    for prof in PLAYERS.glob("*/profile.json"):
        if prof.parent.name not in current:
            p = read_json(prof)
            if p.get("rank") is not None:
                p["rank"] = None
                write_json(prof, p)
    write_json(PLAYERS.parent / "players-index.json", {"updated": today, "players": index})
    log("Players written.")


if __name__ == "__main__":
    main()

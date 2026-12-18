"""Create/refresh database/players/<slug>/profile.json for the top N active players.

Primary source: the official FIDE standard rating list (ratings.fide.com). If it cannot be
reached, the list is built from the Lichess broadcast database, whose games record each
player's FIDE ID, title and FIDE rating. Only public facts are kept.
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
KEEP_FROM_OLD = ("photo", "wikidata_id", "wikipedia_url", "photo_checked", "country")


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


def from_fide(top: int):
    log(f"Downloading FIDE rating list: {FIDE_URL}")
    blob = http_get(FIDE_URL, timeout=90, retries=2).content
    active = []
    for rec in iter_fide_players(blob):
        flag = rec.get("flag", "").lower()
        try:
            rating = int(rec.get("rating") or 0)
        except ValueError:
            continue
        if rating <= 0 or "i" in flag:  # 'i' = inactive in FIDE lists
            continue
        birth = rec.get("birthday") or ""
        active.append({
            "fide_id": rec["fideid"], "fide_name": rec["name"], "federation": rec.get("country") or None,
            "title": rec.get("title") or None, "women_title": rec.get("w_title") or None,
            "other_titles": rec.get("o_title") or None, "standard_rating": rating,
            "birth_year": int(birth[:4]) if birth[:4].isdigit() else None,
            "rating_source": "FIDE standard rating list (ratings.fide.com)",
        })
    log(f"Active rated players: {len(active)}")
    active.sort(key=lambda r: -r["standard_rating"])
    return active[:top]


def is_classical(tc: str) -> bool:
    """True for standard time controls (so the rating seen is the standard FIDE rating)."""
    import re
    m = re.match(r"^(\d+)(?:\+(\d+))?$", tc.strip())
    if not m:
        return True  # free-text controls such as "90 min/40 moves + 30 min" are classical
    base, inc = int(m.group(1)), int(m.group(2) or 0)
    return base + 60 * inc >= 3600


def from_broadcasts(top: int, months: int = 12, min_games: int = 5):
    """Fallback when ratings.fide.com cannot be reached: every broadcast game carries the
    players' FIDE IDs, titles and current FIDE ratings."""
    from broadcast import available_months, game_date, iter_raw_games

    recent = available_months()[-months:]
    log(f"Building the player list from Lichess broadcasts: {recent[0]} .. {recent[-1]}")
    seen = {}
    for month in recent:
        n = 0
        for h, _ in iter_raw_games(month):
            n += 1
            if h.get("Variant", "Standard") not in ("Standard", ""):
                continue
            tc = h.get("TimeControl", "")
            date = game_date(h)
            for side in ("White", "Black"):
                fid = h.get(f"{side}FideId", "")
                if not fid.isdigit() or fid == "0":
                    continue
                try:
                    elo = int(h.get(f"{side}Elo") or 0)
                except ValueError:
                    elo = 0
                rec = seen.setdefault(fid, {"games": 0, "date": "", "elo": 0, "name": "", "title": None})
                rec["games"] += 1
                if date >= rec["date"] and elo > 0 and is_classical(tc):
                    rec.update(date=date, elo=elo, name=h.get(side) or rec["name"], title=h.get(f"{side}Title") or rec["title"])
                elif not rec["name"]:
                    rec["name"] = h.get(side) or ""
        log(f"  {month}: {n} games, {len(seen)} players so far")
    rows = [(fid, r) for fid, r in seen.items() if r["elo"] > 0 and r["games"] >= min_games and r["name"]]
    rows.sort(key=lambda t: -t[1]["elo"])
    out = []
    for fid, r in rows[:top]:
        out.append({
            "fide_id": fid, "fide_name": r["name"], "federation": None, "title": r["title"],
            "women_title": None, "other_titles": None, "standard_rating": r["elo"], "birth_year": None,
            "rating_source": f"FIDE rating recorded in broadcast games (latest {r['date']})",
        })
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=1000)
    ap.add_argument("--source", choices=["auto", "fide", "broadcasts"], default="auto")
    args = ap.parse_args()

    top = None
    if args.source in ("auto", "fide"):
        try:
            top = from_fide(args.top)
        except Exception as exc:  # noqa: BLE001
            log(f"FIDE list unavailable ({exc}).")
            if args.source == "fide":
                raise
    if top is None:
        top = from_broadcasts(args.top)
    log(f"Keeping top {len(top)} players")

    today = dt.date.today().isoformat()
    index = []
    for rank, rec in enumerate(top, start=1):
        fide_id = rec["fide_id"]
        display = fide_display_name(rec["fide_name"])
        slug = player_slug(display, fide_id)
        # a player keeps one folder even if the spelling of the name changes
        existing = [d for d in PLAYERS.glob(f"*-{fide_id}") if d.is_dir()]
        if existing:
            slug = existing[0].name
        path = PLAYERS / slug / "profile.json"
        old = read_json(path, {}) or {}
        profile = {
            "fide_id": fide_id,
            "name": display,
            "fide_name": rec["fide_name"],
            "federation": rec["federation"] or old.get("federation"),
            "title": rec["title"] or old.get("title"),
            "women_title": rec["women_title"],
            "other_titles": rec["other_titles"],
            "standard_rating": rec["standard_rating"],
            "rank": rank,
            "birth_year": rec["birth_year"] or old.get("birth_year"),
            "fide_profile_url": f"https://ratings.fide.com/profile/{fide_id}",
            "rating_list_checked": today,
            "rating_source": rec["rating_source"],
            "sources": [rec["rating_source"]],
        }
        for k in KEEP_FROM_OLD:
            if k in old:
                profile[k] = old[k]
        if old.get("federation_source"):
            profile["federation_source"] = old["federation_source"]
        if profile.get("photo"):
            profile["sources"].append("Photo: Wikimedia Commons (see photo.license)")
        write_json(path, profile)
        keep = PLAYERS / slug / "games" / ".gitkeep"
        keep.parent.mkdir(parents=True, exist_ok=True)
        if not keep.exists():
            keep.write_text("")
        index.append({"slug": slug, "fide_id": fide_id, "name": display, "rank": rank,
                      "rating": rec["standard_rating"], "title": profile["title"], "federation": profile["federation"]})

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

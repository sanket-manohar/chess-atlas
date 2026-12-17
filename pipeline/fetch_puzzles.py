"""Pick a well-tested, graded set of puzzles from the Lichess puzzle database (CC0).

Writes learning/puzzles/puzzles.json (grouped by difficulty band) and
learning/puzzles/themes.json (puzzle ids per tactical theme).
"""
from __future__ import annotations

import argparse
import csv
import io
from collections import defaultdict

import zstandard

from common import LEARNING, http_get, log, write_json

URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-band", type=int, default=120)
    ap.add_argument("--min-plays", type=int, default=800)
    ap.add_argument("--min-popularity", type=int, default=88)
    args = ap.parse_args()

    log(f"Streaming {URL}")
    r = http_get(URL, stream=True, timeout=900)
    text = io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(r.raw), encoding="utf-8")
    bands: dict[int, list] = defaultdict(list)
    seen = 0
    for row in csv.DictReader(text):
        seen += 1
        try:
            rating = int(row["Rating"]); dev = int(row["RatingDeviation"])
            pop = int(row["Popularity"]); plays = int(row["NbPlays"])
        except (KeyError, ValueError):
            continue
        if dev > 90 or pop < args.min_popularity or plays < args.min_plays:
            continue
        band = max(400, min(2800, rating // 100 * 100))
        if len(bands[band]) >= args.per_band * 3:
            continue
        bands[band].append({
            "id": row["PuzzleId"], "fen": row["FEN"], "moves": row["Moves"].split(),
            "rating": rating, "plays": plays, "popularity": pop,
            "themes": row["Themes"].split(), "opening": (row.get("OpeningTags") or "").split()[:1],
            "source": row["GameUrl"],
        })
    log(f"Scanned {seen} puzzles")

    out, themes = {}, defaultdict(list)
    for band in sorted(bands):
        chosen = sorted(bands[band], key=lambda p: (-p["popularity"], -p["plays"]))[: args.per_band]
        chosen.sort(key=lambda p: p["rating"])
        out[str(band)] = chosen
        for p in chosen:
            for t in p["themes"]:
                themes[t].append(p["id"])
    total = sum(len(v) for v in out.values())
    write_json(LEARNING / "puzzles" / "puzzles.json",
               {"source": "Lichess puzzle database (CC0) - database.lichess.org", "count": total, "bands": out},
               compact=True)
    write_json(LEARNING / "puzzles" / "themes.json", dict(sorted(themes.items())), compact=True)
    log(f"Wrote {total} puzzles in {len(out)} bands")


if __name__ == "__main__":
    main()

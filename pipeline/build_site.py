"""Build the website into an output folder (default: _site).

Runs inside GitHub Actions with CHESS_ATLAS_KEY: decrypts the game database and packs it into
the JSON files the site reads. Without the key (local preview) it builds the site with
players, learning content and puzzles but no games: pass --allow-no-key.
"""
from __future__ import annotations

import argparse
import os
import shutil
from collections import defaultdict
from pathlib import Path

from common import LEARNING, PLAYERS, ROOT, load_players, log, read_json, write_json

BOOK_PLIES = 20


def fen_key(board) -> str:
    return " ".join(board.fen().split()[:4])


def main():
    import chess

    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "_site"))
    ap.add_argument("--allow-no-key", action="store_true")
    args = ap.parse_args()
    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(ROOT / "site", out)
    data = out / "data"

    key = None
    if os.environ.get("CHESS_ATLAS_KEY"):
        from common import load_key
        key = load_key()
    elif not args.allow_no_key:
        raise SystemExit("CHESS_ATLAS_KEY missing (use --allow-no-key for a preview without games)")

    # ---- openings (for the explorer, training and naming games)
    families = read_json(LEARNING / "openings" / "index.json", {"families": []})["families"]
    notes = read_json(LEARNING / "openings" / "_notes.json", {}) or {}
    all_lines = []
    for fam in families:
        lines = read_json(LEARNING / "openings" / fam["slug"] / "lines.json")["lines"]
        for l in lines:
            all_lines.append([l["eco"], l["name"], " ".join(l["uci"]), fam["slug"]])
        fam["note"] = notes.get(fam["family"])
    write_json(data / "openings.json", {"families": families, "lines": all_lines}, compact=True)

    # ---- learning library (markdown lessons + positions)
    lessons = []
    for section in ("rules", "tactics", "strategy", "endgames"):
        for md in sorted((LEARNING / section).glob("*/README.md")):
            meta = read_json(md.parent / "lesson.json", {}) or {}
            lessons.append({"section": section, "slug": md.parent.name, "markdown": md.read_text("utf-8"), **meta})
    write_json(data / "lessons.json", lessons, compact=True)

    # ---- puzzles
    pz = LEARNING / "puzzles" / "puzzles.json"
    if pz.exists():
        shutil.copy(pz, data / "puzzles.json")
    else:
        write_json(data / "puzzles.json", {"count": 0, "bands": {}}, compact=True)

    # ---- players and games
    from games_lib import iter_player_games

    players = load_players()
    book = defaultdict(lambda: defaultdict(lambda: [0, 0.0]))
    index, total_games, seen_book = [], 0, set()
    by_family = defaultdict(dict)
    (data / "players").mkdir(parents=True, exist_ok=True)
    for p in players:
        slug = p["_slug"]
        games = []
        if key:
            for g, _ in iter_player_games(key, slug):
                games.append(g)
                if g["family"] and g["result"] != "*":
                    elos = [e for e in (g["white_elo"], g["black_elo"]) if e]
                    by_family[g["family"]][g["id"]] = (sum(elos) / len(elos) if elos else 0, g["date"],
                                                       [slug, g["id"], g["white"], g["black"], g["result"], g["date"]])
                if g["id"] in seen_book or g["result"] not in ("1-0", "0-1", "1/2-1/2"):
                    continue
                seen_book.add(g["id"])
                score = {"1-0": 1.0, "0-1": 0.0}.get(g["result"], 0.5)
                board = chess.Board()
                for ply, u in enumerate(g["moves"].split()[:BOOK_PLIES]):
                    k = fen_key(board)
                    entry = book[k][u]
                    entry[0] += 1
                    entry[1] += score if board.turn == chess.WHITE else 1 - score
                    board.push_uci(u)
        games.sort(key=lambda g: g["date"], reverse=True)
        total_games += len(games)
        profile = {k: v for k, v in p.items() if not k.startswith("_")}
        write_json(data / "players" / f"{slug}.json", {"profile": profile, "games": games}, compact=True)
        index.append({"slug": slug, "name": p["name"], "title": p.get("title"), "fed": p.get("federation") or p.get("country"),
                      "rating": p.get("standard_rating"), "rank": p.get("rank"), "born": p.get("birth_year"),
                      "photo": (p.get("photo") or {}).get("url"), "games": len(games)})
    write_json(data / "players.json", index, compact=True)
    og = {fam: [v[2] for v in sorted(gs.values(), key=lambda v: (v[0], v[1]), reverse=True)[:30]] for fam, gs in by_family.items()}
    write_json(data / "opening-games.json", og, compact=True)

    # Opening lines also feed the book so the computer knows theory even with few games.
    theory = set()
    for _, _, uci, _ in all_lines:
        board = chess.Board()
        for u in uci.split():
            k = fen_key(board)
            book[k][u]  # touch: creates [0, 0.0] if new
            theory.add((k, u))
            board.push_uci(u)
    packed = {}
    for k, moves in book.items():
        arr = []
        for u, (n, s) in moves.items():
            arr.append([u, n, round(s / n, 3) if n else 0.5, 1 if (k, u) in theory else 0])
        arr.sort(key=lambda a: -a[1])
        packed[k] = arr
    write_json(data / "book.json", packed, compact=True)

    n_puzzles = (read_json(data / "puzzles.json", {}) or {}).get("count", 0)
    write_json(data / "stats.json", {"players": len(index), "games": total_games, "puzzles": n_puzzles,
                                     "openings": len(all_lines), "families": len(families),
                                     "book_positions": len(packed)}, compact=True)
    (out / ".nojekyll").write_text("")
    log(f"Site built in {out}: {len(index)} players, {total_games} games, {len(packed)} book positions")


if __name__ == "__main__":
    main()

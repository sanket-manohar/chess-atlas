"""Collect the games of every player in database/players from the Lichess broadcast database
(official over-the-board and online events relayed on Lichess, released under CC0) and store
each game as its own encrypted file:

    database/players/<slug>/games/<game-id>.pgn   (.pgn.enc when CHESS_ATLAS_KEY is set)

A game between two tracked players is stored in both players' folders. Every stored file is
recorded in database/provenance.csv. Runs incrementally: processed months are kept in
database/state.json, newest unprocessed months first.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io

import chess.pgn

from broadcast import available_months, file_url, iter_raw_games
from common import (DATABASE, PLAYERS, clean_pgn, game_id, game_files, optional_key, load_players, load_state, log,
                    name_key, save_game, save_state)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=6, help="how many not-yet-processed months to ingest this run (newest first)")
    ap.add_argument("--since", default="2020-01", help="oldest month to consider")
    ap.add_argument("--reprocess", action="store_true", help="ignore state and re-read months")
    args = ap.parse_args()

    key = optional_key()
    players = load_players()
    by_fide = {p["fide_id"]: p["_slug"] for p in players}
    by_name = {}
    for p in players:
        by_name.setdefault(name_key(p.get("fide_name") or p["name"]), p["_slug"])
    existing = {d.name: {f.name.split(".")[0] for f in game_files(d / "games")} for d in PLAYERS.iterdir() if d.is_dir()}

    state = load_state()
    done = set(state.get("broadcast_months_done", []))
    current = dt.date.today().strftime("%Y-%m")
    months = [m for m in available_months() if m >= args.since]
    todo = [m for m in reversed(months) if args.reprocess or m not in done or m == current][: args.months]
    log(f"Players tracked: {len(players)}. Months this run: {todo}")

    ledger = DATABASE / "provenance.csv"
    if not ledger.exists():
        ledger.write_text("game_id,player_folder,source_dataset,source_file,game_url,license,retrieved\n", "utf-8")
    today = dt.date.today().isoformat()

    for month in todo:
        url = file_url(month)
        log(f"Reading {url}")
        seen = kept = 0
        rows = []
        for headers, raw in iter_raw_games(month):
            seen += 1
            if headers.get("Variant", "Standard") not in ("Standard", ""):
                continue
            if headers.get("SetUp") == "1":
                continue
            targets = set()
            for side in ("White", "Black"):
                slug = by_fide.get(headers.get(f"{side}FideId", ""))
                if not slug and headers.get(side) and not headers.get(f"{side}FideId"):
                    slug = by_name.get(name_key(headers[side]))
                if slug:
                    targets.add(slug)
            if not targets:
                continue
            if headers.get("Result", "*") == "*" and month != current:
                continue  # unfinished relay fragments
            game = chess.pgn.read_game(io.StringIO(raw))
            if game is None or game.errors:
                continue
            if sum(1 for _ in game.mainline_moves()) < 2:
                continue
            movetext = raw.split("\n\n", 1)[1] if "\n\n" in raw else raw
            gid = game_id({**headers, "Date": headers.get("Date") or headers.get("UTCDate", "")}, movetext)
            text = clean_pgn(raw)
            game_url = headers.get("GameURL") or headers.get("Site") or ""
            if not game_url.startswith("http"):
                game_url = ""
            for slug in targets:
                have = existing.setdefault(slug, set())
                if gid in have:
                    continue
                save_game(key, PLAYERS / slug / "games", gid, text)
                have.add(gid)
                kept += 1
                rows.append([gid, slug, "Lichess broadcast database", url, game_url, "CC0 1.0", today])
        with ledger.open("a", encoding="utf-8", newline="") as fh:
            csv.writer(fh).writerows(rows)
        log(f"  {month}: scanned {seen} games, stored {kept} new player-game files")
        if month != current:
            done.add(month)
        state["broadcast_months_done"] = sorted(done)
        state["last_games_run"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
        save_state(state)


if __name__ == "__main__":
    main()

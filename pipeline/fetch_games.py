"""Collect the games of every player in database/players from the Lichess broadcast database
(official over-the-board and online events relayed on Lichess, released under CC0) and store
each game as its own encrypted file:

    database/players/<slug>/games/<game-id>.pgn.enc

A game between two tracked players is stored in both players' folders.
Runs incrementally: months already processed are recorded in pipeline/state.json.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import re

import chess.pgn
import zstandard

from common import (DATABASE, PLAYERS, clean_pgn, game_id, http_get, load_key, load_players, load_state, log,
                    name_key, save_state, write_encrypted)

BASE = "https://database.lichess.org/broadcast/"
HEADER_RE = re.compile(r'^\[(\w+)\s+"(.*)"\]\s*$')


def month_list(since: str, until: str) -> list[str]:
    y, m = map(int, since.split("-"))
    uy, um = map(int, until.split("-"))
    out = []
    while (y, m) <= (uy, um):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def available_months() -> list[str]:
    r = http_get(BASE + "list.txt")
    if r.status_code == 200 and r.text.strip():
        months = sorted(set(re.findall(r"lichess_db_broadcast_(\d{4}-\d{2})\.pgn\.zst", r.text)))
        if months:
            return months
    today = dt.date.today()
    return month_list("2020-01", f"{today.year:04d}-{today.month:02d}")


def iter_raw_games(url: str):
    """Stream a .pgn.zst file and yield (headers, raw_pgn_text) per game."""
    r = http_get(url, stream=True, timeout=600)
    if r.status_code == 404:
        log(f"  not found: {url}")
        return
    reader = zstandard.ZstdDecompressor().stream_reader(r.raw)
    text = io.TextIOWrapper(reader, encoding="utf-8", errors="replace")
    headers, lines, in_moves = {}, [], False
    for line in text:
        s = line.strip()
        if s.startswith("[") and in_moves:
            yield headers, "".join(lines)
            headers, lines, in_moves = {}, [], False
        m = HEADER_RE.match(s)
        if m and not in_moves:
            headers[m.group(1)] = m.group(2)
        elif s:
            in_moves = True
        lines.append(line)
    if headers:
        yield headers, "".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=6, help="how many not-yet-processed months to ingest this run (newest first)")
    ap.add_argument("--since", default="2020-01", help="oldest month to consider")
    ap.add_argument("--reprocess", action="store_true", help="ignore state and re-read months")
    args = ap.parse_args()

    key = load_key()
    players = load_players()
    by_fide = {p["fide_id"]: p["_slug"] for p in players}
    by_name = {}
    for p in players:
        by_name.setdefault(name_key(p.get("fide_name") or p["name"]), p["_slug"])
    existing = {d.name: {f.name.split(".")[0] for f in (d / "games").glob("*.pgn.enc")} for d in PLAYERS.iterdir() if d.is_dir()}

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
        url = f"{BASE}lichess_db_broadcast_{month}.pgn.zst"
        log(f"Reading {url}")
        seen = kept = 0
        rows = []
        for headers, raw in iter_raw_games(url):
            seen += 1
            if headers.get("Variant", "Standard") not in ("Standard", "From Position", ""):
                continue
            if headers.get("SetUp") == "1":
                continue
            targets = set()
            for side in ("White", "Black"):
                slug = by_fide.get(headers.get(f"{side}FideId", ""))
                if not slug and headers.get(side):
                    slug = by_name.get(name_key(headers[side]))
                if slug:
                    targets.add(slug)
            if not targets:
                continue
            game = chess.pgn.read_game(io.StringIO(raw))
            if game is None or game.errors:
                continue
            n_moves = sum(1 for _ in game.mainline_moves())
            if n_moves < 2:
                continue
            if headers.get("Result", "*") == "*" and month != current:
                continue  # unfinished relay fragments
            movetext = raw.split("\n\n", 1)[1] if "\n\n" in raw else raw
            gid = game_id(headers, movetext)
            text = clean_pgn(raw)
            for slug in targets:
                have = existing.setdefault(slug, set())
                if gid in have:
                    continue
                write_encrypted(key, PLAYERS / slug / "games" / f"{gid}.pgn.enc", text)
                have.add(gid)
                kept += 1
                game_url = headers.get("GameURL") or headers.get("Site") or ""
                if not game_url.startswith("http"):
                    game_url = ""
                rows.append([gid, slug, "Lichess broadcast database", url, game_url, "CC0 1.0", today])
        with ledger.open("a", encoding="utf-8", newline="") as fh:
            csv.writer(fh).writerows(rows)
        log(f"  {month}: scanned {seen} games, stored {kept} new player-game files")
        if month != current:
            done.add(month)
        state["broadcast_months_done"] = sorted(done)
        state["last_games_run"] = dt.datetime.utcnow().isoformat(timespec="seconds") + "Z"
        save_state(state)


if __name__ == "__main__":
    main()

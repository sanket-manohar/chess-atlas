"""Copy the best top-player games of each opening family into learning/openings/<family>/games/.

Games stay encrypted (they are re-encrypted with a fresh nonce). The strongest games
(highest average rating, most recent first) are chosen, up to --per-family per family.
"""
from __future__ import annotations

import argparse
from collections import defaultdict

from common import LEARNING, PLAYERS, encrypt_bytes, load_key, log, read_encrypted


def main():
    from games_lib import iter_player_games

    ap = argparse.ArgumentParser()
    ap.add_argument("--per-family", type=int, default=25)
    args = ap.parse_args()
    key = load_key()

    best = defaultdict(dict)
    for d in sorted(PLAYERS.iterdir()):
        if not d.is_dir():
            continue
        for g, path in iter_player_games(key, d.name):
            if not g["family"] or g["plies"] < 20 or g["result"] not in ("1-0", "0-1", "1/2-1/2"):
                continue
            elos = [e for e in (g["white_elo"], g["black_elo"]) if e]
            score = (sum(elos) / len(elos) if elos else 0, g["date"])
            best[g["family"]][g["id"]] = (score, path)

    total = 0
    for family, games in best.items():
        folder = LEARNING / "openings" / family / "games"
        if not folder.parent.exists():
            continue
        folder.mkdir(exist_ok=True)
        chosen = sorted(games.items(), key=lambda kv: kv[1][0], reverse=True)[: args.per_family]
        keep = {gid for gid, _ in chosen}
        for old in folder.glob("*.pgn.enc"):
            if old.name.split(".")[0] not in keep:
                old.unlink()
        for gid, (_, path) in chosen:
            out = folder / f"{gid}.pgn.enc"
            if not out.exists():
                out.write_bytes(encrypt_bytes(key, read_encrypted(key, path).encode()))
                total += 1
    log(f"Learning games: {total} new files across {len(best)} opening families")


if __name__ == "__main__":
    main()

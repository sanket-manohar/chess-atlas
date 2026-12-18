"""Decrypt and analyse stored games: headers, moves, opening classification."""
from __future__ import annotations

import io
from functools import lru_cache

import chess
import chess.pgn

from common import LEARNING, PLAYERS, read_encrypted, read_json


@lru_cache(maxsize=1)
def opening_table() -> dict:
    """EPD -> (eco, full name, family slug) for every named opening position."""
    table = {}
    for folder in (LEARNING / "openings").glob("*/lines.json"):
        data = read_json(folder)
        for line in data["lines"]:
            table[line["epd"]] = (line["eco"], line["name"], folder.parent.name)
    return table


def parse_game(text: str) -> dict | None:
    game = chess.pgn.read_game(io.StringIO(text))
    if game is None:
        return None
    h = dict(game.headers)
    board = game.board()
    table = opening_table()
    uci, opening = [], None
    for ply, mv in enumerate(game.mainline_moves()):
        board.push(mv)
        uci.append(mv.uci())
        if ply < 40:
            hit = table.get(board.epd())
            if hit:
                opening = hit
    def to_int(v):
        try:
            return int(v)
        except (TypeError, ValueError):
            return None
    return {
        "white": h.get("White", "?"), "black": h.get("Black", "?"),
        "white_elo": to_int(h.get("WhiteElo")), "black_elo": to_int(h.get("BlackElo")),
        "white_title": h.get("WhiteTitle") or None, "black_title": h.get("BlackTitle") or None,
        "white_fide": h.get("WhiteFideId") or None, "black_fide": h.get("BlackFideId") or None,
        "result": h.get("Result", "*"), "date": (h.get("Date") if h.get("Date", "?").replace(".", "").replace("?", "") else None) or h.get("UTCDate", "????.??.??"),
        "event": h.get("BroadcastName") or h.get("Event", ""), "round": h.get("Round", ""),
        "site": h.get("GameURL") or h.get("BroadcastURL") or h.get("Site", ""),
        "eco": opening[0] if opening else h.get("ECO"), "opening": opening[1] if opening else h.get("Opening"),
        "family": opening[2] if opening else None,
        "moves": " ".join(uci), "plies": len(uci),
    }


def iter_player_games(key: bytes, slug: str):
    for f in sorted((PLAYERS / slug / "games").glob("*.pgn.enc")):
        text = read_encrypted(key, f)
        g = parse_game(text)
        if g:
            g["id"] = f.name.split(".")[0]
            yield g, f

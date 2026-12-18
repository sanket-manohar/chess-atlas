"""Read the Lichess broadcast database (https://database.lichess.org/#broadcasts, CC0).

Monthly files are downloaded once per run into a cache folder (BROADCAST_CACHE, default
/tmp/broadcast-cache) so several pipeline steps can read them without downloading twice.
"""
from __future__ import annotations

import datetime as dt
import io
import os
import re
from pathlib import Path

import zstandard

from common import http_get, log

BASE = "https://database.lichess.org/broadcast/"
HEADER_RE = re.compile(r'^\[(\w+)\s+"(.*)"\]\s*$')
CACHE = Path(os.environ.get("BROADCAST_CACHE", "/tmp/broadcast-cache"))


def file_url(month: str) -> str:
    return f"{BASE}lichess_db_broadcast_{month}.pgn.zst"


def available_months() -> list[str]:
    r = http_get(BASE + "list.txt")
    if r.status_code == 200 and r.text.strip():
        months = sorted(set(re.findall(r"lichess_db_broadcast_(\d{4}-\d{2})\.pgn\.zst", r.text)))
        if months:
            return months
    today = dt.date.today()
    out, y, m = [], 2020, 1
    while (y, m) <= (today.year, today.month):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def fetch(month: str) -> Path | None:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{month}.pgn.zst"
    if path.exists() and path.stat().st_size > 0:
        return path
    r = http_get(file_url(month), stream=True, timeout=600)
    if r.status_code == 404:
        log(f"  not published: {file_url(month)}")
        return None
    tmp = path.with_suffix(".part")
    with open(tmp, "wb") as fh:
        for chunk in r.iter_content(1 << 20):
            fh.write(chunk)
    tmp.rename(path)
    return path


def iter_raw_games(month: str):
    """Yield (headers, raw_pgn_text) for every game in a month."""
    path = fetch(month)
    if not path:
        return
    with open(path, "rb") as fh:
        reader = zstandard.ZstdDecompressor().stream_reader(fh)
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


def game_date(h: dict) -> str:
    d = h.get("Date") or h.get("UTCDate") or "????.??.??"
    return d

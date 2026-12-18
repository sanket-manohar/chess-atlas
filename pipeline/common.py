"""Shared helpers for the Chess Atlas pipeline: paths, slugs, encryption and HTTP."""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "database"
PLAYERS = DATABASE / "players"
LEARNING = ROOT / "learning"
STATE_FILE = ROOT / "database" / "state.json"

USER_AGENT = "ChessAtlas/1.0 (https://github.com/sanket-manohar/chess-atlas)"

# Encrypted file layout: MAGIC (4 bytes) + nonce (12 bytes) + AES-256-GCM ciphertext+tag.
MAGIC = b"CAT1"


def log(*args):
    print(*args, file=sys.stderr, flush=True)


# ---------------------------------------------------------------- encryption

def load_key() -> bytes:
    """Read the 32-byte key from CHESS_ATLAS_KEY (base64). The key lives only in the
    repository's GitHub Actions secrets, never in the repository itself."""
    raw = os.environ.get("CHESS_ATLAS_KEY", "").strip()
    if not raw:
        sys.exit("CHESS_ATLAS_KEY is not set. Add it under Settings > Secrets and variables > Actions.")
    try:
        key = base64.b64decode(raw, validate=True)
        if len(key) == 32:
            return key
    except ValueError:
        pass
    # Any other value is treated as a passphrase and stretched into a 256-bit key.
    return hashlib.pbkdf2_hmac("sha256", raw.encode("utf-8"), b"chess-atlas-v1", 200_000)


def encrypt_bytes(key: bytes, data: bytes) -> bytes:
    nonce = os.urandom(12)
    return MAGIC + nonce + AESGCM(key).encrypt(nonce, data, MAGIC)


def decrypt_bytes(key: bytes, blob: bytes) -> bytes:
    if blob[:4] != MAGIC:
        raise ValueError("not a Chess Atlas encrypted file")
    return AESGCM(key).decrypt(blob[4:16], blob[16:], MAGIC)


def write_encrypted(key: bytes, path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(encrypt_bytes(key, text.encode("utf-8")))


def read_encrypted(key: bytes, path: Path) -> str:
    return decrypt_bytes(key, path.read_bytes()).decode("utf-8")


# Encryption is optional. With no CHESS_ATLAS_KEY, games are stored as plain <id>.pgn files.

def optional_key():
    return load_key() if os.environ.get("CHESS_ATLAS_KEY", "").strip() else None


def game_files(folder: Path):
    return sorted(list(folder.glob("*.pgn")) + list(folder.glob("*.pgn.enc")))


def save_game(key, folder: Path, gid: str, text: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    if key:
        write_encrypted(key, folder / f"{gid}.pgn.enc", text)
    else:
        (folder / f"{gid}.pgn").write_text(text, "utf-8")


def load_game(key, path: Path) -> str:
    if path.name.endswith(".enc"):
        if not key:
            raise SystemExit(f"{path} is encrypted but CHESS_ATLAS_KEY is not set")
        return read_encrypted(key, path)
    return path.read_text("utf-8")


# ---------------------------------------------------------------- names

def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return text or "x"


def fide_display_name(name: str) -> str:
    """'Carlsen, Magnus' -> 'Magnus Carlsen'."""
    if "," in name:
        last, first = [p.strip() for p in name.split(",", 1)]
        return f"{first} {last}".strip()
    return name.strip()


def name_key(name: str) -> str:
    """Loose key used to match PGN player names with FIDE names."""
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    parts = [p for p in re.split(r"[^a-z]+", name) if p]
    return " ".join(sorted(parts))


def player_slug(display_name: str, fide_id: str) -> str:
    return f"{slugify(display_name)}-{fide_id}"


# ---------------------------------------------------------------- games

CLOCK_RE = re.compile(r"\s*\{\s*\[%(?:clk|emt|eval)[^}]*\}")


def clean_pgn(pgn: str) -> str:
    pgn = CLOCK_RE.sub("", pgn)
    return pgn.strip() + "\n"


def game_id(headers: dict, movetext: str) -> str:
    basis = "|".join(headers.get(k, "") for k in ("Event", "Site", "Date", "Round", "White", "Black"))
    moves = re.sub(r"\s+", " ", CLOCK_RE.sub("", movetext)).strip()
    return hashlib.sha1((basis + "|" + moves).encode()).hexdigest()[:16]


# ---------------------------------------------------------------- json/state

def read_json(path: Path, default=None):
    if path.exists():
        return json.loads(path.read_text("utf-8"))
    return default


def write_json(path: Path, data, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    else:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf-8")


def load_state() -> dict:
    return read_json(STATE_FILE, {}) or {}


def save_state(state: dict) -> None:
    write_json(STATE_FILE, state)


# ---------------------------------------------------------------- http

def http_get(url: str, *, stream: bool = False, params=None, retries: int = 4, timeout: int = 120):
    import requests

    last = None
    for attempt in range(retries):
        try:
            r = requests.get(url, params=params, stream=stream, timeout=timeout,
                             headers={"User-Agent": USER_AGENT})
            if r.status_code == 404:
                return r
            if r.status_code in (429, 500, 502, 503, 504):
                raise RuntimeError(f"HTTP {r.status_code}")
            r.raise_for_status()
            return r
        except Exception as exc:  # noqa: BLE001
            last = exc
            wait = 5 * (attempt + 1)
            log(f"  retry {attempt + 1}/{retries} for {url}: {exc} (waiting {wait}s)")
            time.sleep(wait)
    raise RuntimeError(f"giving up on {url}: {last}")


def load_players() -> list[dict]:
    """All player profiles currently in the database, best rating first."""
    out = []
    for prof in PLAYERS.glob("*/profile.json"):
        p = read_json(prof)
        p["_slug"] = prof.parent.name
        out.append(p)
    out.sort(key=lambda p: (p.get("rank") or 10**9, -(p.get("standard_rating") or 0)))
    return out

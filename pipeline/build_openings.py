"""Build learning/openings/<family>/ from the lichess-org/chess-openings dataset (CC0).

For every opening family it writes:
  lines.json  - every named variation: ECO code, name, SAN moves, UCI moves, final position
  README.md   - the family overview (curated notes from learning/openings/_notes.json when present)

Usage: python build_openings.py /path/to/chess-openings   (folder holding a.tsv ... e.tsv)
"""
from __future__ import annotations

import csv
import sys
from collections import defaultdict
from pathlib import Path

import chess
import chess.pgn

from common import LEARNING, read_json, slugify, write_json

OPEN = LEARNING / "openings"


def parse_line(pgn: str):
    board = chess.Board()
    san, uci = [], []
    for tok in pgn.split():
        if tok.endswith(".") or tok[0].isdigit() and "." in tok:
            continue
        mv = board.parse_san(tok)
        san.append(board.san(mv))
        uci.append(mv.uci())
        board.push(mv)
    return san, uci, board.epd()


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "chess-openings")
    rows = []
    for name in "abcde":
        with open(src / f"{name}.tsv", encoding="utf-8") as fh:
            rows += list(csv.DictReader(fh, delimiter="\t"))
    notes = read_json(OPEN / "_notes.json", {}) or {}

    families = defaultdict(list)
    for r in rows:
        san, uci, epd = parse_line(r["pgn"])
        family = r["name"].split(":")[0].strip()
        variation = r["name"].split(":", 1)[1].strip() if ":" in r["name"] else "Main line"
        families[family].append({"eco": r["eco"], "name": r["name"], "variation": variation,
                                 "san": san, "uci": uci, "epd": epd, "plies": len(uci)})

    index = []
    for family, lines in sorted(families.items()):
        lines.sort(key=lambda l: (l["plies"], l["name"]))
        slug = slugify(family)
        folder = OPEN / slug
        write_json(folder / "lines.json", {"family": family, "source": "lichess-org/chess-openings (CC0)", "lines": lines})
        ecos = sorted({l["eco"] for l in lines})
        main_line = lines[0]
        note = notes.get(family, {})
        md = [f"# {family}", ""]
        md.append(f"**ECO:** {', '.join(ecos)}  ")
        md.append(f"**Starts with:** {format_moves(main_line['san'])}  ")
        md.append(f"**Named variations:** {len(lines)}")
        md.append("")
        if note:
            md += ["## The idea", "", note["idea"], ""]
            if note.get("plans"):
                md += ["## Plans and themes", ""] + [f"- {p}" for p in note["plans"]] + [""]
            if note.get("traps"):
                md += ["## Watch out for", ""] + [f"- {p}" for p in note["traps"]] + [""]
            if note.get("level"):
                md += [f"**Good for:** {note['level']}", ""]
        md += ["## Variations", "", "| ECO | Variation | Moves |", "|---|---|---|"]
        for l in lines:
            md.append(f"| {l['eco']} | {l['variation']} | {format_moves(l['san'])} |")
        md += ["", "## Games", "",
               "Top-player games in this opening are kept, encrypted, in `games/` "
               "(added automatically by `pipeline/build_learning_games.py`).", ""]
        (folder / "README.md").write_text("\n".join(md), "utf-8")
        (folder / "games").mkdir(exist_ok=True)
        keep = folder / "games" / ".gitkeep"
        if not keep.exists():
            keep.write_text("")
        index.append({"family": family, "slug": slug, "eco": ecos, "variations": len(lines),
                      "first_moves": main_line["san"], "curated": bool(note)})

    write_json(OPEN / "index.json", {"source": "lichess-org/chess-openings (CC0)", "families": index})
    print(f"{len(index)} opening families, {len(rows)} variations")


def format_moves(san):
    out = []
    for i, m in enumerate(san):
        out.append(f"{i // 2 + 1}. {m}" if i % 2 == 0 else m)
    return " ".join(out)


if __name__ == "__main__":
    main()

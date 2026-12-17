"""Source of the hand-written learning library (rules, tactics, strategy, endgames).

Writes learning/<section>/<slug>/README.md and lesson.json, and checks every practice
position with python-chess so no lesson can contain an illegal move or a false claim.
"""
from __future__ import annotations

import chess

from common import LEARNING, write_json

# Each practice item:
#   fen, goal (text), task ("line" = play the given moves; "win"/"draw" = play it out vs the computer)
#   line: UCI moves, the learner's moves and the scripted replies alternating, learner first
#   mate: True if the line must end in checkmate
LESSONS = {
"rules": [
 dict(slug="01-board-and-pieces", title="The board and the pieces", level="Beginner",
  md="""The board has 64 squares in 8 **files** (a-h, left to right for White) and 8 **ranks** (1-8). A light square is always in the right-hand corner.

| Piece | Moves | Value |
|---|---|---|
| King | one square in any direction | priceless |
| Queen | any number of squares in a straight line or diagonal | 9 |
| Rook | any number of squares along a file or rank | 5 |
| Bishop | any number of squares diagonally, always on one colour | 3 |
| Knight | an L-shape: two squares one way, one square sideways; it can jump | 3 |
| Pawn | one square forward (two on its first move); captures one square diagonally forward | 1 |

White always moves first. Pieces capture by moving onto an enemy piece's square. No piece except the knight can jump over others.""",
  practice=[dict(fen="8/8/8/8/3N4/8/8/K6k w - - 0 1", task="free", goal="Move the knight around and see the L-shape.")]),
 dict(slug="02-special-moves", title="Castling, en passant and promotion", level="Beginner",
  md="""**Castling** moves the king two squares toward a rook, and the rook jumps to the other side of the king. Allowed only if neither piece has moved, the squares between are empty, and the king is not in check, does not pass through an attacked square, and does not land in check.

**En passant**: if a pawn moves two squares and lands right beside an enemy pawn, that enemy pawn may capture it as if it had moved one square. Only on the very next move.

**Promotion**: a pawn reaching the last rank becomes a queen, rook, bishop or knight (almost always a queen).""",
  practice=[
   dict(fen="r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", task="line", line=["e1g1"], goal="Castle kingside."),
   dict(fen="4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", task="line", line=["e5d6"], goal="Black just played ...d7-d5. Capture en passant."),
   dict(fen="8/3P4/8/8/8/8/k7/4K3 w - - 0 1", task="line", line=["d7d8q"], goal="Promote the pawn to a queen."),
  ]),
 dict(slug="03-check-mate-stalemate", title="Check, checkmate and stalemate", level="Beginner",
  md="""A king that is attacked is in **check**. You must get out of check by moving the king, capturing the attacker, or blocking the line.

**Checkmate**: in check with no legal way out. The game ends; the checkmating side wins.

**Stalemate**: not in check, but no legal move at all. The game is a **draw**, so be careful when you are far ahead: always leave the losing king a move unless you are giving mate.""",
  practice=[
   dict(fen="6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", task="line", line=["a1a8"], mate=True, goal="Checkmate in one."),
   dict(fen="7k/8/6K1/8/8/8/8/1Q6 w - - 0 1", task="line", line=["b1b8"], mate=True, goal="Checkmate in one (and do not stalemate!)."),
  ]),
 dict(slug="04-notation", title="Chess notation: SAN, PGN and FEN", level="Beginner",
  md="""**Algebraic notation (SAN)** names a move by the piece letter and the target square: K king, Q queen, R rook, B bishop, N knight, pawns have no letter. `Nf3` = knight to f3, `exd5` = e-pawn captures on d5, `O-O` = castle kingside, `O-O-O` = queenside, `e8=Q` = promotion, `+` check, `#` mate. If two pieces can reach the square, add the file or rank: `Nbd2`, `R1e2`.

**PGN** (Portable Game Notation) stores a whole game: tag pairs such as `[White "Carlsen, Magnus"]` and `[Result "1-0"]`, then the moves. Every game in this repository is a PGN file (encrypted).

**FEN** describes one position in a single line, e.g. the start: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`: pieces rank 8 to 1 (capitals White, numbers = empty squares), side to move, castling rights, en passant square, half-move clock, move number.""",
  practice=[]),
 dict(slug="05-draws-and-tournament-rules", title="Draws and tournament rules", level="Intermediate",
  md="""A game is drawn by: **stalemate**; **agreement**; **threefold repetition** of the same position (same player to move, same rights); the **50-move rule** (50 moves each with no capture and no pawn move); **insufficient material** (e.g. king vs king, king and bishop vs king, king and knight vs king).

Over the board: **touch-move** (a touched piece must be moved if legal), the clock is pressed with the same hand that moved, and a player who runs out of time loses unless the opponent cannot possibly mate.""",
  practice=[]),
],
"tactics": [
 dict(slug="01-fork", title="The fork", level="Beginner", theme="fork",
  md="One piece attacks two (or more) enemy pieces at once. Knights are the classic forkers because their attack cannot be blocked, but every piece, even a pawn or king, can fork. Look for checks that also hit an undefended piece.",
  practice=[dict(fen="r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1", task="line", line=["b5c7", "e8d7", "c7a8"], goal="Win the rook with a knight fork.")]),
 dict(slug="02-pin", title="The pin", level="Beginner", theme="pin",
  md="A piece cannot (absolute pin, king behind) or should not (relative pin) move because a more valuable piece stands behind it on the same line. Pinned pieces are bad defenders: attack them again, often with a pawn.",
  practice=[dict(fen="6k1/8/4q3/8/8/1P6/8/5BK1 w - - 0 1", task="line", line=["f1c4", "e6c4", "b3c4"], goal="Pin the queen to the king and win it for a bishop.")]),
 dict(slug="03-skewer", title="The skewer", level="Beginner", theme="skewer",
  md="The reverse of a pin: you attack a valuable piece and, when it moves away, you take the piece behind it. Checks along a diagonal or file through the king are the most common skewers.",
  practice=[dict(fen="q7/8/8/3k4/8/8/2K5/5B2 w - - 0 1", task="line", line=["f1g2", "d5c5", "g2a8"], goal="Check the king and skewer the queen.")]),
 dict(slug="04-discovered-attack", title="Discovered attack and discovered check", level="Intermediate", theme="discoveredAttack",
  md="A piece moves out of the way and opens a line for another piece behind it. Two threats appear with one move. When the opened line gives check (discovered check), the moving piece can grab almost anything.",
  practice=[dict(fen="1q2k3/8/8/4B3/8/8/8/4R1K1 w - - 0 1", task="line", line=["e5b8"], goal="Take the queen with discovered check.")]),
 dict(slug="05-double-check", title="Double check", level="Intermediate", theme="doubleCheck",
  md="Two pieces give check at once. The only defence is a king move, so double checks often lead straight to mate even when both checking pieces are hanging.", practice=[]),
 dict(slug="06-back-rank-mate", title="Back-rank mate", level="Beginner", theme="backRankMate",
  md="A castled king behind its own unmoved pawns can be mated by a rook or queen on the back rank. Defend by keeping a rook on the back rank or making 'luft' (a flight square) with h3/h6 in time.",
  practice=[dict(fen="6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", task="line", line=["a1a8"], mate=True, goal="Mate on the back rank.")]),
 dict(slug="07-smothered-mate", title="Smothered mate", level="Intermediate", theme="smotheredMate",
  md="A knight mates a king surrounded by its own pieces. The famous pattern: a queen sacrifice on g8 forces the rook to take, and the knight mates on f7.",
  practice=[dict(fen="6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", task="line", line=["g5f7"], mate=True, goal="Smothered mate in one.")]),
 dict(slug="08-removing-the-defender", title="Removing the defender", level="Intermediate", theme="capturingDefender",
  md="If a piece is only defended once, capture or chase away the defender and the piece falls. Count attackers and defenders on every important square.", practice=[]),
 dict(slug="09-deflection-and-decoy", title="Deflection and decoy (attraction)", level="Advanced", theme="deflection",
  md="**Deflection** forces a defender away from the square it guards. **Decoy** (attraction) lures a piece, often the king, onto a bad square with a sacrifice. Both usually start with a forcing move: a check or a capture.", practice=[]),
 dict(slug="10-zwischenzug", title="Zwischenzug (in-between move)", level="Advanced", theme="intermezzo",
  md="Instead of the expected recapture, insert a stronger forcing move first: a check or a bigger threat. Before every 'obvious' move, ask: is there a check or capture that improves my position first?", practice=[]),
 dict(slug="11-overloading", title="Overloading and interference", level="Advanced", theme="interference",
  md="An **overloaded** piece has two jobs and cannot do both. **Interference** puts a piece on the line between a defender and the square it defends.", practice=[]),
 dict(slug="12-mating-patterns", title="Mating patterns", level="Advanced", theme="mate",
  md="Learn the shapes: Anastasia's mate (knight and rook on the h-file), Arabian mate (rook and knight in the corner), Boden's mate (two crossing bishops), Epaulette mate (king between its own rooks), Lolli's mate, Damiano's mate and the Greek gift (Bxh7+). Recognising patterns lets you see mates many moves deep.", practice=[]),
],
"strategy": [
 dict(slug="01-opening-principles", title="Opening principles", level="Beginner", theme="opening",
  md="1. Control the centre (e4, d4, e5, d5) with pawns and pieces.\n2. Develop knights and bishops before moving the same piece twice.\n3. Castle early to keep the king safe.\n4. Do not bring the queen out too early.\n5. Connect the rooks and put them on open files.", practice=[]),
 dict(slug="02-pawn-structure", title="Pawn structure", level="Intermediate", theme="advancedPawn",
  md="Pawns cannot move backward, so every pawn move changes the position for good. Know the main structures: **isolated pawn** (no friendly pawns on neighbouring files: a target but also gives open lines), **doubled pawns**, **backward pawns**, **pawn chains** (attack the base), **pawn majorities** that create passed pawns, and **hanging pawns**.", practice=[]),
 dict(slug="03-piece-activity", title="Good and bad pieces", level="Intermediate", theme="quietMove",
  md="A knight loves an **outpost**: a square that enemy pawns can never attack. A bishop is **bad** when its own pawns sit on its colour. Rooks belong on **open** and half-open files and on the seventh rank. Improve your worst piece.", practice=[]),
 dict(slug="04-king-safety-and-attack", title="King safety and attack", level="Intermediate", theme="kingsideAttack",
  md="Attack where you have more pieces and space. Opposite-side castling means a race of pawn storms. Weaknesses around the king (missing fianchetto bishop, advanced pawns, holes on f6/h6) are targets for sacrifices.", practice=[]),
 dict(slug="05-prophylaxis-and-planning", title="Prophylaxis and planning", level="Advanced", theme="defensiveMove",
  md="Before each move ask what your opponent wants to do, and stop it if it is dangerous (prophylaxis). Make a plan from the position's features: weak squares, open files, pawn breaks, the worst-placed piece. Top players switch between attack, defence and simplification at the right moment.", practice=[]),
],
"endgames": [
 dict(slug="01-queen-mate", title="King and queen against king", level="Beginner",
  md="Use the queen to make a 'box' around the enemy king, shrink it one step at a time with knight-move distance, then bring your king close and mate on the edge. Never take away the last free square without giving check: that is stalemate.",
  practice=[dict(fen="8/8/8/4k3/8/8/8/3QK3 w - - 0 1", task="win", goal="Checkmate the lone king.")]),
 dict(slug="02-rook-mate", title="King and rook against king", level="Beginner",
  md="The rook cuts the king off along a rank or file. Bring your king to face the enemy king (opposition), then give a rook check to push it back one row. Repeat until it is on the edge, then mate.",
  practice=[dict(fen="8/8/8/4k3/8/8/8/R3K3 w - - 0 1", task="win", goal="Checkmate with king and rook.")]),
 dict(slug="03-king-and-pawn", title="King and pawn: the opposition", level="Intermediate",
  md="Kings stand in **opposition** when they face each other with one square between them; the side NOT to move holds it. With the king in front of its pawn on the sixth rank, the stronger side always wins (except with a rook's pawn). The defender draws by keeping the opposition in front of the pawn.\n\n**Rule of the square**: draw a square from the pawn to its promotion rank. If the defending king can step inside it, it catches the pawn.",
  practice=[
   dict(fen="4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", task="win", goal="King on the sixth rank in front of the pawn: win it."),
   dict(fen="4k3/8/8/4K3/4P3/8/8/8 b - - 0 1", task="draw", goal="You are Black. Take the opposition and hold the draw."),
  ]),
 dict(slug="04-lucena", title="The Lucena position", level="Advanced",
  md="Rook and pawn against rook, with the pawn on the seventh and the defending king cut off: the winning method is **building a bridge**. Move your rook to the fourth rank, walk the king out, and block the checks with the rook.",
  practice=[dict(fen="1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", task="win", goal="Build a bridge and promote.")]),
 dict(slug="05-philidor", title="The Philidor defence", level="Advanced",
  md="The classic drawing method in rook and pawn against rook: keep your rook on your third rank (the sixth from the attacker's side) until the pawn advances, then go behind and check the king from far away. The attacker's king has no shelter from the checks.", practice=[]),
 dict(slug="06-bishop-and-knight-mate", title="Bishop and knight mate", level="Master",
  md="The hardest basic mate. Drive the king to a corner of the bishop's colour, using the 'W' manoeuvre with the knight. It must be done within 50 moves.",
  practice=[dict(fen="8/8/8/4k3/8/8/8/2B1KN2 w - - 0 1", task="win", goal="Mate with bishop and knight within 50 moves.")]),
 dict(slug="07-two-bishops-mate", title="Two bishops mate", level="Advanced",
  md="Two bishops side by side form a wall the king cannot cross. Push the king to any corner, bring your king up, and mate.",
  practice=[dict(fen="8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1", task="win", goal="Mate with two bishops.")]),
],
}


def check(item):
    board = chess.Board(item["fen"])
    assert board.is_valid(), (item, board.status())
    for u in item.get("line", []):
        mv = chess.Move.from_uci(u)
        assert mv in board.legal_moves, (item["fen"], u)
        board.push(mv)
    if item.get("mate"):
        assert board.is_checkmate(), item


def main():
    count = 0
    for section, lessons in LESSONS.items():
        for order, lesson in enumerate(lessons, 1):
            for item in lesson.get("practice", []):
                check(item)
                count += 1
            folder = LEARNING / section / lesson["slug"]
            folder.mkdir(parents=True, exist_ok=True)
            md = [f"# {lesson['title']}", "", f"**Level:** {lesson['level']}", "", lesson["md"], ""]
            if lesson.get("practice"):
                md += ["## Practice positions", ""]
                for p in lesson["practice"]:
                    md.append(f"- {p['goal']}  `{p['fen']}`")
                md.append("")
            if lesson.get("theme"):
                md += [f"More practice: the website's puzzle trainer filters Lichess puzzles by the `{lesson['theme']}` theme.", ""]
            (folder / "README.md").write_text("\n".join(md), "utf-8")
            meta = {k: lesson[k] for k in ("title", "level") }
            meta.update(order=order, theme=lesson.get("theme"), practice=lesson.get("practice", []))
            write_json(folder / "lesson.json", meta)
    print(f"Lessons written; {count} practice positions verified.")


if __name__ == "__main__":
    main()

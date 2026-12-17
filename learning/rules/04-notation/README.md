# Chess notation: SAN, PGN and FEN

**Level:** Beginner

**Algebraic notation (SAN)** names a move by the piece letter and the target square: K king, Q queen, R rook, B bishop, N knight, pawns have no letter. `Nf3` = knight to f3, `exd5` = e-pawn captures on d5, `O-O` = castle kingside, `O-O-O` = queenside, `e8=Q` = promotion, `+` check, `#` mate. If two pieces can reach the square, add the file or rank: `Nbd2`, `R1e2`.

**PGN** (Portable Game Notation) stores a whole game: tag pairs such as `[White "Carlsen, Magnus"]` and `[Result "1-0"]`, then the moves. Every game in this repository is a PGN file (encrypted).

**FEN** describes one position in a single line, e.g. the start: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`: pieces rank 8 to 1 (capitals White, numbers = empty squares), side to move, castling rights, en passant square, half-move clock, move number.

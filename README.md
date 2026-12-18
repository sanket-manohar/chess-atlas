<div align="center">

# ♞ Chess Atlas

**An open-source chess encyclopedia and training ground, built only from public data.**

Replay the games of the world's top players · play a computer that learned from them ·
solve puzzles that grow with you · learn every opening, tactic and endgame, from first move to master.

**[Open the website →](https://sanket-manohar.github.io/chess-atlas/)**

</div>

---

## What you can do

| Module | For beginners | For advanced players |
|---|---|---|
| **Play** | 8 computer levels starting at "Pawn" (~600), hints, take-backs, captured-piece counter | "Grandmaster" and "Atlas" levels that play from a book of top-player games and search deeply |
| **Puzzles** | Rated puzzles that start easy and adapt to you, 60+ themes (forks, pins, mate in 1…) | Puzzle Rush (3 minutes), Puzzle Streak, long combinations, zugzwang, under-promotion |
| **Train** | Board vision (find squares fast), checkmate drills | Opening trainer for every named line, **Guess the move** in real grandmaster games, endgames against full-strength defence |
| **Learn** | Rules, special moves, notation, first tactics, basic mates | Deflection, zwischenzug, mating patterns, Lucena, Philidor, bishop and knight mate |
| **Openings** | The 34 essential openings with ideas, plans and traps | All 3,865 named variations (149 families) with master games for each |
| **Players** | Search the top 1,000 FIDE players | Each player's games, results, favourite openings; replay with computer analysis |
| **Explorer** | See what masters play after each move | Move frequencies and scores from the whole game database |

Progress (XP, puzzle rating, solved lessons, personal bests) is saved in your browser. No account, no ads, no tracking.

## How the repository is organised

```
chess-atlas/
├── database/                     the game database
│   ├── players/<name>-<fide-id>/
│   │   ├── profile.json          public facts: name, federation, titles, rating, birth year, photo link + licence
│   │   └── games/<id>.pgn        one PGN file per game
│   ├── players-index.json        the current top list
│   └── provenance.csv            where every single game came from (source file, game link, licence, date)
├── learning/                     everything the training modes use
│   ├── openings/<family>/        README (idea, plans, traps), lines.json (every variation), games/ (master games)
│   ├── tactics/  strategy/       lessons with verified practice positions
│   ├── endgames/  rules/
│   └── puzzles/                  graded puzzle set + themes
├── site/                         the website (plain HTML/CSS/JS, no build step)
│   └── js/engine.js              the chess engine, written for this project
├── pipeline/                     Python scripts that collect and build everything
├── .github/workflows/            weekly data update + website deployment
└── DATA_SOURCES.md               every data source and its licence, in one place
```

## Where the data comes from

Everything is public and freely licensed. The full list with links is in **[DATA_SOURCES.md](DATA_SOURCES.md)**, and every game is traceable in [`database/provenance.csv`](database/provenance.csv).

- **Games:** the Lichess broadcast database (CC0, public domain): official tournaments relayed on Lichess.
- **Players:** the official FIDE rating list (name, federation, title, rating, birth year).
- **Photos:** Wikimedia Commons via Wikidata, only when freely licensed, always credited, linked (never copied).
- **Puzzles and opening names:** Lichess databases (CC0).
- **Lessons, engine, website:** original work in this repository.

If you are a rights holder and believe something here should not be, please open an issue and it will be removed promptly.

## Encryption (optional, currently off)

Games are stored as plain PGN files. The pipeline can encrypt them with AES-256-GCM instead: add a repository secret `CHESS_ATLAS_KEY` and pass it to the games steps of `.github/workflows/ingest.yml`; new games are then saved as `<id>.pgn.enc`, and the website build reads both kinds.

## How it updates

`Update database` runs every Monday (and on demand from the Actions tab):

1. refreshes the top 1,000 players (FIDE rating list, or the FIDE ratings recorded in broadcast games when ratings.fide.com cannot be reached),
2. looks up freely licensed photos on Wikidata / Wikimedia Commons,
3. reads new months of the Lichess broadcast database and stores each game of a tracked player in that player's folder (and records it in `provenance.csv`),
4. picks the best master games for each opening family,
5. rebuilds the puzzle set when needed,
6. commits and redeploys the website.

Each run adds the newest unprocessed months first, so the archive fills back toward 2020 week by week.

## Run it yourself

```bash
pip install -r pipeline/requirements.txt
python pipeline/build_lessons.py                 # lessons (positions are verified)
git clone --depth 1 https://github.com/lichess-org/chess-openings /tmp/co
python pipeline/build_openings.py /tmp/co        # opening library
python pipeline/build_site.py --allow-no-key     # site without games -> _site/
python -m http.server -d _site 8000
```

To collect games locally, run `fetch_players.py`, `fetch_games.py` and `build_site.py`.

## Contributing

Ideas, lessons, translations and bug fixes are welcome. Open an issue or a pull request. Lesson positions live in `pipeline/build_lessons.py` and are checked with python-chess, so a broken exercise cannot be merged unnoticed.

## Licence

Code and lessons: [MIT](LICENSE). Data keeps the licence of its source (see [DATA_SOURCES.md](DATA_SOURCES.md)). Bundled library: [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause).

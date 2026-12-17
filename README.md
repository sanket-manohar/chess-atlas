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
│   │   └── games/<id>.pgn.enc    one encrypted file per game
│   ├── players-index.json        the current top list
│   └── provenance.csv            where every single game came from (source file, game link, licence, date)
├── learning/                     everything the training modes use
│   ├── openings/<family>/        README (idea, plans, traps), lines.json (every variation), games/ (encrypted master games)
│   ├── tactics/  strategy/       lessons with verified practice positions
│   ├── endgames/  rules/
│   └── puzzles/                  graded puzzle set + themes
├── site/                         the website (plain HTML/CSS/JS, no build step)
│   └── js/engine.js              the chess engine, written for this project
├── pipeline/                     Python scripts that collect, encrypt and build everything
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

## Encryption

Game files in `database/` and `learning/openings/*/games/` are encrypted with **AES-256-GCM**. The key is stored only in this repository's **GitHub Actions secret** `CHESS_ATLAS_KEY`, never in the code. Anyone who downloads or clones the repository sees only ciphertext.

The deployment workflow decrypts the games while building the website, so the published site can show them. (A website must send a game to the browser to display it, so the games you can see on the site are, by nature, visible to its visitors.)

## How it updates

`Update database` runs every Monday (and on demand from the Actions tab):

1. refreshes the top 1,000 from the FIDE rating list,
2. looks up freely licensed photos on Wikidata / Wikimedia Commons,
3. reads new months of the Lichess broadcast database and stores each game of a tracked player, encrypted, in that player's folder (and records it in `provenance.csv`),
4. picks the best master games for each opening family,
5. rebuilds the puzzle set when needed,
6. commits and redeploys the website.

Each run adds the newest unprocessed months first, so the archive fills back toward 2020 week by week.

## First-time setup (repository owner)

1. **Settings → General → Danger Zone → Change visibility → Public.**
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Secrets and variables → Actions → New repository secret**: name `CHESS_ATLAS_KEY`, value: any long secret phrase (or 32 random bytes in base64). Keep a private copy: games encrypted with it can only be read with the same value.
4. **Actions → Update database → Run workflow.** The first run collects players, photos, puzzles and 6 months of games, then publishes the site.

## Run it yourself

```bash
pip install -r pipeline/requirements.txt
python pipeline/build_lessons.py                 # lessons (positions are verified)
git clone --depth 1 https://github.com/lichess-org/chess-openings /tmp/co
python pipeline/build_openings.py /tmp/co        # opening library
python pipeline/build_site.py --allow-no-key     # site without games -> _site/
python -m http.server -d _site 8000
```

To work with the games, set `CHESS_ATLAS_KEY` (32 random bytes, base64) in your environment and run `fetch_players.py`, `fetch_games.py` and `build_site.py`.

## Contributing

Ideas, lessons, translations and bug fixes are welcome. Open an issue or a pull request. Lesson positions live in `pipeline/build_lessons.py` and are checked with python-chess, so a broken exercise cannot be merged unnoticed.

## Licence

Code and lessons: [MIT](LICENSE). Data keeps the licence of its source (see [DATA_SOURCES.md](DATA_SOURCES.md)). Bundled library: [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause).

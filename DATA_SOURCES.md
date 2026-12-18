# Data sources

Every piece of data in Chess Atlas, where it came from, under which licence, and where it lives in this repository.
The per-game ledger is [`database/provenance.csv`](database/provenance.csv): one row per stored game file, with the
exact source file, the original game link, the licence and the date it was collected.

| Data | Source | Licence | Stored in | Collected by |
|---|---|---|---|---|
| Games of top players | [Lichess broadcast database](https://database.lichess.org/#broadcasts) (`lichess_db_broadcast_YYYY-MM.pgn.zst`) | CC0 1.0 (public domain) | `database/players/*/games/*.pgn`, ledger in `database/provenance.csv` | `pipeline/fetch_games.py` |
| Player list, ratings, titles | [FIDE standard rating list](https://ratings.fide.com/download_lists.phtml), or when unreachable the FIDE IDs, titles and ratings recorded in the Lichess broadcast games | Public facts only (CC0 for the broadcast data) | `database/players/*/profile.json`, `database/players-index.json` | `pipeline/fetch_players.py` |
| Wikidata item and Wikipedia link of a player | [Wikidata](https://www.wikidata.org) (FIDE ID property P1440) | CC0 1.0 | `profile.json` (`wikidata_id`, `wikipedia_url`) | `pipeline/fetch_photos.py` |
| Player photos | [Wikimedia Commons](https://commons.wikimedia.org) via Wikidata (P18) | Only CC BY, CC BY-SA, CC0 or public domain images; author and licence stored and displayed | Not copied: `profile.json` stores the link, author, licence and file page | `pipeline/fetch_photos.py` |
| Puzzles | [Lichess puzzle database](https://database.lichess.org/#puzzles) | CC0 1.0 | `learning/puzzles/` | `pipeline/fetch_puzzles.py` |
| Opening names, ECO codes, variations | [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) | CC0 1.0 | `learning/openings/*/lines.json` | `pipeline/build_openings.py` |
| Master games per opening | Selected from the games above | CC0 1.0 | `learning/openings/*/games/*.pgn` | `pipeline/build_learning_games.py` |
| Opening notes, lessons, practice positions | Written for this project | MIT | `learning/openings/_notes.json`, `learning/{rules,tactics,strategy,endgames}/`, `pipeline/build_lessons.py` | `pipeline/build_lessons.py` |
| Chess engine and website | Written for this project | MIT | `site/` | – |
| chess.js (move rules in the browser) | [jhlywa/chess.js](https://github.com/jhlywa/chess.js) 1.4.0 | BSD-2-Clause | `site/vendor/chess.js` (+ licence file) | – |
| Fonts | [Google Fonts](https://fonts.google.com): Fredoka, Nunito | SIL Open Font License | Loaded from Google Fonts | – |

## What is deliberately not collected

- No private data: no addresses, contact details, or anything FIDE or Wikidata does not already publish.
- No commercial game databases, no paid content, no copyrighted annotations or articles.
- No images that are not freely licensed.

## Removal requests

If you believe something here should not be published, open an issue in this repository. It will be removed, and the
pipeline will be changed so it is not collected again.

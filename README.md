# Football Stats

A single-file website of football player statistics. Filter 274 players by position and by the decades they played in, sort them by any of 13 statistics, open a player for the career timeline and the trophy cabinet, put any two players side by side, and guess a player from five clues.

**Open `index.html` in a browser.** The data, the styles and the code are all inside that one file, so it works offline and needs no server.

## What you can do

- **Filter** by position (attacker, midfielder, defender, goalkeeper), by the decade a player played in (1940s to 2020s, any combination), by country, and by a search on the name, the country or the clubs.
- **Sort** by matches, goals, assists, hat-tricks, scoring streak, tackles won, Ballons d'Or, individual awards, team trophies, clean sheets, longest goal, minutes or penalties. Click a column header or use the *Sort by* list; click again to flip the order.
- **Open a player** for every statistic, the share of matches played in each position, a year-by-year timeline of matches and goals, and the full trophy cabinet. The arrow keys move through the list.
- **Compare** any two players with a bar per statistic and a radar chart.
- **Quiz**: five clues, four names.
- The address bar always reflects the filters, the sort and the open player, so a link shows exactly what you were looking at.

The *How it works* page of the site explains the filters and defines every statistic.

## Statistics and sources

| Statistic | Source | Notes |
|---|---|---|
| Matches, goals | Wikipedia career tables and infoboxes | Club and country. Every competition for 264 players; for 10 players the infobox totals (league, sometimes with state leagues) plus the national team. |
| Assists, hat-tricks, scoring streak, tackles won, clean sheets, penalties, minutes | Transfermarkt match logs | Counted in the matches of the player's match list. The lists are complete for recent players and thin for older ones; the site marks a list that holds less than 60% of the career. |
| Positions | Transfermarkt match logs | The position recorded in each match. The tag on a row is the player's main position; a player also appears under any other line that took a quarter of their matches. |
| Ballon d'Or, individual awards, team trophies | Transfermarkt titles pages | Youth titles, second-tier titles and Olympic medals are left out. |
| Longest goal | Guinness World Records, ESPN, The18 | Three measured records, two reported distances, two estimates. Each card names the match and links the source. |
| Identifiers, birth dates, citizenships | Wikidata | |

Tackles were not recorded before 2018, so the figure covers the seasons from 2018 (or the first season with tackle data) and is not a career total.

## Rebuilding

The site is generated. `index.html` is built from `src/`, and `src/data/players.js` is built from the downloaded sources.

```
npm install                      # Playwright, used to fetch and to test
node tools/fetch-players.js data/src wiki    # Wikipedia articles and Wikidata facts
node tools/fetch-players.js data/src tm      # Transfermarkt match logs and titles
node tools/build-players.js data/src         # parse, check, write src/data/players.js
node tools/build.js                          # write index.html
node tools/smoke-test.js                     # open the page in a headless browser and check it
```

`build-players.js` prints everything that looks off (a career table that disagrees with the infobox, a position that differs from the list, a thin match list), so nothing is silently wrong. The raw downloads in `data/` are several hundred megabytes and are not kept in the repository.

## Layout

```
index.html              the site, generated
src/template.html       the page structure and the "How it works" text
src/style.css           the stylesheet
src/app.js              the application code
src/data/players.js     the player data, generated
tools/players-list.js   the list of players and their expected position
tools/fetch-players.js  downloads the sources
tools/build-players.js  parses and checks the sources
tools/records.js        the longest-goal records, entered by hand
tools/countries.js      country names to FIFA codes
tools/build.js          inlines everything into index.html
tools/smoke-test.js     the browser test
```

## Licence

The code is MIT licensed, © 2026 dimkadimon. See [LICENSE](LICENSE).

The data belongs to the sources it came from and is reused under their terms, with attribution: Wikipedia under CC BY-SA 4.0, Transfermarkt with attribution and a link to the player's profile, Wikidata under CC0.

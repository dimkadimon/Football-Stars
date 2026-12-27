# Football Stars

A single-file website of football player statistics. Rank 1,500 players by any of 13 statistics, filter them by position, decade and country, open a player for the career timeline and the trophy cabinet, put any two players side by side, and guess a player from five clues.

**Live site: <https://dimkadimon.github.io/Football-Stars/>**

**Or open `index.html` in a browser.** The data, the styles and the code are all inside that one file, so it works offline and needs no server.

## What you can do

- **Sort by** matches, goals, assists, hat-tricks, scoring streak, Ballons d'Or, individual awards, team trophies, clean sheets, minutes, penalties, penalty accuracy or market value. The page shows the top 25 of the chosen statistic and a podium for the three leaders; players with the same value share a rank. Any other player is one search away, or one click on *Random player*.
- **Filter** by position (attacker, midfielder, defender, goalkeeper), by the decades a player played in (1920s to 2020s, any combination), by country, and by a search on the name, the clubs or the country; a search lists everyone who ever played for a club, in the suggestions and in the ranking. Typing a country name — "Russia", "Portugal", "USA" — filters to that country instead of matching clubs with the letters in their name.
- **Open a player** for every statistic, the clubs and the national team on one time axis, the share of matches played in each position, a year-by-year chart of matches and goals, and the trophy cabinet — click a title to see the years it was won. The club the player is at now is marked with a NOW tag and named under the player's name. The arrow keys move through the ranking.
- **Compare** any two players with a bar per statistic and a radar chart.
- **Quiz**: five clues, four names, up to three points. The first clue is the position and the era; the others change from question to question (one club and the years there, a trophy and the year it was won, a season, the career numbers).
- **The 60 highest-ranked national teams** (FIFA ranking of 18 November 2026) each have at least their 20 most capped players of all time on the site — 1,227 in all, because players tied with the 20th place are included too.
- The address bar always reflects the filters, the ranking and the open player, so a link shows exactly what you were looking at.

The *How it works* page of the site explains the filters, defines every statistic and says what is complete and what is not.

## Statistics and sources

| Statistic | Source | Notes |
|---|---|---|
| Matches, goals | Wikipedia career tables and infoboxes | Club and country. Every competition for 1,080 players; for 393 the infobox totals (league, sometimes with state leagues) plus the national team, because the article has no complete career table; for 13 the article gives no club appearances at all, so the national team alone is counted. |
| Year-by-year matches and goals | Wikipedia | Shown for 941 players: club and country by year for 848, club seasons only for 93. Left out when the article's season rows do not add up to the total, so the chart never contradicts the card. |
| Assists, hat-tricks, scoring streak, clean sheets, penalties, minutes | Transfermarkt match logs | Counted in the matches of the player's match list. The lists are complete for recent players and thin for older ones; the card says how much of the career the list holds. |
| Positions | Transfermarkt match logs | The position recorded in each match. Every player is filed under one position — the one they are known for — and the card shows the split between the detailed positions. |
| Ballon d'Or, individual awards, top-scorer awards, team trophies | Transfermarkt titles pages | Youth titles, second-tier titles and Olympic medals are left out. Each title lists the years it was won. |
| Market value | Transfermarkt | The figure on the player's profile on the day the data was downloaded, with the date it was last set. A snapshot, not a history; players the site lists without a value (most retired players) are left out. |
| Identifiers, birth dates, citizenships | Wikidata | |

## Rebuilding

The site is generated. `index.html` is built from `src/`, and `src/data/players.js` is built from the downloaded sources.

```
npm install                                  # Playwright, used to fetch and to test
node tools/fetch-players.js data/src wiki    # Wikipedia articles and Wikidata facts
node tools/fetch-players.js data/src tm      # Transfermarkt match logs and titles
node tools/build-players.js data/src         # parse, check, write src/data/players.js
node tools/build.js                          # write index.html
npm test                                     # open the page in a headless browser and check it
```

`build-players.js` prints everything that looks off (a career table that disagrees with the infobox, a position that differs from the match list, a thin match list, a country it does not recognise), so nothing is silently wrong. The raw downloads in `data/` are several hundred megabytes and are not kept in the repository.

## Layout

```
index.html              the site, generated
src/template.html       the page structure and the "How it works" text
src/style.css           the stylesheet
src/app.js              the application code
src/flags.js            the national flags, drawn as inline SVG
src/data/players.js     the player data, generated
tools/players-list.js   the list of players and their expected position
tools/fetch-players.js  downloads the sources
tools/build-players.js  parses and checks the sources
tools/countries.js      country names to FIFA codes
tools/build.js          inlines everything into index.html
tools/smoke-test.js     the browser test
```
## Automatic monthly updates

A GitHub Actions workflow (`.github/workflows/monthly-refresh.yml`) re-downloads the Wikipedia and Wikidata sources on the 2nd of each month, rebuilds the data and the page, regenerates the links into Football Teams, runs the smoke test, and commits only if something changed. Transfermarkt match logs, titles and market values are reused from cache on scheduled runs; tick "Refresh Transfermarkt data" when running the workflow manually to fetch them fresh (if that fails, the previous data is restored).


## Licence

The code is MIT licensed, © 2026 dimkadimon. See [LICENSE](LICENSE).

The data belongs to the sources it came from and is reused under their terms, with attribution: Wikipedia under CC BY-SA 4.0, Transfermarkt with attribution and a link to the player's profile, Wikidata under CC0.

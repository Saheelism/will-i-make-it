# Will I make it?

**A game about changing trains: [play it here](https://saheelism.github.io/will-i-make-it/)** (English and German, two minutes, works on a phone)

Your train is late. Do you still catch the next one? Every round is a change of trains that really happened in Germany. You decide with the same information as a prediction model, then you see what happened, and who was right.

[What the data shows](https://saheelism.github.io/will-i-make-it/data.html): one change in seven fails, and with two minutes too few on paper most people still catch the train.

![A round of the game on a phone, before and after the answer](docs/game.png)

## Results

Tested on 354,552 changes from October and November 2026, which the model had never seen:

| Method | Right | Brier score (lower is better) |
|---|---|---|
| **This model** | **91.9%** | **0.063** |
| Rule of thumb: is there enough time if the delay stays the same? | 89.2% | 0.108 |
| Trust the timetable | 85.0% | 0.150 |

The stated chances are reliable: changes given about 75% worked in 77% of cases. The data is updated every month, so the numbers on the website can be newer than this table.

## How it works

1. **Collect.** A monthly job downloads the last 13 complete months of train records, about 93 million stops at all stations.
2. **Clean, in SQL** ([`clean.sql`](pipeline/clean.sql)). Two traps in the source are handled: ride numbers repeat every day, and hours in which the collector was down look perfectly punctual.
3. **Find changes, in SQL** ([`connections.sql`](pipeline/connections.sql)). A fixed random sample of arriving trains is paired with a train that leaves 3 to 25 minutes later to another place, about 2.1 million pairs.
4. **Predict, in Python** ([`run.py`](pipeline/run.py)). Gradient boosting (scikit-learn) uses only what a passenger could know: timetable, delay at the previous stop, hour, weekday, kind of trains, usual delays at the station.
5. **Test.** The last two months are kept apart. The game's rounds come only from them, and are chosen by predicted chance, never by the result, so the match is fair.
6. **Publish.** GitHub Actions runs the unit tests, plays the whole game in Chrome in eight combinations of language and screen size, and only then puts the site online.

Built with DuckDB, pandas, scikit-learn, TypeScript and Vite. No server, no accounts, no cookies, no tracking.

## For Power BI or Excel

[`data/connections_for_powerbi.csv`](data/connections_for_powerbi.csv) has one row per month, station, kind of trains and minutes to spare, with the number of changes and how many worked. Share of successful changes = sum of `made` / sum of `connections`.

## Limits

- The walk between trains is an assumption: 5 minutes at the 30 busiest stations, 3 minutes elsewhere.
- A train without any report counts as on time, as in the source, so real delays can be slightly higher.
- Changes are possible pairs of trains, not journeys people really made. S-Bahn trains are left out.
- Weather and roadworks are not in the model.

## Run it yourself

```bash
npm ci && npm test && npm run dev            # the game
pip install -r pipeline/requirements.txt     # the data, several GB of downloads
python pipeline/download.py raw && python pipeline/run.py raw/monthly_processed_data data
```

## Sources and credits

Train data: Deutsche Bahn, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), collected by [piebro/deutsche-bahn-data](https://github.com/piebro/deutsche-bahn-data); cleaned, sampled and combined here. Typeface: Archivo (OFL). Code: MIT.

A student project by Saheel Khirodkar (M.Sc. Transportation Systems, TU Munich), built with the help of an AI assistant (Claude). Not connected with Deutsche Bahn.

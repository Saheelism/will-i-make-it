# Will I make it?

**Will you catch your connecting train? 100 little travellers try it for you: [open the tool](https://saheelism.github.io/will-i-make-it/)**
(Germany, all stations, English and German, free, no account)

<img src="docs/tool.gif" alt="100 travellers change trains at München Hbf; most board the yellow train, some are left on the platform" width="300">

Pick your station and your two trains, set the minutes between them, and watch how many of 100 travellers make it. The chances come from a year of real German train records.

It answers the questions people have about a change of trains:

- **Booking:** is 8 minutes enough here, and how many would be sensible?
- **On the train:** I'm 9 minutes late and arrive in 20. Stay seated or run?
- **If it goes wrong:** how long is the usual gap until the next train of that line?
- **Commuting:** save a change, open it later with one tap, also without internet. How many do I miss in a month?

**For planners:** [which connections are missed most](https://saheelism.github.io/will-i-make-it/planner.html). About 19,000 regular connections, line by line: how often each was missed, how long people then waited, and what one to five more minutes would change, either in the timetable or by letting the train wait. The table can be downloaded for Excel or Power BI.

There is a small daily game too: ten changes that really happened, and a prediction model to beat. And a page about [what the data shows](https://saheelism.github.io/will-i-make-it/data.html).

## What is different from similar tools

[Bahn-Vorhersage](https://bahnvorhersage.de) already rates whole journeys by the chance of catching each connection, and it does that well. This project looks at the single change of trains instead:

- it works while you sit in a late train, with the delay you have right now,
- it shows how sure the answer is, tested on months the tool had not seen,
- it works offline for saved changes and sends nothing anywhere,
- it has a view for the other side: planners who decide whether a train should wait.

## Can you trust the number?

Tested on 200,000 real changes from October and November 2026, using only records from the ten months before:

| | Right | Brier score (lower is better) |
|---|---|---|
| **On the train, current delay known** | **90.7%** | **0.071** |
| **Planning ahead** | **84.8%** | **0.116** |
| Always answering "it works" | 79.3% | 0.207 |

When the tool said about 75 of 100 while planning, it was 80 in reality; at 94 it was 95. It is slightly careful rather than too hopeful. It is not live information.

## How it works

1. **Collect.** A monthly GitHub Actions job downloads up to 13 complete months of train records from all stations.
2. **Clean, in SQL with DuckDB** ([`clean.sql`](pipeline/clean.sql)). Ride numbers repeat every day, and hours in which the collector was down look perfectly punctual. Both are handled.
3. **Delay profiles** ([`profiles.sql`](pipeline/profiles.sql), [`profiles.py`](pipeline/profiles.py)). For about 5,150 stations and all their lines: how late trains arrive and leave and how often they are cancelled. Lines with few trains lean towards the average of their kind. Another table says how a delay develops during the journey.
4. **Combine, in the browser** ([`odds.ts`](src/odds.ts)). The chance that the second train leaves after you have reached its platform, summed over all delays of both trains. Two numbers learned from earlier months correct for late trains often meeting late trains.
5. **Regular connections** ([`planner.sql`](pipeline/planner.sql), [`planner.py`](pipeline/planner.py)). Every arrival at the 500 busiest stations is matched with the first onward train of each line within 15 minutes. For each pair of lines the pipeline counts missed and cancelled cases and repeats the count with one to five minutes more. A small made-up timetable with known answers tests it.
6. **Check.** The browser calculation is compared with the Python one, and a visitor's whole path is tested in Chrome in eight combinations of language and screen size before anything goes online.

The daily game has its own opponent, a gradient boosting model (scikit-learn, [`run.py`](pipeline/run.py)). It is right in 92% of 354,552 unseen changes; a rule of thumb reaches 89.2%.

Built with SQL, Python, TypeScript and Vite. It runs on GitHub Pages: no server, no paid services, no cookies, no tracking. Saved changes stay on your device.

## For Power BI or Excel

[`data/connections_for_powerbi.csv`](data/connections_for_powerbi.csv) has one row per month, station, kind of trains and minutes to spare. Share of successful changes = sum of `made` / sum of `connections`.

[`data/regular_connections.csv`](data/regular_connections.csv) has one row per regular connection, with the results for zero to five extra minutes.

## Limits

- The walking time is a guess (5 minutes at big stations, 3 elsewhere, 2 more between S-Bahn and other trains at divided stations). You can set your own.
- A train without any report counts as on time, as in the source, so real delays can be slightly higher.
- The records are from before the newest timetable change. Lines and gaps can differ.
- Weather and roadworks are not included.
- Planner page: nobody publishes how many people change where, so every connection counts the same. Waiting can pass a delay on to later stops, which is not calculated.

## Run it yourself

```bash
npm ci && npm test && npm run dev            # the website
pip install -r pipeline/requirements.txt     # the data, several GB of downloads
python pipeline/download.py raw && python pipeline/run.py raw/monthly_processed_data data
```

## Sources and credits

Train data: Deutsche Bahn, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), collected by [piebro/deutsche-bahn-data](https://github.com/piebro/deutsche-bahn-data); cleaned, summarised and combined here. Typeface: Archivo (OFL). Code: MIT.

A student project by Saheel Khirodkar (M.Sc. Transportation Systems, TU Munich), built with the help of an AI assistant (Claude). Not connected with Deutsche Bahn.

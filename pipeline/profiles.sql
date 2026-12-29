-- Building blocks for the tool: how late trains usually are, for every station and line. S-Bahn included.
-- Delays are counted in classes; the numbers are added up over the months in Python.
CREATE OR REPLACE MACRO delay_class(d) AS CASE WHEN d <= 0 THEN 0 WHEN d <= 5 THEN d WHEN d <= 7 THEN 6 WHEN d <= 10 THEN 7
  WHEN d <= 15 THEN 8 WHEN d <= 20 THEN 9 WHEN d <= 30 THEN 10 WHEN d <= 60 THEN 11 ELSE 12 END;
CREATE OR REPLACE MACRO late_class(d) AS CASE WHEN d <= 0 THEN 0 WHEN d <= 2 THEN 1 WHEN d <= 5 THEN 2 WHEN d <= 10 THEN 3
  WHEN d <= 15 THEN 4 WHEN d <= 25 THEN 5 WHEN d <= 45 THEN 6 ELSE 7 END;
CREATE OR REPLACE MACRO ahead_class(m) AS CASE WHEN m <= 10 THEN 0 WHEN m <= 20 THEN 1 WHEN m <= 40 THEN 2 WHEN m <= 80 THEN 3 ELSE 4 END;

CREATE OR REPLACE VIEW named AS SELECT * FROM all_stops
WHERE date_trunc('hour', COALESCE(arr_plan, dep_plan)) NOT IN (SELECT hour FROM bad_hours);

CREATE OR REPLACE TABLE dep_profile AS
SELECT eva, station, kind, name, CASE WHEN dep_x THEN -1 ELSE delay_class(date_diff('minute', dep_plan, dep_real)) END AS class, count(*) AS n
FROM named WHERE dep_plan IS NOT NULL GROUP BY ALL;
CREATE OR REPLACE TABLE arr_profile AS
SELECT eva, station, kind, name, CASE WHEN arr_x THEN -1 ELSE delay_class(date_diff('minute', arr_plan, arr_real)) END AS class, count(*) AS n
FROM named WHERE arr_plan IS NOT NULL GROUP BY ALL;

-- How a delay develops: late by x at some earlier stop, y minutes of planned travel later at the arrival.
CREATE OR REPLACE TABLE development AS
WITH pairs AS (
  SELECT a.kind, date_diff('minute', e.dep_plan, a.arr_plan) AS ahead, date_diff('minute', e.dep_plan, e.dep_real) AS late,
         date_diff('minute', a.arr_plan, a.arr_real) AS arrived, a.arr_x
  FROM named a JOIN named e ON e.ride = a.ride AND e.num = a.num - 1 - (hash(a.id) % 12)::INTEGER   -- one random earlier stop
  WHERE a.arr_plan IS NOT NULL AND e.dep_plan IS NOT NULL AND NOT e.dep_x
)
SELECT kind, ahead_class(ahead) AS ahead, late_class(late) AS late, CASE WHEN arr_x THEN NULL ELSE LEAST(40, GREATEST(-20, arrived - GREATEST(late, 0))) END AS change, count(*) AS n
FROM pairs WHERE ahead BETWEEN 1 AND 180 GROUP BY ALL;

-- Usual gap between two trains of the same line to the same place, by day.
CREATE OR REPLACE TABLE gaps AS
WITH g AS (
  SELECT eva, name, dest, date_diff('minute', lag(dep_plan) OVER (PARTITION BY eva, name, dest, dep_plan::DATE ORDER BY dep_plan), dep_plan) AS gap
  FROM named WHERE dep_plan IS NOT NULL AND dest IS NOT NULL AND extract('hour' FROM dep_plan) BETWEEN 6 AND 21
)
SELECT eva, name, dest, count(*) AS n, median(gap) FILTER (gap > 1) AS gap FROM g GROUP BY ALL;

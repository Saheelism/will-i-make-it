-- Regular connections for timetable planners: the same line to the same line, same station, same minutes in between.
-- Needs clean.sql and a table walk_of(station, main, walk): main is the station number the tool uses, walk with its walking time.
-- Each step is stored as its own table: as one long query the database picks a plan that takes hours.
CREATE OR REPLACE TEMP TABLE arr AS (
  SELECT s.id, s.ride, s.eva, s.name, s.dest, s.arr_plan, s.arr_real, s.arr_x, p.eva AS prev_eva, p.station AS prev, n.eva AS next_eva, w.main, w.walk,
         unnest([0, 1]) + epoch(s.arr_plan)::BIGINT // 1800 AS half_hour       -- compare only trains of the same or the next half hour
  FROM stops s JOIN walk_of w ON w.station = s.station JOIN stops p ON p.ride = s.ride AND p.num = s.num - 1 LEFT JOIN stops n ON n.ride = s.ride AND n.num = s.num + 1
  WHERE s.arr_plan IS NOT NULL AND date_trunc('hour', s.arr_plan) NOT IN (SELECT hour FROM bad_hours)
);
CREATE OR REPLACE TEMP TABLE dep AS (
  SELECT s.ride, s.eva, s.name, s.dest, s.dep_plan, s.dep_real, s.dep_x, n.eva AS next_eva, epoch(s.dep_plan)::BIGINT // 1800 AS half_hour
  FROM stops s JOIN walk_of w ON w.station = s.station JOIN stops n ON n.ride = s.ride AND n.num = s.num + 1
  WHERE s.dep_plan IS NOT NULL AND s.dest IS NOT NULL AND date_trunc('hour', s.dep_plan) NOT IN (SELECT hour FROM bad_hours)
);
CREATE OR REPLACE TEMP TABLE pairs AS (
  SELECT a.id, a.eva, a.main, a.name AS a, a.prev, a.arr_real, a.arr_x, a.walk, d.name AS d, d.next_eva, d.dest, d.dep_plan, d.dep_real, d.dep_x,
         date_diff('minute', a.arr_plan, d.dep_plan) AS change_min
  FROM arr a JOIN dep d ON d.eva = a.eva AND d.half_hour = a.half_hour AND d.ride <> a.ride AND d.dep_plan BETWEEN a.arr_plan + INTERVAL 3 MINUTE AND a.arr_plan + INTERVAL 15 MINUTE
  WHERE date_diff('minute', a.arr_plan, d.dep_plan) >= a.walk
    AND d.next_eva <> a.prev_eva AND d.next_eva IS DISTINCT FROM a.next_eva       -- neither straight back nor the way the first train goes anyway
    AND d.dest IS DISTINCT FROM a.dest AND d.dest <> a.prev
  QUALIFY row_number() OVER (PARTITION BY a.id, d.name, d.next_eva ORDER BY d.dep_plan) = 1   -- only the first train of each line
);
CREATE OR REPLACE TEMP TABLE judged AS (
  -- minutes the next train would have to leave after its planned time; NULL when a train did not run
  SELECT *, CASE WHEN NOT arr_x AND NOT dep_x THEN date_diff('minute', dep_plan, arr_real) + walk END AS needs,
         date_diff('minute', dep_plan, dep_real) AS left_late, arr_real + to_minutes(walk) AS ready
  FROM pairs
);
CREATE OR REPLACE TEMP TABLE missed AS (
  SELECT j.id, j.d, j.next_eva, LEAST(120, date_diff('minute', j.dep_plan, r.dep_real)) AS lost
  FROM (SELECT * FROM judged WHERE NOT arr_x AND (dep_x OR needs > left_late)) j
  ASOF JOIN (SELECT eva, name, next_eva, dep_real FROM dep WHERE NOT dep_x) r
    ON r.eva = j.eva AND r.name = j.d AND r.next_eva = j.next_eva AND j.ready <= r.dep_real
);
CREATE OR REPLACE TABLE regular AS
SELECT j.main AS eva, j.a, j.prev, j.d, j.next_eva, mode(j.dest) AS dest, j.change_min, count(*) AS n,
       count(*) FILTER (j.arr_x) AS arr_x, count(*) FILTER (j.dep_x AND NOT j.arr_x) AS dep_x,
       count(*) FILTER (j.needs <= j.left_late) AS m0, count(*) FILTER (j.needs <= GREATEST(j.left_late, 1)) AS m1,
       count(*) FILTER (j.needs <= GREATEST(j.left_late, 2)) AS m2, count(*) FILTER (j.needs <= GREATEST(j.left_late, 3)) AS m3,
       count(*) FILTER (j.needs <= GREATEST(j.left_late, 4)) AS m4, count(*) FILTER (j.needs <= GREATEST(j.left_late, 5)) AS m5,
       COALESCE(sum(m.lost), 0) AS lost, count(m.lost) AS lost_n
FROM judged j LEFT JOIN missed m ON m.id = j.id AND m.d = j.d AND m.next_eva = j.next_eva
GROUP BY j.main, j.a, j.prev, j.d, j.next_eva, j.change_min;

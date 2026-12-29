-- One row per possible change of trains. What is known at the moment of the question:
-- the timetable, and how late the arriving train left its previous stop.
CREATE OR REPLACE TABLE walk AS              -- minutes needed to change platforms (assumption, see README)
SELECT eva, CASE WHEN row_number() OVER (ORDER BY count(*) DESC) <= 30 THEN 5 ELSE 3 END AS walk_min,
       count(*) AS trains
FROM stops GROUP BY eva;

CREATE OR REPLACE TABLE connections AS
WITH arr AS (
  SELECT s.*, p.station AS prev_station, p.eva AS prev_eva, p.dep_plan AS prev_dep,
         date_diff('minute', p.dep_plan, p.dep_real) AS late_prev
  FROM stops s JOIN stops p ON p.ride = s.ride AND p.num = s.num - 1
  WHERE s.arr_plan IS NOT NULL AND p.dep_plan IS NOT NULL AND NOT p.dep_x
    AND date_diff('minute', p.dep_plan, s.arr_plan) BETWEEN 3 AND 120
), n AS (SELECT count(*) AS n FROM arr
), sampled AS (   -- a fixed pseudo-random sample keeps the free build machine within its memory
  SELECT arr.*, unnest([0, 1]) + epoch(arr_plan)::BIGINT // 1800 AS half_hour
  FROM arr, n WHERE hash(arr.id) % 1000000 < 1000000.0 * getvariable('sample') / n.n
), dep AS (SELECT *, epoch(dep_plan)::BIGINT // 1800 AS half_hour FROM stops WHERE dep_plan IS NOT NULL AND dest IS NOT NULL), pairs AS (
  SELECT a.id AS a_id, d.id AS d_id, a.eva, a.station, a.prev_station, a.prev_dep, a.late_prev,
         a.kind AS a_kind, a.name AS a_name, d.kind AS d_kind, d.name AS d_name, a.type AS a_type, a.number AS a_number, a.line AS a_line, a.arr_plan, a.arr_real, a.arr_x,
         d.type AS d_type, d.number AS d_number, d.line AS d_line, d.dest AS d_dest,
         d.dep_plan, d.dep_real, d.dep_x, w.walk_min, w.trains,
         date_diff('minute', a.prev_dep, a.arr_plan) AS leg_min,
         date_diff('minute', a.arr_plan, d.dep_plan) AS change_min
  FROM sampled a
  JOIN dep d ON d.eva = a.eva AND d.half_hour = a.half_hour AND d.ride <> a.ride
    AND d.dep_plan BETWEEN a.arr_plan + INTERVAL 3 MINUTE AND a.arr_plan + INTERVAL 25 MINUTE
  JOIN walk w ON w.eva = a.eva
  WHERE date_diff('minute', a.arr_plan, d.dep_plan) >= w.walk_min
    AND d.dest IS DISTINCT FROM a.dest AND d.dest <> a.prev_station AND d.dest <> a.station
    AND date_trunc('hour', a.arr_plan) NOT IN (SELECT hour FROM bad_hours)
    AND date_trunc('hour', d.dep_plan) NOT IN (SELECT hour FROM bad_hours)
    -- nobody changes to a train that goes straight back
    AND NOT EXISTS (SELECT 1 FROM stops n WHERE n.ride = d.ride AND n.num = d.num + 1 AND n.eva = a.prev_eva)
)
SELECT *, NOT arr_x AND NOT dep_x
          AND date_diff('minute', arr_real, dep_real) >= walk_min AS made,
       CASE WHEN arr_x THEN 'arrival cancelled' WHEN dep_x THEN 'departure cancelled'
            WHEN date_diff('minute', arr_real, dep_real) >= walk_min THEN 'made' ELSE 'missed' END AS outcome
FROM pairs
-- one fixed pseudo-random onward train per arrival, so busy stations do not dominate
QUALIFY row_number() OVER (PARTITION BY a_id ORDER BY hash(a_id || d_id)) = 1;

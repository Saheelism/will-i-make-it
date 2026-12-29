-- One row per train stop, cleaned. Input view: raw (monthly files of piebro/deutsche-bahn-data).
-- Rows that only exist in the change data have no reliable plan, so they are left out.
CREATE OR REPLACE TABLE all_stops AS
WITH typed AS (
  SELECT id, eva, station_name AS station, 
         regexp_extract(id, '^(.*)-\d+$', 1) AS ride,   -- keeps the date: train_line_ride_id alone repeats every day
         CAST(train_line_station_num AS INTEGER) AS num,
         train_type AS type, train_number AS number, line_number AS line, final_destination_station AS dest,
         arrival_planned_time AS arr_plan, departure_planned_time AS dep_plan,
         COALESCE(arrival_change_time, arrival_planned_time) AS arr_real,
         COALESCE(departure_change_time, departure_planned_time) AS dep_real,
         COALESCE(arrival_is_canceled, FALSE) AS arr_x,
         COALESCE(departure_is_canceled, FALSE) AS dep_x
  FROM raw
  WHERE COALESCE(has_plan_record, TRUE) AND NOT COALESCE(is_additional_stop, FALSE)
    AND NOT COALESCE(is_replacement_train, FALSE)
    AND train_type IS NOT NULL AND train_type NOT IN ('U', 'Bus', 'BUS', 'STR', 'SEV')
)
SELECT *, CASE WHEN type = 'S' THEN 'S' WHEN type IN ('ICE','IC','EC','ECE','NJ','FLX','TGV','RJ','RJX','EN','D','ES','EST','EUR','THA','WB') THEN 'L' ELSE 'R' END AS kind,
       CASE WHEN type = 'S' THEN 'S' || COALESCE(regexp_replace(line, '^S ?', ''), '')          -- the name on the display: S8, RE6, ICE
            WHEN type IN ('ICE','IC','EC','ECE','NJ','FLX','TGV','RJ','RJX','EN','D','ES','EST','EUR','THA','WB') OR line IS NULL OR line = '' THEN type
            WHEN regexp_matches(line, '^[A-Za-z]') THEN replace(line, ' ', '') ELSE type || line END AS name
FROM typed
WHERE COALESCE(date_diff('minute', arr_plan, arr_real), 0) BETWEEN -10 AND 600
  AND COALESCE(date_diff('minute', dep_plan, dep_real), 0) BETWEEN -10 AND 600
QUALIFY row_number() OVER (PARTITION BY id ORDER BY COALESCE(dep_real, arr_real) DESC) = 1;

CREATE OR REPLACE VIEW stops AS SELECT * FROM all_stops WHERE type <> 'S';   -- the game and the model use trains without S-Bahn

-- The dataset fills a missing real time with the planned time. When the collector was down, a whole hour
-- therefore looks perfectly punctual. Such hours (or hours with far too few trains) are not used.
CREATE OR REPLACE TABLE bad_hours AS
WITH h AS (
  SELECT date_trunc('hour', COALESCE(arr_plan, dep_plan)) AS hour, count(*) AS n,
         avg(CASE WHEN arr_real IS DISTINCT FROM arr_plan OR dep_real IS DISTINCT FROM dep_plan
                        OR arr_x OR dep_x THEN 1 ELSE 0 END) AS moved
  FROM stops GROUP BY 1
), m AS (SELECT extract('hour' FROM hour) AS hod, median(n) AS typical FROM h GROUP BY 1)
SELECT h.hour FROM h JOIN m ON m.hod = extract('hour' FROM h.hour)
WHERE (h.n >= 50 AND h.moved < 0.10) OR h.n < 0.3 * m.typical;

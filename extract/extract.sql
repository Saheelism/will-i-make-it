-- Step 1: one row per planned stop of the three lines, for one month.
-- Input view "raw": monthly file of piebro/deutsche-bahn-data (CC BY 4.0, Deutsche Bahn).
CREATE OR REPLACE TABLE typed AS
SELECT id, regexp_extract(id, '^(.*)-\d+$', 1) AS ride,       -- train_line_ride_id repeats every day, this one does not
       CAST(train_line_station_num AS INTEGER) AS num,
       eva, station_name AS station, train_type AS type, train_number AS train_no,
       replace(line_number, ' ', '') AS line, final_destination_station AS destination,
       arrival_planned_time AS arr_plan, departure_planned_time AS dep_plan,
       COALESCE(arrival_change_time, arrival_planned_time) AS arr_real,
       COALESCE(departure_change_time, departure_planned_time) AS dep_real,
       COALESCE(arrival_is_canceled, FALSE) AS arr_cancelled,
       COALESCE(departure_is_canceled, FALSE) AS dep_cancelled
FROM raw
WHERE COALESCE(has_plan_record, TRUE) AND NOT COALESCE(is_additional_stop, FALSE)
  AND NOT COALESCE(is_replacement_train, FALSE)
  AND train_type NOT IN ('S', 'U', 'Bus', 'BUS', 'STR', 'SEV')
QUALIFY row_number() OVER (PARTITION BY id ORDER BY COALESCE(departure_change_time, arrival_change_time) DESC) = 1;

-- When the collector was down, missing real times are filled with planned times and the hour looks perfect.
CREATE OR REPLACE TABLE bad_hours AS
WITH h AS (
  SELECT date_trunc('hour', COALESCE(arr_plan, dep_plan)) AS hour, count(*) AS stops,
         avg(CASE WHEN arr_real IS DISTINCT FROM arr_plan OR dep_real IS DISTINCT FROM dep_plan
                       OR arr_cancelled OR dep_cancelled THEN 1 ELSE 0 END) AS moved
  FROM typed GROUP BY 1),
m AS (SELECT extract('hour' FROM hour) AS hod, median(stops) AS typical FROM h GROUP BY 1)
SELECT hour, stops, round(moved, 3) AS moved FROM h JOIN m ON hod = extract('hour' FROM hour)
WHERE (stops >= 50 AND moved < 0.10) OR stops < 0.3 * typical;

-- "RE8" also exists near Hamburg, Bremen and Cologne: a trip counts only if it touches our corridor.
CREATE OR REPLACE TABLE stops AS
WITH ours AS (
  SELECT DISTINCT ride FROM typed
  WHERE line IN ('RE8', 'RE10a', 'RE10b')
    AND station IN ('Heilbronn Hbf', 'Osterburken', 'Lauda', 'Würzburg Hbf', 'Neckarsulm', 'Eberbach', 'Meckesheim', 'Möckmühl',
                    'Sinsheim (Elsenz) Hbf', 'Mosbach-Neckarelz', 'Bietigheim-Bissingen'))
SELECT t.*, b.hour IS NOT NULL AS bad_hour
FROM typed t JOIN ours USING (ride)
LEFT JOIN bad_hours b ON b.hour = date_trunc('hour', COALESCE(arr_plan, dep_plan));

"""A tiny made-up timetable with known results: python tests/planner_test.py"""
import datetime as dt, json, os, subprocess, sys, tempfile
import pandas as pd

d = tempfile.mkdtemp(); rows = []
def stop(day, line, no, num, station, eva, dest, arr=None, dep=None, a_late=0, d_late=0, ax=False, dx=False):
    at = lambda m: None if m is None else dt.datetime(2026, 3, 1) + dt.timedelta(days=day, minutes=m)
    late = lambda m, x: None if m is None else at(m + x)
    rows.append(dict(id=f'{no}-{day}-{num}', eva='0' + eva, station_name=station, train_line_station_num=num, train_type='RE', train_number=str(no), line_number=line, final_destination_station=dest,
        arrival_planned_time=at(arr), departure_planned_time=at(dep), arrival_change_time=late(arr, a_late), departure_change_time=late(dep, d_late),
        arrival_is_canceled=ax, departure_is_canceled=dx, has_plan_record=True, is_additional_stop=False, is_replacement_train=False))
# RE1 from A arrives at B at 10:00; RE2 leaves for C at 10:06 and again at 11:06. The walk takes 3 minutes.
late = [0, 2, 3, 4, 5, 6, 8, 12, 0, 0]          # minutes the arrival was late, one per day
for day, x in enumerate(late):
    stop(day, '1', 1, 1, 'A', '1', 'B', dep=570, d_late=x); stop(day, '1', 1, 2, 'B', '2', 'B', arr=600, a_late=x, ax=day == 8)
    stop(day, '2', 2, 1, 'B', '2', 'C', dep=606, d_late=0, dx=day == 9); stop(day, '2', 2, 2, 'C', '3', 'C', arr=630)
    stop(day, '2', 3, 1, 'B', '2', 'C', dep=666); stop(day, '2', 3, 2, 'C', '3', 'C', arr=690)
pd.DataFrame(rows).to_parquet(f'{d}/data-2026-03.parquet')
json.dump([['B', '2', 3]], open(f'{d}/index.json', 'w'))
here = os.path.dirname(os.path.abspath(__file__))
code = open(f'{here}/../pipeline/planner.py').read().replace('200, 40', '1, 40').replace('< 3: continue', '< 1: continue').replace('os.path.dirname(os.path.abspath(__file__))', repr(f'{here}/../pipeline'))
sql_hours = "DELETE FROM bad_hours;"            # so few trains look like a failed collector, which is not what is tested here
code = code.replace("con.register('w', walks)", f"con.execute('{sql_hours}'); con.register('w', walks)")
open(f'{d}/p.py', 'w').write(code)
subprocess.run([sys.executable, f'{d}/p.py', d, f'{d}/index.json', d, d], check=True, stdout=subprocess.DEVNULL)
r = json.load(open(f'{d}/planner.json'))['stations'][0]['r']
assert len(r) == 1, r
a, prev, dep, dest, change, n, arr_x, dep_x, *made, wait = r[0]
assert (a, prev, dep, dest, change, n, arr_x, dep_x) == ('RE1', 'A', 'RE2', 'C', 6, 10, 1, 1), r
# on time, 2 and 3 minutes late work; each further minute of waiting saves one more day up to +3 (6 minutes late), +5 adds the 8
assert made == [3, 4, 5, 6, 6, 7], made
assert wait == 60, wait                          # the next train runs an hour later
print('planner test passed')

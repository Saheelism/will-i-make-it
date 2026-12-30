import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { esc, footer, monthName, nice, number, percent, t, wireFooter } from './i18n.ts';

document.title = t('Which connections are missed most? Will I make it?', 'Welche Anschlüsse werden am häufigsten verpasst? Schaff ich das?');
type Row = [a: string, prev: string, d: string, dest: string, minutes: number, n: number, arrX: number, depX: number, m0: number, m1: number, m2: number, m3: number, m4: number, m5: number, wait: number | null];
interface Data { months: string[]; left_out: number; connections: number; stations_seen: number; totals: Record<string, number>; stations: { s: string; w: number; r: Row[] }[] }
type Sort = 'missed' | 'share' | 'gain';
const $ = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s)!;
const made = (r: Row, k: number) => r[8 + k] as number;
/** Both trains ran, but the second one was gone. Cancelled trains are counted apart. */
const ran = (r: Row) => r[5] - r[6] - r[7], missed = (r: Row, k = 0) => ran(r) - made(r, k);
const S = { station: '', extra: 3, sort: 'missed' as Sort, all: false };

const app = document.getElementById('app')!;
app.innerHTML = `<header><div><a href="./">${t('Back to the tool', 'Zurück zum Werkzeug')}</a><h1>${t('Which connections are missed most?', 'Welche Anschlüsse werden am häufigsten verpasst?')}</h1><p class="lead" id="lead">${t('Loading the connections…', 'Die Anschlüsse werden geladen…')}</p></div></header><main id="body"></main>${footer(`<a href="./">${t('Check your change', 'Deinen Umstieg prüfen')}</a><a href="./data.html">${t('What the data shows', 'Was die Daten zeigen')}</a>`)}`;
wireFooter();

fetch('./planner.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(start)
  .catch(() => { $('#lead').textContent = t('The connections could not be loaded. Check your internet connection and reload the page.', 'Die Anschlüsse konnten nicht geladen werden. Prüfe die Internetverbindung und lade die Seite neu.'); });

function start(D: Data) {
  const T = D.totals, share = (k: number) => T[`m${k}`] / T.n, lost = 1 - share(0), cancelled = (T.arr_x + T.dep_x) / T.n, saved = (T.m3 - T.m0) / (T.n - T.arr_x - T.dep_x - T.m0);
  const period = `${monthName(D.months[0])} ${t('to', 'bis')} ${monthName(D.months[D.months.length - 1])}`;
  $('#lead').textContent = t(`${number(D.connections)} regular connections at ${number(D.stations_seen)} German stations, ${period}. Of ${number(T.n / 1e6, 1)} million changes, ${percent(lost - cancelled, 1)} were missed and ${percent(cancelled, 1)} failed because a train was cancelled.`, `${number(D.connections)} regelmäßige Anschlüsse an ${number(D.stations_seen)} deutschen Bahnhöfen, ${period}. Von ${number(T.n / 1e6, 1)} Millionen Umstiegen wurden ${percent(lost - cancelled, 1)} verpasst, ${percent(cancelled, 1)} scheiterten an einem Zugausfall.`);
  $('#body').innerHTML = `
  <section><h2>${t(`Three more minutes would save ${percent(saved)} of the missed connections`, `Drei Minuten mehr würden ${percent(saved)} der verpassten Anschlüsse retten`)}</h2>
    <p>${t(`Share of all changes that failed, if the second train left up to this much later than planned. Waiting cannot help when a train is cancelled.`, `Anteil aller Umstiege, die scheiterten, wenn der zweite Zug bis zu so viel später als geplant abfährt. Fällt ein Zug aus, hilft kein Warten.`)}</p>
    <ol class="steps">${[0, 1, 2, 3, 4, 5].map((k) => `<li><span>${k ? `+${k} min` : t('As it was', 'So war es')}</span><i style="width:${((1 - share(k)) / lost) * 100}%"><u style="width:${(cancelled / (1 - share(k))) * 100}%"></u></i><b>${percent(1 - share(k), 1)}</b></li>`).join('')}</ol>
    <p class="small keyline"><span><i class="miss"></i>${t('missed', 'verpasst')}</span><span><i class="gone"></i>${t('train cancelled', 'Zug ausgefallen')}</span></p></section>
  <section id="explore"><h2>${t('Find the weak connections at a station', 'Schwache Anschlüsse an einem Bahnhof finden')}</h2>
    <div class="tools"><label>${t('Station', 'Bahnhof')}<select id="station"><option value="">${t('All stations: the worst of Germany', 'Alle Bahnhöfe: die schwächsten in Deutschland')}</option>${D.stations.map((s, i) => [s.s, i] as const).sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([n, i]) => `<option value="${i}">${esc(nice(n))}</option>`).join('')}</select></label>
    <label>${t('Sort by', 'Sortieren nach')}<select id="sort"><option value="missed">${t('most often missed', 'am häufigsten verpasst')}</option><option value="share">${t('highest share missed', 'höchster Anteil verpasst')}</option><option value="gain">${t('most saved by the extra minutes', 'am meisten durch Zusatzminuten gerettet')}</option></select></label>
    <label class="range"><span>${t('The second train may leave later by', 'Der zweite Zug darf später abfahren um')} <output id="out"></output></span><input id="extra" type="range" min="1" max="5" step="1" value="3"></label></div>
    <p id="summary" aria-live="polite"></p><p class="small keyline"><span><i class="ok"></i>${t('worked', 'geklappt')}</span><span><i class="won"></i>${t('saved by the extra minutes', 'durch Zusatzminuten gerettet')}</span><span><i class="miss"></i>${t('missed', 'verpasst')}</span><span><i class="gone"></i>${t('cancelled', 'ausgefallen')}</span></p><ol id="list" class="conns"></ol>
    <div class="more"><button type="button" class="line-btn" id="more"></button><button type="button" class="line-btn" id="csv">${t('Download this list for Excel', 'Diese Liste für Excel herunterladen')}</button></div></section>
  <section><h2>${t('Two ways to use the extra minutes', 'Zwei Wege, die Minuten zu nutzen')}</h2><ul>
    <li><b>${t('Change the timetable.', 'Fahrplan ändern.')}</b> ${t('The second train always leaves later. Safe for the connection, but everyone on board loses the time every day.', 'Der zweite Zug fährt immer später ab. Das sichert den Anschluss, kostet aber alle an Bord jeden Tag die Zeit.')}</li>
    <li><b>${t('Let it wait when needed.', 'Bei Bedarf warten lassen.')}</b> ${t('The same connections are saved, and the train only leaves later on the days when someone is coming. The list shows how often that would be. Waiting can pass the delay on to later stops, which is not counted here.', 'Es werden dieselben Anschlüsse gerettet, und der Zug fährt nur an den Tagen später, an denen jemand kommt. Die Liste zeigt, wie oft das wäre. Warten kann die Verspätung an spätere Halte weitergeben; das ist hier nicht eingerechnet.')}</li></ul></section>
  <section><h2>${t('How this was calculated', 'So wurde gerechnet')}</h2><ul>
    <li>${t('A regular connection is the same line to the same line at the same station with the same planned minutes in between, at least 200 times in the period. Only changes of up to 15 minutes count, S‑Bahn trains are left out, and only the 500 busiest stations were checked.', 'Ein regelmäßiger Anschluss ist dieselbe Linie auf dieselbe Linie am selben Bahnhof mit denselben geplanten Minuten dazwischen, mindestens 200-mal im Zeitraum. Es zählen nur Umstiege bis 15 Minuten, S‑Bahnen fehlen, und nur die 500 meistbefahrenen Bahnhöfe wurden geprüft.')}</li>
    <li>${t('It counts as missed when the walk (5 minutes at the 30 busiest stations, 3 elsewhere, my assumption) took longer than the time that was really left. Where both trains use the same platform, for example many ICE trains in Mannheim, the walk is shorter and fewer connections are missed in reality.', 'Als verpasst gilt, wenn der Weg (5 Minuten an den 30 meistbefahrenen Bahnhöfen, sonst 3, meine Annahme) länger dauerte als die Zeit, die wirklich blieb. Wo beide Züge am selben Bahnsteig halten, etwa viele ICE in Mannheim, ist der Weg kürzer, und in Wirklichkeit werden weniger Anschlüsse verpasst.')}</li>
    <li>${t(`${number(D.left_out)} connections are left out because more than half of the trains were cancelled, or because the trains ran at other times than planned for months, usually due to works.`, `${number(D.left_out)} Anschlüsse fehlen, weil mehr als die Hälfte der Züge ausfiel oder weil die Züge monatelang zu anderen Zeiten fuhren als geplant, meist wegen Baustellen.`)}</li>
    <li>${t('A train that already left late is not made later still: only the minutes missing up to the chosen limit are added.', 'Ein Zug, der ohnehin zu spät abfuhr, wird nicht noch später: Es zählen nur die Minuten, die bis zur gewählten Grenze fehlen.')}</li>
    <li>${t('Nobody publishes how many people change where. So every connection counts the same, and a planner should look at the passenger numbers before deciding.', 'Niemand veröffentlicht, wie viele Menschen wo umsteigen. Daher zählt jeder Anschluss gleich, und vor einer Entscheidung gehören die Fahrgastzahlen dazu.')}</li></ul>
    <p><a href="https://github.com/Saheelism/will-i-make-it/blob/main/data/regular_connections.csv">${t('All connections as a table for Excel or Power BI', 'Alle Anschlüsse als Tabelle für Excel oder Power BI')}</a></p></section>`;

  const flat = D.stations.flatMap((s, i) => s.r.map((r) => ({ r, i })));
  const pick = () => {
    const list = S.station === '' ? flat : flat.filter((x) => String(x.i) === S.station);
    const key: Record<Sort, (r: Row) => number> = { missed: (r) => missed(r), share: (r) => missed(r) / ran(r), gain: (r) => made(r, S.extra) - made(r, 0) };
    return [...list].sort((a, b) => key[S.sort](b.r) - key[S.sort](a.r));
  };
  function draw() {
    const all = pick(), show = all.slice(0, S.all ? 60 : 10), k = S.extra;
    $('#out').textContent = `${k} min`;
    const n = all.reduce((x, { r }) => x + ran(r), 0), b = all.reduce((x, { r }) => x + missed(r), 0), g = b - all.reduce((x, { r }) => x + missed(r, k), 0);
    $('#summary').innerHTML = S.station === '' ? t(`The ${show.length} weakest connections in this order.`, `Die ${show.length} schwächsten Anschlüsse in dieser Reihenfolge.`)
      : t(`${all.length} connections shown for this station. When both trains ran, ${percent(b / n)} of the changes were missed; ${k} more ${k === 1 ? 'minute' : 'minutes'} would save ${percent(g / Math.max(1, b))} of those.`, `${all.length} Anschlüsse an diesem Bahnhof. Wenn beide Züge fuhren, wurden ${percent(b / n)} der Umstiege verpasst; ${k} ${k === 1 ? 'Minute' : 'Minuten'} mehr würden ${percent(g / Math.max(1, b))} davon retten.`);
    $('#list').innerHTML = show.map(({ r, i }) => {
      const [a, prev, d, dest, min, cases, ax, dx, m0] = r, all2 = ran(r), gone = ax + dx, miss = missed(r), waits = made(r, k) - m0, pct = (x: number) => (x / cases) * 100;
      let held = 0; for (let j = 1; j <= k; j++) held += j * (made(r, j) - made(r, j - 1));
      return `<li>${S.station === '' ? `<p class="where">${esc(nice(D.stations[i].s))}</p>` : ''}<h3>${esc(a)} ${t('from', 'aus Richtung')} ${esc(nice(prev))} <span>${t('to', 'auf')}</span> ${esc(d)} ${t('to', 'nach')} ${esc(nice(dest))}</h3>
        <div class="split" role="img" aria-label="${t(`${percent(m0 / cases)} worked, ${percent(waits / cases)} more with ${k} minutes, ${percent(gone / cases)} cancelled`, `${percent(m0 / cases)} klappten, ${percent(waits / cases)} mehr mit ${k} Minuten, ${percent(gone / cases)} ausgefallen`)}"><i class="ok" style="width:${pct(m0)}%"></i><i class="won" style="width:${pct(waits)}%"></i><i class="miss" style="width:${pct(miss - waits)}%"></i><i class="gone" style="width:${pct(gone)}%"></i></div>
        <p><b>${t(`${percent(miss / all2)} missed`, `${percent(miss / all2)} verpasst`)}</b> ${t(`(${number(miss)} of ${number(all2)}), planned with ${min} minutes.`, `(${number(miss)} von ${number(all2)}), geplant mit ${min} Minuten.`)} ${r[14] !== null ? t(`Who misses it leaves about ${r[14]} minutes later than planned.`, `Wer ihn verpasst, fährt etwa ${r[14]} Minuten später als geplant ab.`) : ''}</p>
        <p>${waits > 0 ? t(`With up to ${k} min: ${percent((miss - waits) / all2)} missed. Waiting would be needed on ${percent(waits / all2)} of the runs, ${number(held / waits, 1)} minutes on average.`, `Mit bis zu ${k} Min.: ${percent((miss - waits) / all2)} verpasst. Warten wäre bei ${percent(waits / all2)} der Fahrten nötig, im Mittel ${number(held / waits, 1)} Minuten.`) : t(`Up to ${k} minutes would not help here.`, `Bis zu ${k} Minuten würden hier nicht helfen.`)}</p></li>`;
    }).join('');
    const more = $<HTMLButtonElement>('#more'); more.hidden = all.length <= 10; more.textContent = S.all ? t('Show fewer', 'Weniger zeigen') : t(`Show ${Math.min(60, all.length)}`, `${Math.min(60, all.length)} zeigen`);
  }
  $<HTMLSelectElement>('#station').onchange = (e) => { S.station = (e.target as HTMLSelectElement).value; S.all = false; draw(); };
  $<HTMLSelectElement>('#sort').onchange = (e) => { S.sort = (e.target as HTMLSelectElement).value as Sort; draw(); };
  $<HTMLInputElement>('#extra').oninput = (e) => { const i = e.target as HTMLInputElement; S.extra = Number(i.value); paint(i); draw(); };
  const paint = (i: HTMLInputElement) => i.style.setProperty('--at', `${((Number(i.value) - 1) / 4) * 100}%`);
  paint($<HTMLInputElement>('#extra'));
  $('#more').onclick = () => { S.all = !S.all; draw(); };
  $('#csv').onclick = () => {
    const cell = (v: string | number | null) => { const s = v === null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = t('station;arriving;coming from;departing;towards;planned minutes;cases;arrival cancelled;departure cancelled;made;made +1;made +2;made +3;made +4;made +5;minutes later if missed', 'Bahnhof;Ankunft;aus Richtung;Abfahrt;nach;geplante Minuten;Fälle;Ankunft ausgefallen;Abfahrt ausgefallen;geschafft;geschafft +1;geschafft +2;geschafft +3;geschafft +4;geschafft +5;Minuten später wenn verpasst');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...pick().slice(0, 500).map(({ r, i }) => [nice(D.stations[i].s), ...r].map(cell).join(';'))].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'connections.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const wanted = new URLSearchParams(location.search).get('station'), at = D.stations.findIndex((s) => nice(s.s) === wanted || s.s === wanted);
  if (at >= 0) { S.station = String(at); $<HTMLSelectElement>('#station').value = S.station; }
  draw();
}

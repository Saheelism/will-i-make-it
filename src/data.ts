import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import r from '../data/report.json';
import { esc, footer, monthName, monthRange, nice, number, percent, t, wireFooter } from './i18n.ts';

document.title = t('What the train records show: Will I make it?', 'Was die Zugdaten zeigen: Schaff ich das?');
type Point = { label: string; value: number; n: number; short?: string };


/** Table under every chart, so nobody depends on the picture. */
const table = (head: string, pts: Point[], value = t('Changes that worked', 'Geschaffte Umstiege')) => `<details><summary>${t('Show the numbers', 'Zahlen anzeigen')}</summary><div class="scroll"><table><thead><tr><th scope="col">${head}</th><th scope="col" class="n">${value}</th><th scope="col" class="n">${t('Cases', 'Fälle')}</th></tr></thead><tbody>${pts.map(p => `<tr><td>${esc(p.label)}</td><td class="n">${percent(p.value, 1)}</td><td class="n">${number(p.n)}</td></tr>`).join('')}</tbody></table></div></details>`;

const wide = innerWidth > 640, W = wide ? 720 : 360;

function line(pts: (Point & { x: number })[], o: { alt: string; xTitle: string; ticks: number[]; tick: (n: number) => string; zero?: string; diagonal?: string; low?: number }) {
  const H = wide ? 320 : 270, L = 44, R = 14, T = 26, B = 46, xs = pts.map(p => p.x), lo = o.low ?? 0;
  const x0 = o.diagonal ? 0 : Math.min(...xs), x1 = o.diagonal ? 1 : Math.max(...xs);
  const x = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), y = (v: number) => T + (1 - (v - lo) / (1 - lo)) * (H - T - B);
  const grid = (lo ? [.7, .8, .9, 1] : [0, .25, .5, .75, 1]).map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${percent(v)}</text>`).join('');
  const step = (W - L - R) / Math.max(1, pts.length - 1);
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.alt)}">${grid}
    ${o.diagonal ? `<line class="ref" x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}"/>` : ''}
    ${o.zero ? `<line class="zero" x1="${x(0)}" x2="${x(0)}" y1="${T}" y2="${H - B}"/><text x="${x(0)}" y="${T - 9}" text-anchor="middle">${esc(o.zero)}</text>` : ''}
    ${o.ticks.map(v => `<text x="${x(v)}" y="${H - B + 19}" text-anchor="middle">${o.tick(v)}</text>`).join('')}<text x="${(L + W - R) / 2}" y="${H - 5}" text-anchor="middle">${esc(o.xTitle)}</text>
    <polyline class="ln" points="${pts.map(p => `${x(p.x).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}"/>
    ${pts.map(p => `<g data-tip="${esc(p.label)}|${percent(p.value, 1)}"><circle class="dot" cx="${x(p.x)}" cy="${y(p.value)}" r="${o.diagonal ? 5 : 3.5}"/><rect class="hit" x="${x(p.x) - step / 2}" y="${T}" width="${step}" height="${H - T - B}"/></g>`).join('')}</svg></div>`;
}

function bars(pts: Point[], alt: string, labels = pts) {
  const row = 30, L = Math.min(W * .47, Math.max(...labels.map(p => (p.short ?? p.label).length)) * 7.3 + 8), H = pts.length * row, w = (v: number) => v * (W - L - 58);
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}">${pts.map((p, i) => `<g data-tip="${esc(p.label)}|${percent(p.value, 1)}, ${number(p.n)} ${t('cases', 'Fälle')}"><rect class="hit" y="${i * row}" width="${W}" height="${row}"/><text x="${L - 9}" y="${i * row + 20}" text-anchor="end">${esc(p.short ?? p.label)}</text><path class="bar" d="M${L} ${i * row + 6}h${w(p.value) - 4}q4 0 4 4v10q0 4 -4 4H${L}z"/><text class="v" x="${L + w(p.value) + 8}" y="${i * row + 20}">${percent(p.value)}</text></g>`).join('')}</svg></div>`;
}

const now = r.by_now.map(p => ({ x: p.now, value: p.made, n: p.n, label: p.now < 0 ? t(`${-p.now} min too few`, `${-p.now} Min. zu wenig`) : t(`${p.now} min to spare`, `${p.now} Min. übrig`) }));
now[0].label = t('15 or more min too few', '15 oder mehr Min. zu wenig'); now[now.length - 1].label = t('20 or more min to spare', '20 oder mehr Min. übrig');
const at = (n: number) => now.find(p => p.x === n)!;
const order = ['0', '1–2', '3–4', '5–7', '8–11', '12+'];
const plan = order.map(b => r.by_spare.find(x => x.spare_band === b)!).map(b => ({ label: `${b.spare_band} min`, value: b.made, n: b.n }));
const hours = r.by_hour.filter(h => h.hour >= 5).map(h => ({ x: h.hour, value: h.made, n: h.n, label: `${h.hour}:00–${h.hour}:59` }));
const hourly = (h: number) => hours.find(x => x.x === h)!.value;
const stations = r.by_station.map(s => ({ label: nice(s.station), value: s.made, n: s.n }));
const worst = stations.slice(0, 8), best = stations.slice(-8).reverse();
const cal = r.calibration.map(c => ({ x: c.said, value: c.happened, n: c.n, label: t(`Model said ${percent(c.said)}`, `Modell sagte ${percent(c.said)}`) }));
const toolCal = r.tool.planning.calibration.map(c => ({ x: c.said, value: c.happened, n: c.n, label: t(`Tool said ${percent(c.said)}`, `Werkzeug sagte ${percent(c.said)}`) }));
const mil = number(r.connections / 1e6, 1), left = r.info.reduce((a, b) => a + b.hours_left_out, 0), stops = r.info.reduce((a, b) => a + b.stops, 0);
const missed = 1 - r.made, share = (k: keyof typeof r.outcomes) => percent(r.outcomes[k] / r.tested_n, 1);
const type = (a: string, d: string) => percent(r.by_type.find(x => x.arriving === a && x.departing === d)!.made);
const table3 = [[t('This model', 'Dieses Modell'), r.model], [t('Rule of thumb: enough time if the delay stays the same?', 'Faustregel: Reicht die Zeit, wenn die Verspätung bleibt?'), r.simple_rule], [t('Trust the timetable: every change works', 'Fahrplan glauben: Jeder Umstieg klappt'), r.timetable]] as const;
const range = `${monthName(r.months[0])} ${t('to', 'bis')} ${monthName(r.months[r.months.length - 1])}`, tested = monthRange(r.tested);

document.getElementById('app')!.innerHTML = `<header><div><a href="./">${t('Back to the tool', 'Zurück zum Werkzeug')}</a>
  <h1>${t(`One change in ${Math.round(1 / missed)} fails`, `Jeder ${Math.round(1 / missed)}. Umstieg scheitert`)}</h1>
  <p class="lead">${t(`${mil} million changes between trains in Germany, ${range}, rebuilt from public railway records.`, `${mil} Millionen Umstiege zwischen Zügen in Deutschland, ${range}, nachgebaut aus öffentlichen Zugdaten.`)}</p></div></header>
<main>
<section><h2>${t(`Being late is not the end: with 2 minutes too few, ${percent(at(-2).value)} still catch the train`, `Zu spät heißt nicht verpasst: Mit 2 Minuten zu wenig klappt es noch in ${percent(at(-2).value)} der Fälle`)}</h2>
  <p>${t('The arriving train makes up time, or the next train is late as well. The line shows how often the change worked, by the minutes left if the arriving train stayed exactly as late as it was at the stop before.', 'Der ankommende Zug holt Zeit auf, oder der nächste ist auch zu spät. Die Linie zeigt, wie oft der Umstieg klappte, je nachdem, wie viele Minuten übrig wären, wenn der ankommende Zug genau so spät bliebe wie am Halt davor.')}</p>
  ${line(now.slice(1, -1), { alt: t('Share of changes that worked by minutes left', 'Anteil geschaffter Umstiege nach übrigen Minuten'), xTitle: t('Minutes left after the walk', 'Übrige Minuten nach dem Weg'), ticks: [-10, -5, 0, 5, 10, 15], tick: String, zero: t('just enough', 'reicht genau') })}${table(t('Minutes left', 'Übrige Minuten'), now)}</section>
<section><h2>${t('More time in the timetable helps, but never to 100%', 'Mehr Zeit im Fahrplan hilft, aber nie bis 100 %')}</h2>
  <p>${t(`Even with 12 minutes or more to spare, ${percent(1 - plan[5].value)} of the changes fail. One reason is cancellation: in the tested months, ${share('departure cancelled')} of the onward trains did not run.`, `Selbst mit 12 Minuten Reserve oder mehr scheitern ${percent(1 - plan[5].value)} der Umstiege. Ein Grund sind Ausfälle: In den Testmonaten fuhren ${share('departure cancelled')} der Anschlusszüge nicht.`)}</p>
  ${bars(plan, t('Share of changes that worked by planned minutes to spare', 'Anteil geschaffter Umstiege nach geplanter Reserve'))}${table(t('Planned minutes to spare', 'Geplante Reserve'), plan)}
  <p>${t(`Changes from a regional to another regional train work in ${type('regional', 'regional')} of cases, from a long-distance to a regional train in ${type('long-distance', 'regional')}.`, `Von Regionalzug zu Regionalzug klappt es in ${type('regional', 'regional')} der Fälle, vom Fernzug zum Regionalzug in ${type('long-distance', 'regional')}.`)}</p></section>
<section><h2>${t(`The day gets worse: ${percent(hourly(6))} work at six in the morning, ${percent(hourly(19))} at seven in the evening`, `Der Tag wird schlechter: ${percent(hourly(6))} klappen um sechs Uhr früh, ${percent(hourly(19))} um sieben Uhr abends`)}</h2>
  ${line(hours, { alt: t('Share of changes that worked by hour', 'Anteil geschaffter Umstiege nach Uhrzeit'), xTitle: t('Hour of planned arrival (scale starts at 70%)', 'Stunde der geplanten Ankunft (Skala beginnt bei 70 %)'), ticks: [6, 9, 12, 15, 18, 21], tick: h => `${h}:00`, low: .7 })}${table(t('Hour', 'Stunde'), hours)}</section>
<section><h2>${t('Same time to spare, different stations', 'Gleiche Reserve, andere Bahnhöfe')}</h2>
  <p>${t(`Only changes with 5 to 11 planned minutes to spare are compared, at ${stations.length} of the busiest stations. That way a station does not look bad only because its timetable is tight.`, `Verglichen werden nur Umstiege mit 5 bis 11 Minuten geplanter Reserve, an ${stations.length} der meistbefahrenen Bahnhöfe. So wirkt ein Bahnhof nicht nur deshalb schlecht, weil sein Fahrplan knapp ist.`)}</p>
  <h3>${t('Fails most often', 'Scheitert am häufigsten')}</h3>${bars(worst, t('Eight stations with the lowest share', 'Acht Bahnhöfe mit dem niedrigsten Anteil'), [...worst, ...best])}
  <h3>${t('Works most often', 'Klappt am häufigsten')}</h3>${bars(best, t('Eight stations with the highest share', 'Acht Bahnhöfe mit dem höchsten Anteil'), [...worst, ...best])}${table(t('Station', 'Bahnhof'), stations)}</section>
<section><h2>${t('Which connections are the weakest?', 'Welche Anschlüsse sind die schwächsten?')}</h2><p>${t('The page for planners lists single connections, line by line, and shows what one to five more minutes would change.', 'Die Seite für die Planung zeigt einzelne Anschlüsse, Linie für Linie, und was eine bis fünf Minuten mehr ändern würden.')} <a href="./planner.html">${t('Open the list', 'Liste öffnen')}</a></p></section>
<section><h2>${t('How good is the tool?', 'Wie gut ist das Werkzeug?')}</h2>
  <p>${t(`It was tested on ${number(r.tool.n)} real changes from ${tested}, using only records from the months before. Planning ahead, it is right in ${percent(r.tool.planning.right)} of cases; on the train, when the current delay is known, in ${percent(r.tool.on_the_way.right)}. Always answering “it works” is right in ${percent(1 - r.tool.always)}.`, `Es wurde an ${number(r.tool.n)} echten Umstiegen aus ${tested} geprüft, nur mit Daten aus den Monaten davor. Bei der Planung liegt es in ${percent(r.tool.planning.right)} der Fälle richtig; im Zug, wenn die aktuelle Verspätung bekannt ist, in ${percent(r.tool.on_the_way.right)}. Wer immer „klappt“ sagt, liegt in ${percent(1 - r.tool.always)} richtig.`)}</p>
  <p>${t('More important for planning: does “80 of 100” really mean 80? The closer the points are to the dashed line, the better.', 'Wichtiger für die Planung: Heißt „80 von 100“ wirklich 80? Je näher die Punkte an der gestrichelten Linie, desto besser.')}</p>
  ${line(toolCal, { alt: t('What the tool said against what happened', 'Was das Werkzeug sagte und was geschah'), xTitle: t('What the tool said when planning ahead', 'Was das Werkzeug bei der Planung sagte'), ticks: [0, .25, .5, .75, 1], tick: v => percent(v), diagonal: '1' })}${table(t('Said', 'Gesagt'), toolCal, t('Came true', 'Eingetreten'))}</section>
<section><h2>${t('The opponent in the daily ten', 'Der Gegner bei den täglichen zehn')}</h2>
  <p>${t(`This second model also uses the hour, the weekday and more. It learned from the earlier months and was tested on ${number(r.tested_n)} changes from ${tested}, which it had never seen.`, `Dieses zweite Modell nutzt auch Uhrzeit, Wochentag und mehr. Es lernte aus den früheren Monaten und wurde an ${number(r.tested_n)} Umstiegen aus ${tested} geprüft, die es nie gesehen hatte.`)}</p>
  <div class="scroll"><table><thead><tr><th scope="col">${t('Method', 'Methode')}</th><th scope="col" class="n">${t('Right', 'Richtig')}</th><th scope="col" class="n">${t('Brier score', 'Brier-Score')}</th></tr></thead><tbody>${table3.map(([n, s]) => `<tr><td>${n}</td><td class="n">${percent(s.right, 1)}</td><td class="n">${number(s.brier, 3)}</td></tr>`).join('')}</tbody></table></div>
  <p class="small">${t('Brier score: average squared error of the stated chance, lower is better.', 'Brier-Score: mittlerer quadrierter Fehler der genannten Chance, kleiner ist besser.')}</p>
  <h3>${t('Its percentages can be taken at face value', 'Seine Prozentzahlen stimmen')}</h3>
  <p>${t('On the dashed line, a stated chance of 70% would come true in exactly 70% of cases.', 'Auf der gestrichelten Linie würde eine Chance von 70 % in genau 70 % der Fälle eintreten.')}</p>
  ${line(cal, { alt: t('Stated chance against what happened', 'Genannte Chance und was wirklich geschah'), xTitle: t('Chance the model stated', 'Genannte Chance'), ticks: [0, .25, .5, .75, 1], tick: v => percent(v), diagonal: '1' })}${table(t('Stated chance', 'Genannte Chance'), cal, t('Came true', 'Eingetreten'))}</section>
<section><h2>${t('How it was made, and what to be careful with', 'Wie es gemacht ist und wo Vorsicht gilt')}</h2><ul>
  <li>${t(`${number(stops / 1e6, 0)} million train stops were cleaned with SQL. ${left} hours in which the collector was down are left out, because they look perfectly punctual in the source.`, `${number(stops / 1e6, 0)} Millionen Zughalte wurden mit SQL bereinigt. ${left} Stunden, in denen die Sammlung ausfiel, fehlen, weil sie in der Quelle wie perfekt pünktlich aussehen.`)}</li>
  <li>${t('A single train without any report counts as on time, as in the source. Real delays can be slightly higher.', 'Ein einzelner Zug ohne Meldung gilt wie in der Quelle als pünktlich. Die echten Verspätungen können etwas höher sein.')}</li>
  <li>${t('The walk between trains is my assumption: 5 minutes at the 30 busiest stations, 3 minutes elsewhere. Real walks depend on the platforms. In the tool you can set your own.', 'Der Weg zwischen den Zügen ist meine Annahme: 5 Minuten an den 30 meistbefahrenen Bahnhöfen, sonst 3. Der echte Weg hängt von den Gleisen ab. Im Werkzeug kannst du deinen eigenen einstellen.')}</li>
  <li>${t('Changes are possible pairs of trains, not journeys people really made, and each counts the same. S‑Bahn trains are left out here, but the tool has them.', 'Die Umstiege sind mögliche Zugpaare, keine echten Reisen, und jedes zählt gleich. S‑Bahnen fehlen hier, sind im Werkzeug aber dabei.')}</li>
  <li>${t('The second model knows the timetable, the delay at the previous stop, the hour, the weekday, the kind of trains and the usual delays at the station. It does not know the weather or roadworks.', 'Das zweite Modell kennt den Fahrplan, die Verspätung am Halt davor, Uhrzeit, Wochentag, Zugart und die üblichen Verspätungen am Bahnhof. Wetter und Baustellen kennt es nicht.')}</li></ul>
  <p><a href="https://github.com/Saheelism/will-i-make-it/blob/main/data/connections_for_powerbi.csv">${t('Download the table for Excel or Power BI', 'Tabelle für Excel oder Power BI herunterladen')}</a></p></section>
</main>${footer(`<a href="./">${t('Check your change', 'Deinen Umstieg prüfen')}</a><a href="./planner.html">${t('For planners', 'Für die Planung')}</a>`)}`;
wireFooter();

document.querySelectorAll<HTMLElement>('.chart').forEach(c => {
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; c.append(tip);
  const move = (e: PointerEvent) => {
    const g = (e.target as Element).closest<SVGGElement>('[data-tip]'); tip.hidden = !g; if (!g) return;
    const [a, b] = g.dataset.tip!.split('|'); tip.innerHTML = `${esc(a)}<br><b>${esc(b)}</b>`;
    const box = c.getBoundingClientRect(), m = g.querySelector('.dot, .bar')!.getBoundingClientRect(), half = tip.offsetWidth / 2;
    const x = g.querySelector('.dot') ? m.left + m.width / 2 : m.right; tip.style.left = Math.min(box.width - half, Math.max(half, x - box.left)) + 'px'; tip.style.top = m.top - box.top + 'px';
  };
  c.addEventListener('pointermove', move); c.addEventListener('pointerdown', move); c.addEventListener('pointerleave', () => (tip.hidden = true));
});

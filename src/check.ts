/** The tool: your change, tried by 100 travellers. */
import { esc, mins, t } from './i18n.ts';
import { odds, safe, type Development, type Lines } from './odds.ts';
import { scene } from './scene.ts';
import { pickLine, pickStation } from './sheet.ts';
import { decode, encode, keepLast, keepMine, last, mine, start, type Change } from './state.ts';
import { development, linesOf, stations, type Station } from './stations.ts';
import { lineName, mood, moodText, places, question, signName, walkGuess, walkHere } from './words.ts';

let c: Change = last() ?? start;
export const load = (x: Change) => { c = { ...x }; };
type Key = 'change' | 'late' | 'ahead' | 'walk';
const LIMIT: Record<Key, [number, number, number]> = { change: [1, 60, 1], late: [0, 60, 1], ahead: [5, 120, 5], walk: [1, 20, 1] };

const slider = (k: Key, name: string, more = '') => `<div class="slide" data-key="${k}"><label for="r-${k}">${name}</label><output for="r-${k}"></output>
  <button type="button" data-step="-1" aria-label="${t('Less', 'Weniger')}: ${name}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12"/></svg></button><input type="range" id="r-${k}" min="${LIMIT[k][0]}" max="${LIMIT[k][1]}" step="${LIMIT[k][2]}"><button type="button" data-step="1" aria-label="${t('More', 'Mehr')}: ${name}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12"/></svg></button>${more}</div>`;

export async function mount(el: HTMLElement) {
  const shared = decode(location.hash); if (shared) c = shared;
  el.innerHTML = `<h1 class="sr" tabindex="-1">${t('Will I make it?', 'Schaff ich das?')}</h1>
  <div class="check"><div class="look">
    <button type="button" class="place" id="place"><span>${t('Changing at', 'Umstieg in')}</span><b></b><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg></button>
    <div class="pair"><button type="button" class="line from" id="from"><span>${t('You come with', 'Du kommst mit')}</span><b></b></button><button type="button" class="line onto" id="onto"><span>${t('You change to', 'Du steigst um in')}</span><b></b></button></div>
    <div class="result" aria-live="polite"><p class="chance"><b id="n">–</b><span>${t('of 100 make it', 'von 100 schaffen es')}</span></p><p class="mood" id="mood"></p></div>
    <button type="button" class="stage" id="stage" aria-label="${t('Let all 100 try again', 'Alle 100 noch einmal losschicken')}"></button></div>
  <div class="set">
    <div class="mode" role="group" aria-label="${t('When', 'Wann')}"><button type="button" data-way="0">${t('Planning a trip', 'Reise planen')}</button><button type="button" data-way="1">${t('I’m on the train', 'Ich sitze im Zug')}</button></div>
    ${slider('change', t('Time between the trains', 'Zeit zwischen den Zügen'))}
    <div class="onway">${slider('late', t('My train is late by', 'Mein Zug hat Verspätung'))}${slider('ahead', t('I arrive in about', 'Ich komme an in etwa'))}</div>
    ${slider('walk', t('Getting to the other platform', 'Weg zum anderen Gleis'), `<div class="gait" role="group"><button type="button" data-gait="run">${t('Run', 'Rennen')}</button><button type="button" data-gait="walk">${t('Walk', 'Gehen')}</button><button type="button" data-gait="luggage">${t('With luggage', 'Mit Gepäck')}</button></div>`)}
    <div class="tips" id="tips"></div>
    <div class="actions"><button type="button" class="go" id="save"></button><button type="button" class="second" id="share">${t('Share', 'Teilen')}</button></div><p id="said" class="small" role="status"></p>
    <p class="small">${t('From real train records of the last twelve months, not live. Check the departure board too.', 'Aus echten Zugdaten der letzten zwölf Monate, nicht live. Schau auch auf die Anzeigetafel.')} <a href="./data.html">${t('How good is it?', 'Wie gut ist das?')}</a></p></div></div>`;
  const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!, stage = scene($('#stage'));
  let lines: Lines | null = null, dev: Development | null = null, base = 3, here: Station | undefined, savedNow = false;

  const usual = (): Change => ({ ...c, way: false, late: 0 });        // today's delay is not part of a saved change
  function show(replay = false) {
    base = walkHere(here, lines, c);
    $('#place b').textContent = c.station; $('#from b').textContent = lineName(c.a); $('#onto b').textContent = lineName(c.d);
    el.querySelectorAll<HTMLElement>('[data-way]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.way === '1') === c.way)));
    $('.onway').hidden = !c.way; const g = walkGuess(base), walk = c.walk ?? base;
    const value: Record<Key, number> = { change: c.change, late: c.late, ahead: c.ahead, walk };
    el.querySelectorAll<HTMLElement>('.slide').forEach(s => {
      const k = s.dataset.key as Key, r = s.querySelector('input')!; r.value = String(value[k]); r.style.setProperty('--at', `${((value[k] - LIMIT[k][0]) / (LIMIT[k][1] - LIMIT[k][0])) * 100}%`);
      s.querySelector('output')!.textContent = mins(value[k]); r.setAttribute('aria-valuetext', mins(value[k]));
    });
    el.querySelectorAll<HTMLElement>('[data-gait]').forEach(b => b.setAttribute('aria-pressed', String(g[b.dataset.gait as keyof typeof g] === walk)));
    savedNow = mine().some(m => encode(m) === encode(usual())); $('#save').textContent = savedNow ? t('Saved in My changes', 'In Meine Umstiege') : t('Save this change', 'Umstieg merken');
    if (!lines || !dev) return;
    const o = odds(question(c, base), lines, dev), n = Math.round(o.p * 100), m = mood(n);
    $('#n').textContent = String(n); $('#mood').textContent = moodText(m); el.querySelector<HTMLElement>('.result')!.dataset.mood = m;
    stage.names(c.way && c.late ? `${signName(c.a)} +${c.late}` : signName(c.a), signName(c.d) + (places(lines[c.d]) ? '  ' + places(lines[c.d]) : ''));
    stage.set(n, t(`${n} of 100 travellers board, ${100 - n} are left on the platform`, `${n} von 100 Reisenden steigen ein, ${100 - n} bleiben am Bahnsteig`)); if (replay) stage.run();
    tips(o, n, walk, g);
  }

  function tips(o: ReturnType<typeof odds>, n: number, walk: number, g: ReturnType<typeof walkGuess>) {
    const list: string[] = [], s = safe(o.at, walk), at = (ch: number, w: number) => Math.round(o.at(ch, w) * 100), line = lines![c.d];
    if (n < s.of100) list.push(s.minutes <= 60 && !c.way ? `<button type="button" data-set="change:${s.minutes}"><b>${t(`Book ${mins(s.minutes)} or more`, `Nimm ${mins(s.minutes)} oder mehr`)}</b><span>${t(`Then ${s.of100} of 100 make it. Even with hours it would be ${s.best}.`, `Dann schaffen es ${s.of100} von 100. Selbst mit Stunden wären es ${s.best}.`)}</span></button>`
      : `<div><b>${t(`Safe from ${mins(s.minutes)}`, `Sicher ab ${mins(s.minutes)}`)}</b><span>${t(`With that much time between the trains, ${s.of100} of 100 make it.`, `Mit so viel Zeit zwischen den Zügen schaffen es ${s.of100} von 100.`)}</span></div>`);
    else list.push(`<div><b>${t('You have enough time', 'Deine Zeit reicht')}</b><span>${t(`${mins(s.minutes)} would already do: ${s.of100} of 100.`, `Schon ${mins(s.minutes)} würden reichen: ${s.of100} von 100.`)}</span></div>`);
    if (walk > g.run && at(c.change, g.run) - n >= 2) list.push(`<button type="button" data-set="walk:${g.run}"><b>${t(`Run: ${at(c.change, g.run)} of 100`, `Rennen: ${at(c.change, g.run)} von 100`)}</b><span>${t(`${at(c.change, g.run) - n} more make it if the walk takes ${mins(g.run)}.`, `${at(c.change, g.run) - n} mehr schaffen es, wenn der Weg ${mins(g.run)} dauert.`)}</span></button>`);
    if (line?.g && line.k !== 'L') list.push(`<div><b>${t(`Miss it, and you wait up to ${mins(line.g)}`, `Verpasst heißt bis zu ${mins(line.g)} warten`)}</b><span>${t(`The usual gap until the next ${esc(c.d)} to the same final stop.`, `So lange dauert es meist bis zum nächsten ${esc(c.d)} mit demselben Ziel.`)}</span></div>`);
    const x = Math.round(o.cancelled * 100); if (x >= 2) list.push(`<div><b>${t(`${x} of 100 fail because a train is cancelled`, `${x} von 100 scheitern, weil ein Zug ausfällt`)}</b><span>${t('No extra time helps against that.', 'Dagegen hilft auch mehr Zeit nicht.')}</span></div>`);
    if (!c.way && n < 100) { const bad = Math.round((1 - o.p) * 20); list.push(`<div><b>${bad ? t(`On a daily commute: about ${bad} missed a month`, `Beim täglichen Pendeln: etwa ${bad} verpasste im Monat`) : t('On a daily commute: less than one missed a month', 'Beim täglichen Pendeln: weniger als ein verpasster im Monat')}</b><span>${t('Counted for 20 working days.', 'Gerechnet mit 20 Arbeitstagen.')}</span></div>`); }
    $('#tips').innerHTML = list.join('');
  }
  const change = (k: Key, v: number) => { c = { ...c, [k]: Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], v)) }; after(); };
  const after = (replay = false) => { keepLast(c); if (location.hash.includes('s=')) history.replaceState(null, '', '#check'); $('#said').textContent = ''; show(replay); };

  async function fetchStation(replay = true) {
    el.querySelector('.check')!.classList.add('waiting');
    try {
      const eva = c.eva, [l, d, all] = await Promise.all([linesOf(eva), development(), stations()]); if (eva !== c.eva || !el.isConnected) return;
      const s = all.find(x => x.eva === eva); if (!s || !l) { c = { ...start }; $('#said').textContent = t('This station is not in the data. Here is an example instead.', 'Dieser Bahnhof fehlt in den Daten. Hier ist ein Beispiel.'); if (eva !== start.eva) await fetchStation(); return; }
      lines = l; dev = d; here = s; c.station = s.name;
      const pick = (n: string, side: 'a' | 'd') => (l[n]?.[side] ? n : ['*R', '*S', '*L'].find(x => l[x]?.[side]) ?? n);
      c.a = pick(c.a, 'a'); c.d = pick(c.d, 'd'); show(replay);
    } catch { $('#mood').textContent = t('No connection. The numbers for this station could not be loaded.', 'Keine Verbindung. Die Zahlen für diesen Bahnhof konnten nicht geladen werden.'); }
    finally { el.querySelector('.check')?.classList.remove('waiting'); }
  }

  $('#place').onclick = () => pickStation(s => { c = { ...c, eva: s.eva, station: s.name, a: '*R', d: '*R', walk: null }; lines = null; keepLast(c); show(); void fetchStation(); });
  $('#from').onclick = () => lines && pickLine('a', lines, c.a, n => { c = { ...c, a: n }; after(true); });
  $('#onto').onclick = () => lines && pickLine('d', lines, c.d, n => { c = { ...c, d: n }; after(true); });
  $('#stage').onclick = () => stage.run();
  el.querySelectorAll<HTMLElement>('[data-way]').forEach(b => (b.onclick = () => { c = { ...c, way: b.dataset.way === '1' }; after(); }));
  el.querySelectorAll<HTMLElement>('.slide').forEach(s => {
    const k = s.dataset.key as Key, r = s.querySelector('input')!; r.oninput = () => change(k, Number(r.value));
    s.querySelectorAll<HTMLElement>('[data-step]').forEach(b => (b.onclick = () => change(k, Number(r.value) + Number(b.dataset.step) * LIMIT[k][2])));
  });
  el.querySelectorAll<HTMLElement>('[data-gait]').forEach(b => (b.onclick = () => change('walk', walkGuess(base)[b.dataset.gait as 'run'])));
  $('#tips').onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-set]'); if (b) { const [k, v] = b.dataset.set!.split(':'); change(k as Key, Number(v)); } };
  $('#save').onclick = () => { if (savedNow) { location.hash = '#mine'; return; } keepMine([{ ...usual(), id: String(Date.now()) }, ...mine()]); show(); $('#said').textContent = t('Saved on this device. You find it under My changes.', 'Auf diesem Gerät gespeichert. Du findest es unter Meine Umstiege.'); };
  $('#share').onclick = async () => {
    const url = `${location.origin}${location.pathname}#${encode(c)}`, text = t(`${c.station}, ${mins(c.change)} to change: ${$('#n').textContent} of 100 make it.`, `${c.station}, ${mins(c.change)} zum Umsteigen: ${$('#n').textContent} von 100 schaffen es.`);
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); $('#said').textContent = t('Link copied.', 'Link kopiert.'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') $('#said').textContent = url; }
  };
  show(); await fetchStation(false);
}

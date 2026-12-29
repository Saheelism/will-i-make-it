import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import data from '../data/rounds.json';
import { axis, daily, dayNumber, extra, minutes, modelSays, PER_GAME, result, spare, type Answer, type Round } from './game.ts';
import { esc, footer, longDate, mins, monthRange, nice, percent, read, t, wireFooter, write } from './i18n.ts';

const all = (data.rounds as Round[]).map(r => ({ ...r, s: nice(r.s), prev: nice(r.prev), to: nice(r.to) }));
const app = document.getElementById('app')!;
const today = dayNumber();
type Game = { day: number | null; rounds: Round[]; answers: Answer[]; open: boolean };
type Saved = { day: number; ids: string[]; said: boolean[] };
const saved = (): Saved | null => { try { const s = JSON.parse(read('today') ?? 'null'); return s?.day === today && Array.isArray(s.ids) && Array.isArray(s.said) ? s : null; } catch { return null; } };
const played = new Set<string>();
let game: Game | null = null;

/* ---------- the picture: your train, the walk, the next train on one time line ---------- */
function picture(r: Round, open: boolean) {
  const a = axis(r, open), pct = (m: number) => a.x(m).toFixed(2) + '%';
  const arrive = open ? a.arrReal : a.expected, leave = open ? a.depReal : a.dep;
  const walkTo = arrive === null ? null : arrive + r.walk;
  const clock = (m: number) => { const [h, x] = r.arr.split(':').map(Number); const v = (h * 60 + x + m + 2880) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
  const gone = t('cancelled', 'fällt aus');
  return { a, arrive, leave, walkTo, html: `
    <div class="lane"><span class="train you ${arrive === null ? 'x' : ''}" style="width:${pct(arrive ?? 0)}"><b>${arrive === null ? gone : clock(arrive)}</b></span>
      <span class="walk" style="left:${pct(arrive ?? 0)};width:${walkTo === null ? 0 : (a.x(walkTo) - a.x(arrive!)).toFixed(2) + '%'}"></span></div>
    <div class="lane"><span class="train next ${leave === null ? 'x' : ''}" style="left:${pct(leave ?? a.dep)}"><b>${leave === null ? gone : clock(leave)}</b></span></div>` };
}
function describe(r: Round, open: boolean) {
  const p = picture(r, open);
  if (!open) return t(`If the ${r.a} stays ${mins(r.late)} late and the ${r.d} leaves on time, you have ${mins(Math.abs(p.a.dep - r.late - r.walk))} ${p.a.dep - r.late - r.walk < 0 ? 'too few' : 'to spare'}.`,
    `Bleibt der ${r.a} ${mins(r.late)} verspätet und fährt der ${r.d} pünktlich, hast du ${mins(Math.abs(p.a.dep - r.late - r.walk))} ${p.a.dep - r.late - r.walk < 0 ? 'zu wenig' : 'übrig'}.`);
  return verdict(r);
}
/** Moves the existing bars instead of redrawing them, so the eye can follow what changed. */
function movePicture(r: Round) {
  const box = app.querySelector<HTMLElement>('.picture')!, next = document.createElement('div');
  next.innerHTML = picture(r, true).html;
  box.querySelectorAll<HTMLElement>('.train, .walk').forEach((el, i) => {
    const to = next.querySelectorAll<HTMLElement>('.train, .walk')[i];
    el.style.cssText = to.style.cssText; el.className = to.className; if (el.firstElementChild) el.innerHTML = to.innerHTML;
  });
  box.setAttribute('aria-label', describe(r, true));
}

function verdict(r: Round) {
  const s = spare(r);
  if (r.why === 'arrival cancelled') return t(`Your ${r.a} was cancelled on the way.`, `Dein ${r.a} ist unterwegs ausgefallen.`);
  if (r.why === 'departure cancelled') return t(`The ${r.d} was cancelled.`, `Der ${r.d} ist ausgefallen.`);
  if (s === 0) return t('Made it, on the last second.', 'Geschafft, in letzter Sekunde.');
  return s! > 0 ? t(`Made it, with ${mins(s!)} to spare.`, `Geschafft, mit ${mins(s!)} Luft.`) : t(`Missed it by ${mins(-s!)}.`, `Um ${mins(-s!)} verpasst.`);
}
function reason(r: Round) {
  if (!r.arrReal) return '';
  const now = minutes(r.arr, r.arrReal), change = now - r.late, late = r.depReal ? minutes(r.dep, r.depReal) : null;
  const first = Math.abs(change) < 2 ? t(`Your train stayed about as late as before.`, `Dein Zug blieb etwa gleich spät.`)
    : change < 0 ? t(`Your train caught up ${mins(-change)}.`, `Dein Zug holte ${mins(-change)} auf.`) : t(`Your train lost another ${mins(change)}.`, `Dein Zug verlor weitere ${mins(change)}.`);
  if (late === null) return first;
  return first + ' ' + (late > 0 ? t(`The ${r.d} left ${mins(late)} late.`, `Der ${r.d} fuhr ${mins(late)} später ab.`) : t(`The ${r.d} left on time.`, `Der ${r.d} fuhr pünktlich ab.`));
}

/* ---------- score board ---------- */
function board(g: Game) {
  const res = result(g.rounds, g.answers), n = g.answers.length;
  const row = (name: string, ok: boolean[]) => `<div class="row"><span>${name}</span><ol aria-label="${name}: ${ok.slice(0, n).filter(Boolean).length} ${t('right of', 'richtig von')} ${n}">${g.rounds.map((_, i) => `<li class="${i < n ? (ok[i] ? 'ok' : 'no') : i === n ? 'now' : ''}"></li>`).join('')}</ol><b>${ok.slice(0, n).filter(Boolean).length}</b></div>`;
  return `<div class="board">${row(t('You', 'Du'), res.you)}${row(t('Model', 'Modell'), res.model)}</div>`;
}

/* ---------- screens ---------- */
const other = `<a href="./data.html">${t('What the data shows', 'Was die Daten zeigen')}</a>`;
function show(html: string, focus = true) {
  app.innerHTML = `<main>${html}</main>${footer(other)}`; wireFooter(); scrollTo(0, 0);
  if (focus) app.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
}

function start() {
  const months = monthRange(data.tested);
  const demo = all.find(r => r.why === 'missed' && r.late > 3 && r.late < 9 && spare(r)! >= -4 && minutes(r.arr, r.dep) - r.late - r.walk >= 0) ?? all[0];
  show(`<section class="start"><h1 tabindex="-1">${t('Will I make it?', 'Schaff ich das?')}</h1>
    <p class="lead">${t('Your train is late. Do you still catch the next one? Ten real changes, and a prediction model to beat.', 'Dein Zug ist zu spät. Kriegst du den nächsten noch? Zehn echte Umstiege und ein Prognosemodell als Gegner.')}</p>
    <div class="picture demo" aria-hidden="true">${picture(demo, false).html}</div>
    <button type="button" class="go" id="go">${t('Play today’s ten', 'Die zehn von heute spielen')}</button>
    <p class="small">${t(`Everyone gets the same ten today. All of them happened in ${months}. The model has never seen them either.`, `Alle bekommen heute dieselben zehn. Sie sind im ${months} wirklich passiert. Auch das Modell kennt sie nicht.`)}</p></section>`, false);
  document.getElementById('go')!.onclick = () => begin(today);
  setTimeout(() => { if (app.querySelector('.demo')) movePicture(demo); }, 1400);
}

function begin(day: number | null) {
  const rounds = day !== null ? daily(all, day) : extra(all, Date.now() | 0, new Set([...played, ...daily(all, today).map(r => r.id)]));
  game = { day, rounds, answers: [], open: false }; ask();
}

function ask() {
  const g = game!, i = g.answers.length, r = g.rounds[i];
  g.open = false; played.add(r.id);
  show(`${board(g)}<section class="round"><h2 tabindex="-1">${r.late ? t(`Your ${esc(r.a)} left ${esc(r.prev)} <em>${mins(r.late)} late</em>.`, `Dein ${esc(r.a)} ist in ${esc(r.prev)} <em>${mins(r.late)} zu spät</em> losgefahren.`) : t(`Your ${esc(r.a)} left ${esc(r.prev)} <em>on time</em>.`, `Dein ${esc(r.a)} ist in ${esc(r.prev)} <em>pünktlich</em> losgefahren.`)}</h2>
    <p class="walkinfo">${t(`Next stop is ${esc(r.s)}, where you change. The walk takes ${mins(r.walk)}.`, `Nächster Halt ist ${esc(r.s)}, dort steigst du um. Der Weg dauert ${mins(r.walk)}.`)}</p>
    <div class="posters"><div class="poster arrival"><h3>${t('Arrival', 'Ankunft')}</h3><b>${r.arr}</b><span>${esc(r.a)}</span></div>
      <div class="poster departure"><h3>${t('Departure', 'Abfahrt')}</h3><b>${r.dep}</b><span>${esc(r.d)}</span><small>${esc(r.to)}</small></div></div>
    <figure><div class="picture" role="img" aria-label="${esc(describe(r, false))}">${picture(r, false).html}</div>
      <figcaption>${t('If nothing changes. Dashed line: you reach the platform.', 'Wenn nichts mehr passiert. Gestrichelt: Du bist am Gleis.')}</figcaption></figure>
    <div class="answer" aria-live="polite"><div class="choice"><button type="button" data-said="1">${t('I’ll make it', 'Schaff ich')}</button><button type="button" data-said="0">${t('I’ll miss it', 'Schaff ich nicht')}</button></div></div></section>`);
  app.querySelectorAll<HTMLButtonElement>('[data-said]').forEach(b => (b.onclick = () => reveal(b.dataset.said === '1')));
}

function reveal(said: boolean) {
  const g = game!, r = g.rounds[g.answers.length];
  if (g.open) return;
  g.answers.push({ id: r.id, said }); g.open = true;
  if (g.day !== null) write('today', JSON.stringify({ day: g.day, ids: g.rounds.map(x => x.id), said: g.answers.map(a => a.said) }));
  movePicture(r);
  app.querySelector('figcaption')!.textContent = t(`What happened on ${longDate(r.date)}`, `So war es am ${longDate(r.date)}`);
  const last = g.answers.length === g.rounds.length, right = said === r.made, mright = modelSays(r) === r.made;
  app.querySelector('.answer')!.innerHTML = `<div class="verdict ${r.made ? 'made' : 'missed'}"><p class="big">${esc(verdict(r))}</p><p>${esc(reason(r))}</p>
    <ul><li class="${right ? 'ok' : 'no'}">${right ? t('You were right.', 'Du lagst richtig.') : t('You were wrong.', 'Du lagst falsch.')}</li>
    <li class="${mright ? 'ok' : 'no'}">${t(`The model saw a ${percent(r.p)} chance. That bet was ${mright ? 'right' : 'wrong'}.`, `Das Modell sah ${percent(r.p)} Chance und lag damit ${mright ? 'richtig' : 'falsch'}.`)}</li></ul></div>
    <button type="button" class="go" id="next">${last ? t('See the result', 'Ergebnis ansehen') : t('Next train', 'Nächster Zug')}</button>`;
  app.querySelector('.board')!.outerHTML = board(g);
  app.querySelectorAll('.board .now').forEach(x => x.classList.remove('now'));
  const next = document.getElementById('next')!; next.onclick = () => (last ? end() : ask()); next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function end() {
  const g = game!, res = result(g.rounds, g.answers), d = res.yours - res.models;
  const line = g.rounds.map((_, i) => (res.you[i] ? '🟩' : '🟥')).join('');
  const text = `${t('Will I make it?', 'Schaff ich das?')} ${res.yours}/${PER_GAME}, ${t('model', 'Modell')} ${res.models}/${PER_GAME}\n${line}\nhttps://saheelism.github.io/will-i-make-it/`;
  show(`<section class="end"><h2 tabindex="-1">${d > 0 ? t('You beat the model.', 'Du hast das Modell geschlagen.') : d === 0 ? t('It’s a draw.', 'Unentschieden.') : t('The model won this time.', 'Diesmal hat das Modell gewonnen.')}</h2>
    <p class="score"><span><b>${res.yours}</b>${t('You', 'Du')}</span><span><b>${res.models}</b>${t('Model', 'Modell')}</span></p>
    <p>${t(`${res.caught} of these 10 changes worked. The rounds are picked to be hard; over all changes the model is right far more often.`, `${res.caught} dieser 10 Umstiege haben geklappt. Die Runden sind absichtlich schwer gewählt; über alle Umstiege liegt das Modell viel öfter richtig.`)}</p>
    <div class="actions"><button type="button" class="go" id="share">${t('Share my result', 'Ergebnis teilen')}</button><button type="button" class="second" id="more">${t('Play ten more', 'Zehn weitere spielen')}</button></div><p id="shared" class="small" role="status"></p>
    <table><caption>${t('Your ten changes', 'Deine zehn Umstiege')}</caption><thead><tr><th scope="col">${t('Change at', 'Umstieg in')}</th><th scope="col">${t('What happened', 'Was passierte')}</th><th scope="col">${t('You', 'Du')}</th><th scope="col">${t('Model', 'Modell')}</th></tr></thead><tbody>${g.rounds.map((r, i) => `<tr><td lang="de">${esc(r.s)}</td><td>${esc(verdict(r))}</td>${[res.you[i], res.model[i]].map(ok => `<td class="${ok ? 'ok' : 'no'}"><span class="sr">${ok ? t('right', 'richtig') : t('wrong', 'falsch')}</span></td>`).join('')}</tr>`).join('')}</tbody></table>
    <p><a href="./data.html">${t('See what two million changes show', 'Was zwei Millionen Umstiege zeigen')}</a></p></section>`);
  document.getElementById('more')!.onclick = () => begin(null);
  document.getElementById('share')!.onclick = async () => {
    const say = (s: string) => (document.getElementById('shared')!.textContent = s);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); say(t('Copied. Paste it anywhere.', 'Kopiert. Jetzt irgendwo einfügen.')); }
    } catch (e) { if ((e as Error).name !== 'AbortError') say(text); }
  };
}

addEventListener('keydown', e => {
  if (!game || game.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const b = e.key === 'ArrowLeft' ? 0 : e.key === 'ArrowRight' ? 1 : -1;
  const list = app.querySelectorAll<HTMLButtonElement>('[data-said]'); if (b >= 0 && list.length) list[b].focus();
});

const before = saved(), ten = daily(all, today);
if (before && before.said.length && before.ids.join() === ten.map(r => r.id).join()) {
  game = { day: today, rounds: ten, answers: before.said.map((said, i) => ({ id: ten[i].id, said })), open: false };
  ten.forEach(r => played.add(r.id));
  if (before.said.length >= ten.length) end(); else ask();
} else start();

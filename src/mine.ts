/** Saved changes: today's chance at a glance, and one tap to say how late the train is. */
import { esc, mins, t } from './i18n.ts';
import { odds, safe, type Development, type Lines } from './odds.ts';
import { keepMine, mine, type Saved } from './state.ts';
import { development, linesOf, stations, type Station } from './stations.ts';
import { mood, moodText, question, shortName, walkHere } from './words.ts';
import { load } from './check.ts';

export async function mount(el: HTMLElement) {
  let list = mine();
  if (!list.length) {
    el.innerHTML = `<section class="empty"><h1 tabindex="-1">${t('My changes', 'Meine Umstiege')}</h1><p class="lead">${t('Save the changes you make often. Next time your train is late, you open this page, tap how late, and know if you can stay seated or have to run.', 'Merke dir Umstiege, die du oft machst. Ist dein Zug das nächste Mal zu spät, öffnest du diese Seite, tippst die Verspätung an und weißt, ob du ruhig bleiben kannst oder rennen musst.')}</p><a class="go" href="#check">${t('Set up a change', 'Umstieg einrichten')}</a></section>`;
    return;
  }
  el.innerHTML = `<h1 tabindex="-1">${t('My changes', 'Meine Umstiege')}</h1><p class="small">${t('Late today? Tap plus. The highest number is your safest option.', 'Heute zu spät? Tippe auf Plus. Die höchste Zahl ist deine sicherste Wahl.')}</p><ul class="cards"></ul>`;
  const ul = el.querySelector('ul')!; let dev: Development, base = new Map<string, Station>(); const data = new Map<string, Lines>();
  const card = (s: Saved) => {
    const l = data.get(s.eva), walk = s.walk ?? walkHere(base.get(s.eva), l, s); let n: number | null = null, more = '';
    if (l && dev) { const o = odds(question(s, walk), l, dev); n = Math.round(o.p * 100); const q = safe(o.at, walk); more = n >= q.of100 ? moodText(mood(n)) : `${moodText(mood(n))}. ${t(`Safe from ${mins(q.minutes)}.`, `Sicher ab ${mins(q.minutes)}.`)}`; }
    return `<li data-id="${esc(s.id)}" ${n === null ? '' : `data-mood="${mood(n)}"`}><button type="button" class="opens"><b class="num">${n ?? '–'}</b><span class="what"><b>${esc(s.station)}</b><span>${esc(shortName(s.a))} ${t('to', 'zu')} ${esc(shortName(s.d))}, ${mins(s.change)}</span><span class="says">${more}</span></span></button>
      <div class="tens" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => `<i class="${n !== null && i < Math.round(n / 5) ? 'on' : ''}"></i>`).join('')}</div>
      <div class="today"><span>${s.way && s.late ? t(`${mins(s.late)} late today`, `Heute ${mins(s.late)} zu spät`) : t('Usual day', 'Normaler Tag')}</span><button type="button" data-late="-1" aria-label="${t('One minute less late', 'Eine Minute weniger zu spät')}" ${s.way ? '' : 'disabled'}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12"/></svg></button><button type="button" data-late="1" aria-label="${t('One minute later', 'Eine Minute später')}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12"/></svg></button><button type="button" class="drop">${t('Remove', 'Entfernen')}</button></div></li>`;
  };
  const show = () => { ul.innerHTML = list.map(card).join(''); };
  show();
  ul.onclick = e => {
    const b = (e.target as Element).closest('button'), id = (e.target as Element).closest('li')?.dataset.id, s = list.find(x => x.id === id); if (!b || !s) return;
    if (b.classList.contains('opens')) { load(s); location.hash = '#check'; return; }
    if (b.classList.contains('drop')) { list = list.filter(x => x !== s); keepMine(list); if (list.length) show(); else void mount(el); return; }
    const step = Number(b.dataset.late), late = Math.min(60, (s.way ? s.late : 0) + step);       // below zero: back to a usual day
    const next: Saved = late < 0 || (step < 0 && s.late === 0) ? { ...s, way: false, late: 0 } : { ...s, way: true, late };
    list = list.map(x => (x === s ? next : x)); show();                                          // for today only, so it is not saved
    ul.querySelector<HTMLElement>(`[data-id="${CSS.escape(s.id)}"] [data-late="${step}"]:not(:disabled)`)?.focus();
  };
  try {
    const [d, all] = await Promise.all([development(), stations()]); dev = d; base = new Map(all.map(s => [s.eva, s]));
    await Promise.all([...new Set(list.map(s => s.eva))].map(async e => { const l = await linesOf(e); if (l) data.set(e, l); })); if (el.isConnected) show();
  } catch { el.querySelector('.small')!.textContent = t('No connection. The numbers could not be loaded.', 'Keine Verbindung. Die Zahlen konnten nicht geladen werden.'); }
}

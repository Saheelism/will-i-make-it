/** Full-height panels for choosing a station or a line. */
import { esc, t } from './i18n.ts';
import type { Kind, Lines } from './odds.ts';
import { search, stations, type Station } from './stations.ts';
import { keepRecent, recent } from './state.ts';
import { lineName, places, sortLines } from './words.ts';

function open(title: string, body: string): HTMLDialogElement {
  const d = document.createElement('dialog'); d.className = 'sheet'; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="sheethead"><h2>${title}</h2><button type="button" class="close" aria-label="${t('Close', 'Schließen')}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16"/></svg></button></div>${body}`;
  document.body.append(d); d.showModal(); d.querySelector<HTMLButtonElement>('.close')!.onclick = () => d.close();
  d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('close', () => d.remove()); return d;
}

export function pickStation(done: (s: Station) => void) {
  const d = open(t('Where do you change?', 'Wo steigst du um?'), `<input type="search" id="find" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="${t('Station', 'Bahnhof')}" aria-label="${t('Station', 'Bahnhof')}"><p class="hint" role="status"></p><ul class="results"></ul>`);
  const input = d.querySelector('input')!, list = d.querySelector('ul')!, hint = d.querySelector<HTMLElement>('.hint')!; let all: Station[] = [], now: Station[] = [];
  const choose = (s: Station) => { keepRecent([s.eva, s.name, s.walk]); d.close(); done(s); };
  const show = () => {
    const text = input.value.trim(), last = recent().map(([eva, name, walk]) => ({ eva, name, walk, split: false, key: '' }));
    now = text ? search(all, text) : [...last, ...all.filter(s => !last.some(l => l.eva === s.eva)).slice(0, 25)];
    hint.textContent = text && all.length && !now.length ? t('No station with that name. Try only the town.', 'Kein Bahnhof mit diesem Namen. Versuch nur den Ort.') : text ? '' : last.length ? t('Your last stations first', 'Deine letzten Bahnhöfe zuerst') : t('Big stations, or type a name', 'Große Bahnhöfe, oder tippe einen Namen');
    list.innerHTML = now.map((s, i) => `<li><button type="button" data-i="${i}">${esc(s.name)}</button></li>`).join('');
  };
  list.onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-i]'); if (b) choose(now[Number(b.dataset.i)]); };
  input.oninput = show; input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim() && now[0]) { e.preventDefault(); choose(now[0]); } };
  stations().then(s => { all = s; show(); }).catch(() => (hint.textContent = t('The station list could not be loaded. Check your connection and open this again.', 'Die Bahnhofsliste lädt nicht. Prüfe die Verbindung und öffne das Feld noch einmal.')));
  show(); input.focus();
}

export function pickLine(side: 'a' | 'd', lines: Lines, chosen: string, done: (name: string) => void) {
  const names = sortLines(lines, side), group = (k: Kind, title: string) => {
    const own = names.filter(n => lines[n].k === k), any = '*' + k; if (!own.length && !lines[any]?.[side]) return '';
    return `<h3>${title}</h3><ul class="lines"><li><button type="button" class="any" data-n="${any}" aria-pressed="${chosen === any}">${lineName(any)}</button></li>${own.map(n => `<li><button type="button" data-n="${esc(n)}" aria-pressed="${chosen === n}"><b>${esc(n)}</b>${side === 'd' && places(lines[n]) ? `<span>${esc(places(lines[n]))}</span>` : ''}</button></li>`).join('')}</ul>`;
  };
  const d = open(side === 'a' ? t('Which train brings you there?', 'Welcher Zug bringt dich hin?') : t('Which train do you change to?', 'In welchen Zug steigst du um?'), `<div class="${side === 'a' ? 'from' : 'onto'}">${group('R', t('Regional', 'Regional'))}${group('L', t('Long-distance', 'Fernverkehr'))}${group('S', 'S-Bahn')}</div>`);
  d.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-n]'); if (b) { d.close(); done(b.dataset.n!); } });
}

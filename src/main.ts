import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import * as check from './check.ts';
import * as mine from './mine.ts';
import { footer, t, wireFooter } from './i18n.ts';

const icon = { check: '<path d="M3 7h9.5a3 3 0 0 1 3 3v1M21 17h-9.5a3 3 0 0 1-3-3v-1"/><path d="M12.5 9.5l3 3 3-3"/>', mine: '<path d="M6 3.5h12v17l-6-4.5-6 4.5z"/>', play: '<path d="M4 20v-6M12 20V4M20 20v-9"/>' };
const tabs = [['check', t('Check', 'Prüfen')], ['mine', t('My changes', 'Meine Umstiege')], ['play', t('Daily ten', 'Tägliche zehn')]] as const;
document.title = t('Will I make it? Check your change of trains', 'Schaff ich das? Prüfe deinen Umstieg');
document.getElementById('app')!.innerHTML = `<header class="top"><a class="name" href="#check">${t('Will I make it?', 'Schaff ich das?')}</a><nav class="tabs" aria-label="${t('Main', 'Hauptmenü')}">${tabs.map(([id, name]) => `<a href="#${id}" data-tab="${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon[id]}</svg><span>${name}</span></a>`).join('')}</nav></header>
<main></main>${footer(`<a href="./data.html">${t('What the data shows', 'Was die Daten zeigen')}</a><a href="./planner.html">${t('For planners', 'Für die Planung')}</a>`)}`;
wireFooter();

let turn = 0;
async function route(first = false) {
  const hash = location.hash.slice(1), tab = hash === 'mine' || hash === 'play' ? hash : 'check', mine_ = ++turn;
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach(a => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const old = document.querySelector('main')!, el = document.createElement('main'); el.className = tab; old.replaceWith(el); scrollTo(0, 0);
  if (tab === 'check') void check.mount(el); else if (tab === 'mine') void mine.mount(el);
  else { const play = await import('./play.ts'); if (mine_ === turn) play.mount(el); }
  if (!first && mine_ === turn) el.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
}
addEventListener('hashchange', () => void route());
void route(true);
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => { /* works without it, only not offline */ });

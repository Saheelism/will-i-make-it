export type Lang = 'en' | 'de';
export function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export function write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private mode: the game works without it */ } }

const asked = new URLSearchParams(location.search).get('lang') ?? read('lang') ?? navigator.language;
export const lang: Lang = asked.startsWith('de') ? 'de' : 'en';
document.documentElement.lang = lang;
/** English and German side by side, so no translation can be forgotten. */
export const t = (en: string, de: string) => (lang === 'de' ? de : en);
export function switchLang() {
  write('lang', lang === 'de' ? 'en' : 'de');
  const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u);
  if (u.href === location.href) location.reload();
}
export const number = (n: number, digits = 0) => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const percent = (x: number, digits = 0) => number(x * 100, digits) + (lang === 'de' ? '\u00a0%' : '%');
export const longDate = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const monthName = (ym: string) => new Date(ym + '-15T12:00').toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { month: 'long', year: 'numeric' });
export const mins = (n: number) => lang === 'de' ? `${n} ${n === 1 ? 'Minute' : 'Minuten'}` : `${n} ${n === 1 ? 'minute' : 'minutes'}`;
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Names as people write them: "Neustadt(Weinstr)Hbf" becomes "Neustadt (Weinstr) Hbf". */
export const nice = (s: string) => s.replace(/(\S)\(/g, '$1 (').replace(/\)(\p{L})/gu, ') $1');
/** "October and November 2026" */
export function monthRange(list: string[]) {
  const same = new Set(list.map(m => m.slice(0, 4))).size === 1;
  return list.map((m, i) => (same && i < list.length - 1 ? monthName(m).replace(/ \d{4}$/, '') : monthName(m))).join(t(' and ', ' und '));
}

export const footer = (other: string) => `<footer>
  <nav>${other}<a href="https://github.com/Saheelism/will-i-make-it">${t('Code on GitHub', 'Code auf GitHub')}</a><button type="button" class="link" id="lang" lang="${lang === 'de' ? 'en' : 'de'}">${lang === 'de' ? 'English' : 'Deutsch'}</button></nav>
  <p>${t('Train data: Deutsche Bahn', 'Zugdaten: Deutsche Bahn')}, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, ${t('collected by', 'gesammelt von')} <a href="https://huggingface.co/datasets/piebro/deutsche-bahn-data">piebro</a>, ${t('cleaned and combined for this tool. A student project by <a href="https://saheelism.github.io/">Saheel Khirodkar</a>, not connected with Deutsche Bahn. No cookies, no tracking.', 'für dieses Werkzeug bereinigt und verknüpft. Ein Studienprojekt von <a href="https://saheelism.github.io/">Saheel Khirodkar</a>, ohne Verbindung zur Deutschen Bahn. Keine Cookies, kein Tracking.')}</p>
</footer>`;
export const wireFooter = () => document.getElementById('lang')?.addEventListener('click', switchLang);

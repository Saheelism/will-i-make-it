/** The platform with 100 travellers. One figure stands for one of 100 tries: on the yellow train, or left behind. */
import { esc } from './i18n.ts';
const NS = 'http://www.w3.org/2000/svg';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const noise = Array.from({ length: 100 }, (_, i) => ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1);

export function scene(box: HTMLElement) {
  let W = 0, count = 0, cols = 25, size = 1, cw = 13, rh = 21, H = 300, timers: number[] = [], first = true, a = '', d = '';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('role', 'img'); box.append(svg);
  let people: SVGGElement[] = [];
  const seat = (i: number) => ({ x: 26 + (i % cols) * cw + cw / 2, y: trainY() + 27 * size + rh / 2 + 1 + Math.floor(i / cols) * rh + (Math.floor(i / cols) >= rows() / 2 ? 6 : 0) });
  const stand = (i: number) => { const j = 99 - i; return { x: 26 + (j % cols) * cw + cw / 2, y: 62 * size + Math.floor(j / cols) * rh + 6 }; };
  const rows = () => 100 / cols, trainY = () => 62 * size + rows() * rh + 16;
  const put = (g: SVGGElement, p: { x: number; y: number }) => { g.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) scale(${size.toFixed(3)})`; };

  function draw() {
    W = box.clientWidth; if (!W) return;
    cols = W >= 620 ? 50 : 25; cw = (W - 64) / cols; size = Math.min(1.5, cw / 13); rh = 21 * size;
    const ty = trainY(), th = 27 * size + rows() * rh + 22; H = ty + th + 14;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
    const half = (rows() / 2) * rh, band = (y: number) => `<rect class="glass" x="16" y="${y}" width="${W - 48}" height="${half + 2}" rx="5"/>`;
    const doors = [.2, .48, .76].map(f => `<rect class="door" x="${W * f}" y="${10 * size}" width="${20 * size}" height="${40 * size}" rx="2"/>`).join('');
    svg.innerHTML = `<g class="arriving"><path class="white" d="M-10 ${4 * size}H${W * .9 - 26}q24 0 26 ${26 * size}v${20 * size}H-10z"/><rect class="pane" x="-10" y="${14 * size}" width="${W * .9 - 30}" height="${13 * size}"/>${doors}
        <rect class="sign" x="${W * .27}" y="${12 * size}" width="${Math.min(W * .28 - 26 * size, 150)}" height="${17 * size}" rx="2"/><text class="led" x="${W * .27 + Math.min(W * .28 - 26 * size, 150) / 2}" y="${24.5 * size}" text-anchor="middle" font-size="${12 * size}"></text></g>
      <path class="edge" d="M0 ${54 * size}H${W}M0 ${ty - 7}H${W}"/>
      <g class="leaving"><path class="yellow" d="M-10 ${ty}H${W - 44}q30 2 36 ${th * .55}v${th * .45}H-10z"/><rect class="sign" x="16" y="${ty + 5 * size}" width="${W - 74}" height="${19 * size}" rx="2"/><text class="led dep" x="${16 + 8}" y="${ty + 19 * size}" font-size="${13 * size}"></text>
        ${band(ty + 27 * size)}${band(ty + 27 * size + half + 6)}</g>
      <g class="again" transform="translate(${W - 21} ${26 * size})"><path d="M7.5 -4.5A8.5 8.5 0 1 0 8.5 1.5M8.5 -9v5h-5"/></g>
      <g class="people">${noise.map(() => '<g class="p"><circle cy="-6.6" r="2.7"/><path d="M-3.5 -1.6q0-1.6 1.6-1.6h3.8q1.6 0 1.6 1.6v4.8h-1.5v5.3h-1.6v-4.6h-.6v4.6h-1.6v-5.3h-1.7z"/></g>').join('')}</g>`;
    people = [...svg.querySelectorAll<SVGGElement>('.p')]; names(a, d); settle();
  }
  function settle() { people.forEach((g, i) => { const on = i < count; g.classList.toggle('on', on); put(g, on ? seat(i) : stand(i)); }); }
  function names(arriving: string, leaving: string) {
    a = arriving; d = leaving; const t = svg.querySelectorAll('.led'); if (!t.length) return;
    t[0].textContent = arriving; const most = Math.floor((W - 90) / (6.9 * size)); t[1].innerHTML = esc(leaving.length > most ? leaving.slice(0, most - 1).trimEnd() + '…' : leaving);
  }
  /** Everybody gets off and tries again. */
  function run(after?: () => void) {
    timers.forEach(clearTimeout); timers = [];
    if (calm() || !W) { settle(); after?.(); return; }
    svg.classList.add('still');
    people.forEach((g, i) => { g.classList.remove('on'); g.style.opacity = '0'; put(g, { x: W * [.2, .48, .76][i % 3] + 10 * size, y: 36 * size }); g.style.transitionDelay = `${(noise[i] * 480).toFixed(0)}ms`; });
    void svg.getBoundingClientRect(); svg.classList.remove('still');
    people.forEach((g, i) => { g.style.opacity = '1'; put(g, stand(i)); });
    timers.push(window.setTimeout(() => { people.forEach((g, i) => { g.style.transitionDelay = `${(i < count ? noise[99 - i] * 420 : 0).toFixed(0)}ms`; }); settle(); }, 850));
    timers.push(window.setTimeout(() => { people.forEach(g => (g.style.transitionDelay = '0ms')); after?.(); }, 1850));
  }
  new ResizeObserver(() => { if (Math.abs(box.clientWidth - W) > 1) { timers.forEach(clearTimeout); draw(); } }).observe(box);
  draw();
  return {
    names, run,
    set(n: number, text: string) { count = n; svg.setAttribute('aria-label', text); if (first) { first = false; run(); } else settle(); },
  };
}

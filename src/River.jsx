import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ALL, CROSSINGS, MODES, P, STORIES, colour, dates, isCalm, nameParts, real, short, strands } from './data.js';
import { ends, layout, nearest, size, spotOn } from './layout.js';
import { useSize } from './hooks.js';

const ruler = document.createElement('canvas').getContext('2d'), widths = new Map;
const widthOf = text => {                                     // how wide a family name is, for each pixel of type size
  if (!widths.has(text)) { ruler.font = `100px ${getComputedStyle(document.body).fontFamily}`; widths.set(text, ruler.measureText(text).width / 100); }
  return widths.get(text);
};
const r1 = v => Math.round(v * 10) / 10;

/* neighbouring threads of one colour are drawn as a single ribbon */
const runsBy = mode => new Map(ALL.map(({ n }) => {
  const out = [];
  strands.get(n).forEach((m, i) => { const p = P.get(m), key = MODES[mode].of(p), last = out.at(-1); if (last?.key === key) last.to = i + 1; else out.push({ key, ink: colour(p, mode), from: i, to: i + 1 }); });
  return [n, out];
}));

function ribbons(plan, at, runs, only) {                      // one path for each colour and strength, the banks around them, and the current within
  const paths = new Map; let banks = '', flow = ''; const add = (ink, faint, d) => { const k = `${ink} ${faint ? 0 : 1}`; paths.set(k, (paths.get(k) || '') + d); };
  for (const n of at.keys()) {
    const [a, b] = ends(plan, at, n), all = size(n); if (b.y - a.y < 1 || !(a.w || b.w)) continue;
    const mid = (b.y - a.y) / 3, list = strands.get(n), at0 = list.indexOf(plan.focus), below = at0 >= 0 && n !== plan.focus;
    const own = below ? [at0 - strands.get(plan.focus).indexOf(plan.focus), 0] : null; if (own) own[1] = own[0] + size(plan.focus);
    const strip = (from, to, ink, faint) => {
      if (to <= from) return;
      const side = e => { const w = Math.max(e.w * (to - from) / all + .3, 1.3), c = e.x - e.w / 2 + e.w * (from + to) / 2 / all; return [r1(c - w / 2), r1(c + w / 2)]; };
      const [l0, r0] = side(a), [l1, r1_] = side(b), y0 = r1(a.y), y1 = r1(b.y), c0 = r1(a.y + mid), c1 = r1(b.y - mid);
      const d = `M${l0} ${y0}C${l0} ${c0} ${l1} ${c1} ${l1} ${y1}H${r1_}C${r1_} ${c1} ${r0} ${c0} ${r0} ${y0}Z`; add(ink, faint, d); if (faint) return;
      banks += d;
      for (let i = 1, k = Math.floor((r0 - l0 + r1_ - l1) / 18); i < k; i++) { const x0 = r1(l0 + (r0 - l0) * i / k), x1 = r1(l1 + (r1_ - l1) * i / k); flow += `M${x0} ${y0}C${x0} ${c0} ${x1} ${c1} ${x1} ${y1}`; }
    };
    for (const { key, ink, from, to } of runs.get(n)) {
      const dim = only !== undefined && key !== only;
      if (own) { strip(from, Math.min(to, own[0]), ink, true); strip(Math.max(from, own[0]), Math.min(to, own[1]), ink, dim); strip(Math.max(from, own[1]), to, ink, true); }
      else strip(from, to, ink, dim || !plan.mine.has(n));
    }
  }
  return { paths: [...paths].sort(([a], [b]) => a.slice(-1) - b.slice(-1)), banks, flow };
}

/* When the plan changes, everyone glides from where they were on the screen to where they now belong. */
function useGlide(plan, box) {
  const [now, setNow] = useState(null), shown = useRef(null), scroll = useRef(0);
  useLayoutEffect(() => {
    if (!plan) return;
    const old = shown.current, el = box.current, show = at => setNow(shown.current = { plan, at });
    if (old && old.plan.focus === plan.focus && old.plan.whole === plan.whole) return show(plan.at);     // only the window changed
    const was = scroll.current;
    el.scrollTop = plan.whole ? 0 : plan.at.get(plan.focus).y - el.clientHeight * (plan.focus > 1 ? .72 : .86); scroll.current = el.scrollTop;
    if (!old || isCalm() || document.hidden) return show(plan.at);
    const lift = el.scrollTop - was; let id, t0;
    const step = now => {
      t0 ??= now; const u = Math.min(1, (now - t0) / 600), e = 1 - (1 - u) ** 3; if (u === 1) return show(plan.at);
      const to = new Map; for (const [n, b] of plan.at) { const a = old.at.get(n), mix = k => a[k] + (b[k] - a[k]) * e; to.set(n, { x: mix('x'), y: b.y + (a.y + lift - b.y) * (1 - e), w: mix('w'), col: b.col }); }
      show(to); id = requestAnimationFrame(step);
    };
    step(performance.now());
    return () => cancelAnimationFrame(id);
  }, [plan]);
  return [now?.plan === plan ? now.at : plan?.at, () => { scroll.current = box.current.scrollTop; }];
}

const SHIP = 'm-.7-7v7h-4.7zm1.4 2v6h4.2zm-7.7 7.3h14l-2.4 4h-9.2z', PALE = { confirmed: 1, likely: .7, possible: .45 };

export function River({ n, whole, mode, only }) {
  const box = useRef(null), [W, H] = useSize(box);
  const plan = useMemo(() => W ? layout(n, W, H, whole) : null, [n, W, H, whole]), runs = useMemo(() => runsBy(mode), [mode]);
  const [at, onScroll] = useGlide(plan, box);
  const water = useMemo(() => at && ribbons(plan, at, runs, only), [at, runs, only]);
  const step = plan?.scale > 3 ? 25 : 100, years = []; if (plan) for (let t = Math.ceil((plan.top + 4) / step) * step; plan.y(t) < plan.height; t += step) years.push(t);
  const ships = at ? CROSSINGS.filter(c => plan.mine.has(c.n)).map(c => [c, spotOn(plan, at, c.p, c.year)]).filter(([, s]) => s) : [];
  const tap = e => {                                          // a ship under the finger, or else a thread
    if (e.target.closest('a')) return;
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, far = ([, s]) => Math.hypot(s[0] - x, s[1] - y), ship = ships.filter(s => far(s) < 16).sort((a, b) => far(a) - far(b))[0], m = nearest(plan, x, y);
    if (ship) location.hash = `a-${ship[0].n}-arrival`; else if (m) location.hash = `a-${real(m)}`;
  };
  const still = at === plan?.at, dots = (keep, r) => ALL.filter(keep).map(p => at.get(p.n)).map(({ x, y }) => `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('');
  const named = new Set(plan?.names);
  return <div className="river" ref={box} onScroll={onScroll}>
    {at && <div className="water" style={{ height: plan.height }}>
      <svg width={W} height={plan.height} onClick={tap} role="group" aria-label="Every thread begins at a birth and runs down, child by child, to today.">
        <g className="years">{years.map(t => <path key={t} d={`M0 ${r1(plan.y(t))}H${W}`} />)}</g>
        <path className="bank" d={water.banks} /><path className="bank near" d={water.banks} />
        {water.paths.map(([k, d]) => <path key={k} d={d} fill={`var(${k.slice(0, -2)})`} opacity={k.endsWith('0') ? .22 : 1} />)}
        <path className="flow" d={water.flow} />
        <g className="years">{years.map(t => <text key={t} x="6" y={r1(plan.y(t)) - 4}>{t}</text>)}</g>
        {still && !whole && <>
          <path className="dot" d={dots(p => plan.mine.has(p.n) && !named.has(p.n) && !p.est, 2.4)} />
          <path className="dot guess" d={dots(p => plan.mine.has(p.n) && !named.has(p.n) && p.est, 2.4)} />
          <path className="speck" d={STORIES.filter(s => plan.mine.has(s.n)).map(s => spotOn(plan, at, s.p, s.year)).filter(Boolean).map(([x, y]) => `M${r1(x)} ${r1(y)}h.01`).join('')} />
        </>}
        {still && ships.map(([c, [x, y]], i) => <a key={i} href={`#a-${c.n}-arrival`}><title>{`${short(c.p)}, ${c.when}`}</title><path className="ship" opacity={PALE[c.sure]} transform={`translate(${r1(x)} ${r1(y)})`} d={`M0 0${SHIP}`} /></a>)}
      </svg>
      {plan.names.map(m => {
        const p = P.get(real(m)), { x, y, col } = at.get(m), me = m === n, { given, family, note } = nameParts(p), wide = me ? Math.min(190, col - 12) : Math.min(150, col - 4);
        return <a key={m} href={`#a-${p.n}`} className={`name${me ? ' me' : plan.mine.has(m) ? '' : ' aside'}`} aria-current={me || undefined}
          style={{ '--k': `var(${colour(P.get(m), mode)})`, maxWidth: wide, '--fit': `${Math.min(me ? 21 : 17, (wide - (me ? 32 : 13)) / widthOf(family))}px`, transform: `translate(${x}px,${y}px) translate(-50%,-50%)` }}>
          {given && <span>{given}</span>}<b>{family}</b>{note && <span>{note}</span>}{!whole && p.status !== 'living' && <small>{p.b || p.d ? dates(p) : `about ${p.x}`}</small>}</a>;
      })}
    </div>}
  </div>;
}

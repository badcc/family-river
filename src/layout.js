/* Where everyone goes. Time runs down the page; each person gets a column, shared out among the ancestors above them.
   A name is shown when its column is wide enough, so names never compete with each other or with anything else.
   The whole river is too small for that, and names the four grandparents its colours stand for. */
import { P, FIRST, T1, strands, parents, carrier } from './data.js';

const COLUMN = 80;                                            // the narrowest column that holds a name
const YEAR = 5.5, SIDE = 104;                                 // pixels to a year, and the room for a husband or wife at the edge
const size = n => strands.get(n).length;

const need = (n, gens) => gens < 1 ? COLUMN : Math.max(COLUMN, parents(n).reduce((sum, m) => sum + need(m, gens - 1), 0));   // the width that names everyone this many generations up
function share(w, father, mother, gens) {                     // the father's part of a column
  const a = size(father), b = size(mother), fa = need(father, gens), fb = need(mother, gens);
  if (w >= fa + fb) return Math.min(w - fb, Math.max(fa, w * Math.sqrt(a) / (Math.sqrt(a) + Math.sqrt(b))));
  if (w >= COLUMN + 8) return a >= b ? COLUMN : w - COLUMN;    // room for one name: the longer line keeps it
  return Math.min(w * .85, Math.max(w * .15, w * a / (a + b)));
}

export function layout(focus, W, H, whole) {
  const ids = strands.get(focus), top = whole ? FIRST - 12 : Math.min(...ids.map(n => P.get(n).x)) - 14;
  const scale = whole ? (H - 60) / (T1 - top) : YEAR, y = t => (t - top) * scale;
  const at = new Map, names = [], put = (n, x, yy, w, most) => at.set(n, { x, y: yy, col: w, w: Math.max(1.5, Math.min(size(n) * 5, w * .34, most)) });
  let full = 1; while (full < 6 && need(focus, full + 1) <= W) full++;      // whole generations there is room to name
  const climb = (n, x0, w, gens) => {
    put(n, x0 + w / 2, y(P.get(n).x), w, 84);
    if (n === focus || (whole ? P.get(n).gen === 3 : w >= COLUMN)) names.push(n);
    const [a, b] = parents(n); if (!a) return;
    if (!b) return climb(a, x0, w, gens - 1);
    const f = share(w, a, b, gens - 1); climb(a, x0, f, gens - 1); climb(b, x0 + f, w - f, gens - 1);
  };
  climb(focus, 0, W, full);
  for (let n = focus; n > 1; n >>= 1) {                       // below: the way down to today, each husband or wife beside it, their own family folded away
    const other = n ^ 1, here = at.get(n).y, x = W / 2 + (other > n ? 1 : -1) * Math.min(W / 2 - SIDE / 2, 230);
    if (P.has(other)) { for (const m of strands.get(other)) put(m, x, here, 0, 0); put(other, x, here, SIDE, 26); names.push(other); at.get(n).col = W - 2 * SIDE; }
    put(n >> 1, W / 2, y(P.get(n >> 1).x), W, 84); names.push(n >> 1);
  }
  return { focus, whole, at, names, y, top, scale, height: Math.max(H, y(T1)), mine: new Set(ids) };
}

/* a thread's middle, part of the way (0 to 1) from a person's birth to their child's. The same curve the ribbons are drawn with. */
const slot = (at, n) => {                                     // where someone's threads join their child's: father's side, the child, mother's side
  const kid = at.get(n >> 1), all = size(n >> 1), off = n % 2 ? all - size(n) : 0;
  return { x: kid.x - kid.w / 2 + kid.w * (off + size(n) / 2) / all, y: kid.y, w: kid.w * size(n) / all };
};
export const ends = (plan, at, n) => [at.get(n), n > 1 ? slot(at, n) : { ...at.get(1), y: plan.height }];
export const along = (a, b, u) => a.x + (b.x - a.x) * u * u * (3 - 2 * u);
export const spotOn = (plan, at, p, year) => {                // where a year falls on someone's thread
  const c = carrier(p, year), [a, b] = ends(plan, at, c.n); if (b.y - a.y < 2) return null;
  const to = c.n > 1 ? P.get(c.n >> 1).x : T1, u = Math.min(1, Math.max(0, (year - c.x) / (to - c.x)));
  return [along(a, b, u), a.y + (b.y - a.y) * u];
};
export function nearest(plan, x, y) {                         // whose thread is under a finger
  let best = null, gap = 26;
  for (const n of plan.at.keys()) {
    const [a, b] = ends(plan, plan.at, n); if (y < a.y - 12 || y > b.y || b.y - a.y < 2) continue;
    const u = Math.max(0, (y - a.y) / (b.y - a.y)), d = Math.abs(along(a, b, u) - x) - (a.w + (b.w - a.w) * u) / 2;
    if (d < gap) { gap = d; best = n; }
  }
  return best;
}
export { size };

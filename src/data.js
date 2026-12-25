/* The family, read from the files beside the page, and the facts every view needs about it. */
import { NEEDED, OPTIONAL, read } from './read.js';

const get = async url => { const r = await fetch(url); return r.ok ? r.text() : undefined; };
async function load() {
  const names = [...NEEDED, ...OPTIONAL], texts = await Promise.all(names.map(get));
  const files = Object.fromEntries(names.map((n, i) => [n, texts[i]]).filter(([, t]) => t !== undefined));
  const { data, errors } = read(files); if (!data) throw Error(errors.join('\n'));
  return [data, Object.keys(data.places).length ? await fetch(new URL('world.json', import.meta.url)).then(r => r.json()) : null];
}
export const [DATA, WORLD] = await load().catch(e => { document.getElementById('root').textContent = `This family can't be shown. ${e.message}`; throw e; });
document.title = DATA.title;

export const P = new Map(DATA.people.map(p => [p.n, p])), ALL = [...P.values()], ME = P.get(1);
export const STORIES = DATA.stories, CROSSINGS = DATA.crossings, PLACES = DATA.places, BORDERS = DATA.borders;
export const ARRIVALS = { heading: 'Arrival', note: 'Ship: an arrival, paler when less certain.', ...DATA.arrivals };

export const unknown = p => /unidentified/.test(p.name);
export const real = n => P.get(n)?.same || n;                 // one person can fill two places in the tree
export const short = p => p.name.replace(/ \([^)]*\)/g, '').replace(/^Parents of .*/, 'Her parents, unidentified').replace(/^Wife of .*/, 'His wife, unidentified');
export const nameParts = p => {                                // "Jón Hallsson of Akureyri": Jón, Hallsson, of Akureyri
  const [, name, note = ''] = short(p).replace(/"([^"]*)"/g, '“$1”').match(/^(.*?)(?:(?:, | (?=of ))(.*))?$/), [, given = '', family] = name.match(/^(?:(.*?) )?(\S+(?: (?:Jr\.?|Sr\.?|V|I{1,3}))?)$/);
  return { given, family, note };
};
export const called = p => p.called || p.name.split(' ')[0];
export const dates = p => p.status === 'living' ? 'Living' : p.b && p.d ? `${p.b}–${p.d}` : p.b ? `born ${p.b}` : p.d ? `died ${p.d}` : 'dates not recorded';
export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* threads: one for each place in the tree, father's side first, so that a person's own family always sits together */
export const strands = new Map;
(function walk(n) {
  const p = P.get(n); if (!p) return [];
  const list = p.same ? [n] : [...walk(2 * n), n, ...walk(2 * n + 1)];
  strands.set(n, list); return list;
})(1);
export const parents = n => P.get(n).same ? [] : [2 * n, 2 * n + 1].filter(m => P.has(m));
export const wayDown = n => { const out = []; while (n >>= 1) out.push(n); return out; };
export const places = n => ALL.filter(p => real(p.n) === n).map(p => p.n);   // every place in the tree that one person fills
export const FIRST = Math.min(...ALL.map(p => p.x)), T1 = Math.max(new Date().getFullYear(), ME.x + 27) + 1;
export const carrier = (p, t) => { let n = p.n; while (n > 1 && P.get(n >> 1).x <= t) n >>= 1; return P.get(n); };   // whose life the thread runs through that year
export const known = new Set(ALL.filter(p => p.n > 1 && !unknown(p)).map(p => real(p.n))).size;
export const span = Math.round((T1 - FIRST) / 100) * 100;

/* colour */
const surname = p => nameParts(p).family.replace(/ (Jr\.?|Sr\.?|V|I{1,3})$/, '');
const lines = [4, 5, 6, 7].filter(n => P.has(n));
const maiden = n => { const p = P.get(n), f = P.get(2 * n); return surname(f && !unknown(f) ? f : p); };
export const MODES = {
  line: { name: 'Family line', key: lines.map(n => [n, maiden(n), `--c${n - 4}`]), of: p => p.n < 4 ? null : p.n >> (p.gen - 3) },
  origin: { name: 'Origin today', key: [...DATA.origins, [null, 'Not recorded', '--none']].filter(([v]) => ALL.some(p => p.origin === v)), of: p => P.get(real(p.n)).origin,
    note: 'Where it is today: the birthplace, or else the earliest place on record. Each card gives the country at the time.' },
  conf: { name: 'How sure', key: [['high', 'High confidence', '--s1'], ['medium', 'Medium', '--s2'], ['low', 'Low or unverified', '--s3']], of: p => p.conf === 'unverified' ? 'low' : p.conf },
};
if (!DATA.origins.length) delete MODES.origin;
export const colour = (p, mode) => (MODES[mode].key.find(k => k[0] === MODES[mode].of(p)) || [0, 0, '--ink'])[2];

/* the country a place was in at the time, from borders.csv. The place names themselves carry today's country. */
export const landsAt = (at, y) => (BORDERS[at]?.spans || []).filter(([a, b]) => a <= y && y <= b).map(s => s[2]);
export const placeThen = (at, lands, birth) => {              // birth: the year itself is in doubt. Otherwise two countries mean that it changed that very year
  const b = BORDERS[at]; if (!b || (lands.length === 1 && lands[0] === b.now)) return at;
  const land = birth || lands.length < 2 ? lands.join(' or ') : lands.filter(l => l !== b.now).map((l, i) => i ? `then ${l}` : `${l} until that year`).join(', ');
  const tail = b.base.split(', ').pop(), base = tail && land.startsWith(tail) ? b.base.split(', ').slice(0, -1).join(', ') : b.base;   // "Cusco, Peru" and "Peru": say it once
  return [base, base.endsWith(` ${land}`) ? '' : land, `now ${b.now}`].filter(Boolean).join(', ');
};

/* stories: a story is on the side of the person it hangs on, and of anyone else it names */
const named = s => new Set([s.n, ...[...s.html.matchAll(/href="#a-(\d+)"/g)].map(m => +m[1]).filter(n => P.has(n))]);
const sideOf = n => { while (n > 3) n >>= 1; return n; };
for (const s of STORIES) {
  s.p = P.get(s.n); s.people = named(s); s.sides = new Set([...s.people].map(sideOf).filter(n => n > 1)); if (!s.sides.size) s.sides = new Set([2, 3]);
  s.bare = s.when ? s.title.replace(` (${s.when})`, '') : s.title;
}
for (const c of CROSSINGS) c.p = P.get(c.n);
export const storiesOf = n => STORIES.filter(s => s.people.has(n));
export const crossingsOf = n => { const own = CROSSINGS.filter(c => c.n === n); return own.length ? own : CROSSINGS.filter((c, i) => c.html.includes(`href="#a-${n}"`) && CROSSINGS.findIndex(d => d.title === c.title) === i); };

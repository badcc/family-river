/* The map: the same threads, drawn where people were. The world and everyone's journeys are worked out once;
   mountMap draws them into an element, and show() tells it who is chosen and how to colour them. */
import { ALL, BORDERS, CROSSINGS as C, FIRST, ME, P, PLACES, STORIES as S, T1, WORLD, carrier as carrying, colour, dates, isCalm, landsAt, MODES, placeThen, places, real, short, strands, wayDown } from './data.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const carrier = (p, t) => P.get(real(carrying(p, t).n));
const merc = (la, lo) => [(lo + 180) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) / 2 / Math.PI];
const spotOf = Object.fromEntries(Object.entries(PLACES).map(([n, [la, lo]]) => [n, merc(la, lo)]));
const km = (a, b) => { const r = Math.PI / 180, [p, q] = PLACES[a], [u, v] = PLACES[b], h = Math.sin((u - p) * r / 2) ** 2 + Math.cos(p * r) * Math.cos(u * r) * Math.sin((v - q) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const near0 = name => name.split(',')[0], country = name => name.split(', ').pop();
const briefly = (at, t) => {                                 // a town and its country in that year, for the list of journeys
  const b = BORDERS[at], land = landsAt(at, Math.floor(t)).at(-1), old = land && land !== b.now, kept = b?.base === at && at.includes(', ');
  return [...new Set([near0(old ? b.base : at), ...(old && !kept ? [] : [country(at)]), ...(old ? [land] : [])])].filter(Boolean).join(', ');
};
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/* each person's legs run from their first known place, through their life, to where their child starts */
const LINGER = 6, STEP = 1.2;                                // a move is drawn over the years before the date it is known by
for (const p of ALL) {
  p.legs = []; if (!p.start) continue;
  const kid = p.n > 1 && P.get(p.n >> 1), end = kid ? kid.x : Infinity, own = p.life.filter(e => e[0] <= end);
  const way = [[p.since || p.x, p.start], ...own.map(e => [Math.max(e[0], p.x), e[1]])]; if (kid && kid.start) way.push([end, kid.start]);
  if (p.since > way.at(-1)[0]) { p.start = null; continue; }  // never recorded, and too early for the guess
  for (let i = way.length - 2; i >= 0; i--) way[i][0] = Math.min(way[i][0], way[i + 1][1] === way[i][1] ? way[i + 1][0] : way[i + 1][0] - STEP);
  for (let i = 1; i < way.length; i++) if (way[i][1] !== way[i - 1][1]) p.legs.push({ p, a: way[i - 1][1], b: way[i][1], t0: Math.max(way[i - 1][0], way[i][0] - LINGER), t1: way[i][0], km: km(way[i - 1][1], way[i][1]) });
  p.legs.forEach((l, i) => { l.bend = (l.km > 700 ? .16 : .1) * (.7 + .6 * hash(p.n + i)) * (spotOf[l.a][0] > spotOf[l.b][0] ? 1 : -1); });
}
const LEGS = ALL.flatMap(p => p.legs);
/* journeys: legs that follow on from each other, and people who made the same trip together */
const TRIPS = [];
for (const p of ALL) if (!p.same) {
  let trip; for (const l of p.legs) { if (trip && l.t0 - trip.t1 < 1.5 && l.t1 - trip.t1 < 3) { trip.t1 = l.t1; trip.via.push(l.b); } else TRIPS.push(trip = { who: [p], t0: l.t0, t1: l.t1, via: [l.a, l.b] }); }
}
const BIG = [];
for (const t of TRIPS.sort((a, b) => a.t1 - b.t1)) {
  t.a = t.via[0]; t.b = t.via.at(-1); if (km(t.a, t.b) < 600) continue;
  const with_ = BIG.find(o => Math.abs(o.t1 - t.t1) < 1.5 && o.b === t.b && km(o.a, t.a) < 400);
  if (with_) with_.who.push(...t.who); else BIG.push(t);
}
const on = (l, u) => {                                       // a point along a leg, and the bend's control point
  const [ax, ay] = spotOf[l.a], [bx, by] = spotOf[l.b], cx = (ax + bx) / 2 - (by - ay) * l.bend, cy = (ay + by) / 2 - Math.abs(bx - ax) * Math.abs(l.bend), v = 1 - u;
  return [v * v * ax + 2 * v * u * cx + u * u * bx, v * v * ay + 2 * v * u * cy + u * u * by, cx, cy];
};
const ease = u => u * u * (3 - 2 * u);
const whereIs = (p, t) => { let at = p.start, l; for (l of p.legs) { if (t < l.t0) break; if (t < l.t1) return { leg: l, xy: on(l, ease((t - l.t0) / (l.t1 - l.t0))) }; at = l.b; } return at && { at, xy: spotOf[at] }; };

/* coastlines, borders and state lines, each a flat list of x, y with its bounds */
const land = [], coast = [], edges = { borders: [], states: [] };
const shape = pts => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); } return { pts, x0, x1, y0, y1 }; };
if (WORLD) {
  const arcs = WORLD.arcs.map(a => { const o = []; let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o.push(merc(Math.max(-85, Math.min(85, y / WORLD.unit)), x / WORLD.unit)); } return o; });
  const trace = (list, line) => {                             // over the date line it carries on past the edge, and shows at both edges
    const pts = []; let last = null; for (const i of line) for (let [x, y] of i < 0 ? [...arcs[~i]].reverse() : arcs[i]) { if (last !== null) x += Math.round(last - x); pts.push(x, y); last = x; }
    const s = shape(pts), wrap = s.x1 > 1.0001 ? -1 : s.x0 < -.0001 ? 1 : 0; list.push(s); if (wrap) list.push(shape(pts.map((v, i) => i % 2 ? v : v + wrap)));
  };
  const shared = new Set(WORLD.borders);                     // what two countries share is a border, and the rest is coast
  for (const ring of WORLD.land) { trace(land, ring); for (const i of ring) if (!shared.has(i < 0 ? ~i : i)) trace(coast, [i]); }
  for (const k of ['borders', 'states']) for (const i of WORLD[k]) edges[k].push(shape(arcs[i].flat()));
}
for (const l of LEGS) { const [ax, ay] = l.from = spotOf[l.a], [bx, by] = l.to = spotOf[l.b], [, , cx, cy] = l.via = on(l, 1); l.via = [cx, cy]; l.box = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(ay, by, cy), Math.max(ay, by, cy)]; }
const PEOPLE = ALL.filter(p => p.start).map(p => {            // everyone's dot: its size, and a small step aside so that neighbours in one town can be told apart
  const q = P.get(real(p.n)), n = strands.get(q.n).length, a = hash(q.n) * 6.283, d = q.n === 1 ? 0 : 13 * Math.sqrt(hash(q.n + .5));
  return { from: p, p: q, n, r: 2.6 + Math.sqrt(n) * .55, since: p.since || p.x, until: p.n > 1 ? P.get(p.n >> 1).x : Infinity, jx: Math.cos(a) * d, jy: Math.sin(a) * d };
});
const SEAS = [['Atlantic Ocean', 34, -42, 24, 0], ['Pacific Ocean', 30, -145, 24, 0], ['Indian Ocean', -12, 78, 22, 0], ['North Sea', 56.4, 3.2, 14, 3000], ['Norwegian Sea', 67.5, 1, 17, 1100], ['Mediterranean Sea', 34.6, 19, 15, 2600], ['Baltic Sea', 57.2, 19.4, 13, 3500], ['Bay of Biscay', 45.4, -5, 14, 2600], ['Gulf of Mexico', 25.3, -90, 14, 2300], ['Caribbean Sea', 14.8, -74.5, 16, 1300], ['Hudson Bay', 60, -85.5, 15, 1300], ['Labrador Sea', 57, -49, 15, 1300], ['Black Sea', 43.3, 34.5, 13, 2600], ['Arabian Sea', 14, 64, 17, 1100], ['Bay of Bengal', 14, 88, 16, 1100], ['English Channel', 50.05, -2.4, 13, 7000], ['Arctic Ocean', 79, -10, 18, 700], ['Bering Sea', 58, -177, 15, 1300], ['Gulf of Alaska', 56.5, -146, 14, 1500],
  ['Red Sea', 20.5, 38.3, 13, 2600], ['Caspian Sea', 41.5, 50.7, 13, 3000], ['Gulf of Guinea', 1.5, 3, 15, 1300], ['South China Sea', 13, 114, 15, 1300], ['Philippine Sea', 19, 133, 15, 1100], ['Sea of Japan', 39.8, 134.5, 14, 2300],
  ['Sea of Okhotsk', 54, 149, 14, 1500], ['Coral Sea', -17, 156, 15, 1100], ['Tasman Sea', -38, 161, 15, 1100], ['Southern Ocean', -58, 60, 18, 700]].map(([name, lat, lon, size, from]) => ({ name, size, from, xy: merc(lat, lon) }));
const SHIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7.3 1v8H2.6zM8.7 3v6h4.2zM1 10.3h14l-2.4 4H3.4z"/></svg>';
const PAGE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.6C6.4 2.6 4.3 2.3 1.5 2.5v10c2.8-.2 4.9.1 6.5 1.1 1.6-1 3.7-1.3 6.5-1.1v-10C11.7 2.3 9.6 2.6 8 3.6zm0 0v10"/></svg>';
const FRAME = `<div class="stage"><canvas id="plate" aria-hidden="true"></canvas><canvas id="c" role="img" aria-label="Map of where the family lived. Use the search box to reach every person as text."></canvas><div id="clock"></div><div id="names"></div><div id="tip" hidden></div><div id="log"></div>
  <div class="zoom"><button id="out" aria-label="Zoom out">−</button><button id="in" aria-label="Zoom in">+</button><button id="all">Whole map</button><button id="follow" aria-pressed="true">Follow</button></div></div>
  <div id="when"><button id="run"></button><div class="track"><svg id="bars" preserveAspectRatio="none" aria-hidden="true"></svg><input id="t" type="range" step="0.1" aria-label="Year"><div id="ticks"></div></div></div>`;

export function mountMap(root) {
root.innerHTML = FRAME;
const $ = id => root.querySelector('#' + id), cv = $('c'), names = $('names');
let g = cv.getContext('2d'), W = 0, H = 0, D = 1, taken = [], fixed = [], sel = null, only, mode = 'line', hover = null, queued = false, ink = {}, alive = true;
let colours = new Map, lit = null, path = new Set, way = [];   // for the person or colour chosen: who is lit, their way down, and its journeys
const BOOK = getComputedStyle(root).fontFamily;
const readInk = () => { const e = document.createElement('i'); root.append(e); for (const v of ['--bg','--ink','--soft','--c0','--c1','--c2','--c3','--c4','--c5','--home','--none','--land','--edge','--coast','--wave','--s1','--s2','--s3']) { e.style.color = `var(${v})`; ink[v] = getComputedStyle(e).color; } e.remove(); };
const draw = rested => { if (alive && W) drawMap(rested); }, ask = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
const tag = (cls, html, label, href) => { const a = document.createElement('a'); a.className = cls; a.innerHTML = html; a.href = href; if (label) a.setAttribute('aria-label', label); a.hidden = true; names.append(a); return a; };
const everyone = ALL.filter(p => !p.same).sort((a, b) => a.n - b.n), nameOf = new Map(everyone.map(p => [p.n, tag('', esc(short(p)), '', `#map-${p.n}`)]));
const pins = S.map(s => [s, tag('pin', PAGE, `Story: ${s.title}`, `#story-${s.id}`), whereIs(carrier(s.p, s.year), s.year)]), boats = C.map(c => [c, tag(`ship ${c.sure}`, SHIP, `Arrival: ${short(c.p)}, ${c.when}`, `#map-${c.n}-arrival`), carrier(c.p, c.year)]);
const choose = () => {
  colours = new Map(ALL.map(p => [p, ink[colour(p, mode)]])); path = new Set; way = []; lit = null;
  if (sel) { for (const m of places(sel)) for (const d of [m, ...wayDown(m)]) { path.add(real(d)); way.push(...P.get(d).legs); } lit = new Set(places(sel).flatMap(m => strands.get(m))); }
  else if (only !== undefined) lit = new Set(ALL.filter(p => p.n > 1 && MODES[mode].of(p) === only).map(p => p.n));
};
/* small pictures drawn once and then stamped: a dot of each size and colour, and each place name with its halo */
const stamps = new Map, stamp = (key, w, h, paint) => {
  let c = stamps.get(key); if (!c) { c = document.createElement('canvas'); c.width = Math.ceil(w * D); c.height = Math.ceil(h * D); const q = c.getContext('2d'); q.scale(D, D); paint(q); stamps.set(key, c); }
  return c;
};
const put = (c, x, y) => g.drawImage(c, Math.round(x * D) / D, Math.round(y * D) / D, c.width / D, c.height / D);
const words = new Map, word = (text, font, spacing = 0) => {  // a name's width
  const key = font + text; let w = words.get(key); if (w === undefined) { g.font = `${font} ${BOOK}`; w = g.measureText(text).width + spacing * text.length; words.set(key, w); } return w;
};
/* The engraved plate is a sheet of its own under the map, larger than the screen, so while the camera moves the browser only slides and stretches it. It is engraved
   again when the camera leaves it or comes too close, and once more when the camera rests, so that it is always sharp then. */
const plate = $('plate'), OVER = 1.5; let view = null, resting = 0;
function engrave() {
  const out = g, w = W, h = H; W *= OVER; H *= OVER; view = { ...cam }; g = plate.getContext('2d');
  if (plate.width !== Math.round(W * D) || plate.height !== Math.round(H * D)) { plate.width = Math.round(W * D); plate.height = Math.round(H * D); }
  g.setTransform(D, 0, 0, D, 0, 0); g.globalAlpha = 1; g.fillStyle = ink['--bg']; g.fillRect(0, 0, W, H); g.lineJoin = 'round';
  const step = cam.s > 9000 ? 5 : cam.s > 3000 ? 10 : 15; g.strokeStyle = ink['--wave']; g.lineWidth = .6; g.globalAlpha = .7; g.beginPath();
  for (let d = -180; d <= 180; d += step) { const x = sx(merc(0, d)[0]); g.moveTo(x, 0); g.lineTo(x, H); if (Math.abs(d) < 85) { const y = sy(merc(d, 0)[1]); g.moveTo(0, y); g.lineTo(W, y); } } g.stroke();
  for (const [w, a] of [[21, .35], [13, .6], [6.5, .95]]) {  // water-lines: ink, then sea laid over it, working in towards the shore
    outline(coast, w / 3); g.globalAlpha = a; g.strokeStyle = ink['--wave']; g.lineWidth = w; g.stroke(); g.globalAlpha = 1; g.strokeStyle = ink['--bg']; g.lineWidth = w - 1.7; g.stroke();
  }
  outline(coast); g.strokeStyle = ink['--coast']; g.lineWidth = 2; g.stroke(); outline(land); g.fillStyle = ink['--land']; g.fill();   // filled last, so only the outer edge of the ink shows
  g.strokeStyle = ink['--edge']; g.lineWidth = 1; g.setLineDash([5, 2.5, 1, 2.5]); outline(edges.borders); g.stroke();
  if (cam.s > 2600) { g.lineWidth = .7; g.setLineDash([2, 2.5]); outline(edges.states); g.stroke(); }
  g.setLineDash([]); g = out; W = w; H = h;
}
function ground(rested) {
  const near = view && cam.s / view.s, covers = near && near < 1.35 && Math.abs(cam.x - view.x) <= (W * OVER / view.s - W / cam.s) / 2 && Math.abs(cam.y - view.y) <= (H * OVER / view.s - H / cam.s) / 2;
  if (!covers || (rested && near !== 1)) engrave();
  const k = cam.s / view.s, w = W * OVER * k, h = H * OVER * k, x = W / 2 - (cam.x - view.x) * cam.s - w / 2, y = H / 2 - (cam.y - view.y) * cam.s - h / 2;
  plate.style.transform = k === 1 ? `translate(${Math.round(x * D) / D}px,${Math.round(y * D) / D}px)` : `translate(${x}px,${y}px) scale(${k})`;
  clearTimeout(resting); if (k !== 1) resting = setTimeout(() => draw(true), 150);
  for (const q of SEAS) if (cam.s >= q.from) {                // seas give way to each other, and to whatever the last frame put on the map
    const font = `italic ${q.size}px`, w = word(q.name, font, 2), x = sx(q.xy[0]) - w / 2, y = sy(q.xy[1]); if (x > W || x + w < 0 || y < 0 || y > H + q.size) continue;
    if (taken.some(b => x < b[2] && x + w > b[0] && y - q.size < b[3] && y + 5 > b[1])) continue;
    taken.push([x, y - q.size, x + w, y + 5]); put(stamp(q.name, w + 8, q.size * 1.6, c => { c.font = `${font} ${BOOK}`; if ('letterSpacing' in c) c.letterSpacing = '2px'; c.fillStyle = ink['--coast']; c.fillText(q.name, 4, q.size * 1.1); }), x - 4, y - q.size * 1.1);
  }
}
const outline = (list, fine = 1.3) => {                      // only what is on screen, and no finer than the pen can show
  const x0 = cam.x - W / 2 / cam.s, x1 = cam.x + W / 2 / cam.s, y0 = cam.y - H / 2 / cam.s, y1 = cam.y + H / 2 / cam.s, gap = fine / cam.s; g.beginPath();
  for (const { pts, ...b } of list) {
    if (b.x1 < x0 || b.x0 > x1 || b.y1 < y0 || b.y0 > y1 || (b.x1 - b.x0 < gap && b.y1 - b.y0 < gap)) continue;
    let px = pts[0], py = pts[1]; g.moveTo(sx(px), sy(py));
    for (let i = 2, n = pts.length; i < n; i += 2) { const x = pts[i], y = pts[i + 1]; if (Math.abs(x - px) + Math.abs(y - py) < gap && i < n - 2) continue; g.lineTo(sx(x), sy(y)); px = x; py = y; }
  }
};
const LAST = T1 - 1;                                          // the clock stops at this year
let year1 = LAST, running = false, follow = true, cam = null, aim = null, dots = [], tick = 0;
const sx = x => W / 2 + (x - cam.x) * cam.s, sy = y => H / 2 + (y - cam.y) * cam.s;
const room = () => ({ l: 40, t: 100, r: W - 40, b: H - 60 });
const hold = c => { c.s = Math.min(150000, Math.max(W * .95, c.s)); c.y = Math.min(.8, Math.max(.12, c.y)); c.x = Math.min(1, Math.max(0, c.x)); return c; };
const fit = (pts, least = .03) => {                          // a camera that shows these points clear of the panel and controls
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), r = room();
  const s = Math.min((r.r - r.l) / Math.max(least, (x1 - x0) * 1.12), (r.b - r.t) / Math.max(least * .5, (y1 - y0) * 1.25)), c = hold({ s, x: 0, y: 0 });
  return hold({ s: c.s, x: (x0 + x1) / 2 + (W / 2 - (r.l + r.r) / 2) / c.s, y: (y0 + y1) / 2 + (H / 2 - (r.t + r.b) / 2) / c.s });
};
const turnTo = c => { aim = c; if (!cam || isCalm() || document.hidden) cam = { ...c }; go(); };
const setFollow = v => { follow = v; $('follow').setAttribute('aria-pressed', v); };
const loose = () => { setFollow(false); aim = null; };
const panMap = (dx, dy) => { loose(); cam.x -= dx / cam.s; cam.y -= dy / cam.s; hold(cam); ask(); };
const zoomMap = (f, x, y) => { loose(); const wx = cam.x + (x - W / 2) / cam.s, wy = cam.y + (y - H / 2) / cam.s; cam.s *= f; hold(cam); cam.x = wx - (x - W / 2) / cam.s; cam.y = wy - (y - H / 2) / cam.s; hold(cam); ask(); };
const wholeMap = () => { setFollow(false); turnTo(fit(Object.values(spotOf))); };
const frameMap = p => { setFollow(false); turnTo(fit([spotOf[p.start] || spotOf[ME.start], ...way.map(l => l.to), ...way.map(l => on(l, .5)), ...p.life.map(e => spotOf[e[1]])])); };

let crowdAt = null, crowd = [];
function people(t) {                                         // who is carrying a thread in this year, and where
  if (t === crowdAt) return crowd;
  const seen = new Set; crowdAt = t; crowd = [];
  for (const d of PEOPLE) {
    if (d.since > t || d.until <= t || seen.has(d.p)) continue;
    const w = whereIs(d.from, t); if (!w) continue; seen.add(d.p);
    crowd.push({ ...d, w, hollow: !!d.p.assumed && !w.leg && w.at === d.p.start });
  }
  return crowd = crowd.sort((a, b) => b.r - a.r);
}
const travelled = (l, t) => t >= l.t1 ? 1 : ease((t - l.t0) / (l.t1 - l.t0));
const follows = (c, l, u) => {                               // the part of a journey made so far
  const [ax, ay] = l.from, [cx, cy] = l.via, [bx, by] = l.to, v = 1 - u;
  c.moveTo(sx(ax), sy(ay)); c.quadraticCurveTo(sx(ax + (cx - ax) * u), sy(ay + (cy - ay) * u), sx(v * v * ax + 2 * v * u * cx + u * u * bx), sy(v * v * ay + 2 * v * u * cy + u * u * by));
};
function drawMap(rested) {
  if (!cam) cam = fit(people(year1).map(d => d.w.xy));
  const t = year1; g.clearRect(0, 0, W, H); g.globalAlpha = 1; ground(rested);
  /* trails: fresh ones bright, old ones faint. All those that look alike are one stroke */
  const x0 = cam.x - W / 2 / cam.s, x1 = cam.x + W / 2 / cam.s, y0 = cam.y - H / 2 / cam.s, y1 = cam.y + H / 2 / cam.s, looks = new Map; g.lineCap = g.lineJoin = 'round';
  for (const l of LEGS) if (l.t0 < t && l.box[0] < x1 && l.box[1] > x0 && l.box[2] < y1 && l.box[3] > y0) {
    const mine = !lit || lit.has(l.p.n); if (sel && mine && path.has(real(l.p.n))) continue;
    const fresh = Math.round(Math.max(t >= LAST ? .45 : 0, Math.exp(-Math.max(0, t - l.t1) / 25)) * 8) / 8, [w, a] = sel && mine ? [1.2, .4] : [l.km > 700 ? 1.3 + fresh : 1 + fresh * .6, mine ? .26 + .74 * fresh : .06];
    const ink = colours.get(l.p), key = ink + w + a; let look = looks.get(key); if (!look) looks.set(key, look = { ink, w, a, d: new Path2D }); follows(look.d, l, travelled(l, t));
  }
  for (const { ink, w, a, d } of [...looks.values()].sort((a, b) => a.a - b.a)) { g.globalAlpha = a; g.strokeStyle = ink; g.lineWidth = w; g.stroke(d); }
  if (sel) {                                                 // one person: their whole way down to today, travelled part solid
    const all = new Path2D, done = new Path2D; for (const l of way) { follows(all, l, 1); if (l.t0 < t) follows(done, l, travelled(l, t)); }
    g.globalAlpha = .9; g.strokeStyle = ink['--soft']; g.lineWidth = 1.6; g.setLineDash([2, 5]); g.stroke(all); g.setLineDash([]); g.globalAlpha = 1; g.strokeStyle = colours.get(P.get(sel)); g.lineWidth = 3; g.stroke(done);
  }
  /* people */
  dots = people(t);
  for (const d of dots) { d.x = sx(d.w.xy[0]) + d.jx; d.y = sy(d.w.xy[1]) + d.jy; d.on = !lit || lit.has(d.p.n) || d.p.n === 1 || path.has(d.p.n); }
  for (const on of [false, true]) for (const d of dots) if (d.on === on && d.x > -20 && d.x < W + 20 && d.y > -20 && d.y < H + 20) {
    const c = colours.get(d.p), half = d.r + 2; g.globalAlpha = on ? 1 : .16;
    g.drawImage(stamp(`${c}${d.r}${d.hollow}`, 2 * half, 2 * half, q => { q.beginPath(); q.arc(half, half, d.r, 0, 7); q.fillStyle = d.hollow ? ink['--land'] : c; q.fill(); q.lineWidth = d.hollow ? 1.5 : 1; q.strokeStyle = d.hollow ? c : ink['--land']; q.stroke(); }), d.x - half, d.y - half, Math.ceil(2 * half * D) / D, Math.ceil(2 * half * D) / D);
    if (hover?.p === d.p || d.p.n === sel) { g.globalAlpha = 1; g.beginPath(); g.arc(d.x, d.y, d.r + 3, 0, 7); g.lineWidth = 2; g.strokeStyle = ink['--ink']; g.stroke(); }
  }
  g.globalAlpha = 1; labelMap(t);
}
/* labels on the page itself are measured once, and touched only when they appear, move or go */
const sizes = new Map, showing = new Map;
const measure = el => { let z = sizes.get(el); if (!z) { el.hidden = false; sizes.set(el, z = [el.offsetWidth, el.offsetHeight]); el.hidden = !showing.has(el); } return z; };
const measureFixed = () => { fixed = [$('clock'), $('log'), root.querySelector('.zoom')].map(el => [el.offsetLeft, el.offsetTop, el.offsetLeft + el.offsetWidth, el.offsetTop + el.offsetHeight]); };
function labelMap(t) {
  const r = room(), full = taken = [...fixed], free = b => !full.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]), was = new Set(showing.keys());
  const place = (el, x, y, w, h) => { const to = `translate(${Math.round(x)}px,${Math.round(y)}px)`; full.push([x, y, x + w, y + h]); if (!was.delete(el)) el.hidden = false; if (showing.get(el) !== to) { el.style.transform = to; showing.set(el, to); } };
  for (const d of dots) if ((d.p.gen <= 4 || d.p.n === sel) && d.on) {   // names for the last few generations and the chosen person
    const el = nameOf.get(d.p.n), [w, h] = measure(el);
    const at = [[d.x + d.r + 4, d.y - h / 2], [d.x - d.r - w - 4, d.y - h / 2], [d.x - w / 2, d.y - d.r - h - 3], [d.x - w / 2, d.y + d.r + 3], [d.x + d.r + 4, d.y + 8], [d.x + d.r + 4, d.y - h - 8]].find(([a, b]) => a > 4 && a + w < r.r + 36 && b > 4 && free([a, b, a + w, b + h]));
    if (at) place(el, ...at, w, h);
  }
  const pinAt = (el, x, y, h) => { if (x > 10 && x < r.r + 20 && y > 10 && y < r.b + 10 && free([x - h, y - h, x + h, y + h])) place(el, x - h, y - h, 2 * h, 2 * h); };
  for (const [c, el, q] of boats) if (t > c.year - 1.5 && t < c.year + 5 && c.year >= c.p.x && (!lit || lit.has(q.n) || path.has(q.n))) {   // a ship rides along while the crossing happens, then rests briefly
    const w = whereIs(q, Math.min(t, c.year)); if (w) pinAt(el, sx(w.xy[0]), sy(w.xy[1]) - 20, 9);
  }
  if (!sel) for (const [s, el, w] of pins) if (w && t >= s.year && t < s.year + 14) pinAt(el, sx(w.xy[0]) + 18, sy(w.xy[1]) - 18, 11);
  for (const el of was) { el.hidden = true; showing.delete(el); }
  const here = new Map; for (const d of dots) if (d.w.at && d.on) here.set(d.w.at, (here.get(d.w.at) || 0) + d.n);
  for (const l of way) for (const q of [l.a, l.b]) here.set(q, (here.get(q) || 0) + 999);
  let left = 26;
  for (const [name] of [...here].sort((a, b) => b[1] - a[1])) {
    if (!left) break; const x = sx(spotOf[name][0]), y = sy(spotOf[name][1]); if (x < 0 || x > r.r + 30 || y < 0 || y > r.b + 20) continue;
    const text = near0(name), w = word(text, '14.5px'), at = [[x + 19, y - 8], [x - w - 19, y - 8], [x - w / 2, y + 17], [x - w / 2, y - 33]].find(([a, b]) => a > 2 && a + w < r.r + 38 && free([a - 3, b, a + w + 3, b + 16]));
    if (!at) continue; full.push([at[0] - 3, at[1], at[0] + w + 3, at[1] + 16]); left--;
    put(stamp(`place ${text}`, w + 8, 24, c => { c.font = `14.5px ${BOOK}`; c.lineJoin = 'round'; c.strokeStyle = ink['--land']; c.lineWidth = 3.5; c.strokeText(text, 4, 16); c.fillStyle = ink['--ink']; c.fillText(text, 4, 16); }), at[0] - 4, at[1] - 4);
  }
}
const nearMap = (x, y, reach) => dots.filter(d => d.on).map(d => [Math.hypot(d.x - x, d.y - y) - d.r, d.p]).filter(([d]) => d < reach).sort((a, b) => a[0] - b[0])[0]?.[1];
function pointMap(at) {
  const tip = $('tip'), p = at && nearMap(...at, 5); hover = p ? { p } : null; cv.classList.toggle('hit', !!p); tip.hidden = !p;
  if (p) {
    const d = dots.find(d => d.p === p), w = d.w, up = d.n - 1;
    tip.innerHTML = `<b>${esc(short(p))}</b><span>${esc(p.rel)}, ${esc(dates(p))}</span><span>${w.leg ? `${esc(near0(w.leg.a))} to ${esc(near0(w.leg.b))}` : `${esc(placeThen(w.at, landsAt(w.at, year1).slice(-1)))}${d.hollow ? ' (assumed)' : ''}`}</span>${up ? `<span>${up} known ancestor${up > 1 ? 's' : ''} behind them</span>` : ''}`;
    tip.style.left = (at[0] + 290 > W ? Math.max(4, at[0] - tip.offsetWidth - 14) : at[0] + 14) + 'px'; tip.style.top = Math.max(4, Math.min(H - tip.offsetHeight - 110, at[1] + 14)) + 'px';
  }
  ask();
}
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
const slider = $('t'), B0 = Math.floor(FIRST / 10) * 10, bins = Array(Math.ceil((T1 - B0) / 10)).fill(0); let shownLog = '', clock;
for (const t of BIG) bins[Math.min(bins.length - 1, Math.floor((t.t1 - B0) / 10))] += t.who.length;
const setRun = v => { running = v; $('run').innerHTML = v ? PAUSE : PLAY; $('run').setAttribute('aria-label', v ? 'Pause' : 'Play'); if (v) go(); };
function setYear(t) {
  year1 = Math.min(LAST, Math.max(FIRST, t)); slider.value = year1; slider.setAttribute('aria-valuetext', Math.floor(year1));
  $('veil').setAttribute('x', year1 - FIRST); if (Math.floor(year1) !== clock) $('clock').textContent = clock = Math.floor(year1);
  const now = BIG.filter(m => m.t0 < year1 && year1 < m.t1 + 7 && (!lit || m.who.some(p => lit.has(p.n) || path.has(p.n)))).slice(-3).reverse(), key = sel + '|' + now.map(m => m.who[0].n + ':' + m.t1).join();
  if (key !== shownLog) {
    shownLog = key; $('log').innerHTML = now.map(m => { const p = (sel && m.who.find(p => lit.has(p.n))) || m.who[0], more = m.who.length - 1; return `<a href="#map-${real(p.n)}" style="--k:var(${colour(p, mode)})"><b>${esc(short(p))}</b>${more ? ` and ${more} more` : ''}<small>${esc(briefly(m.a, m.t0))} to ${esc(briefly(m.b, m.t1))}</small></a>`.replace(/<small>([^,<]+), \1 to/, '<small>$1 to'); }).join(''); measureFixed();
  }
}
function go() { if (!tick) { tick = performance.now(); requestAnimationFrame(frameTick); } }
function frameTick(now) {
  if (!alive) { tick = 0; return; }
  const dt = Math.min(.05, Math.max(.001, (now - tick) / 1000)); tick = now;
  if (running) {                                             // hurry through quiet years, slow down when people are on the move
    const busy = BIG.some(m => m.t0 - 1 < year1 && year1 < m.t1 + 2 && (!lit || m.who.some(p => lit.has(p.n))));
    setYear(year1 + dt * (busy ? 5 : 16)); if (year1 >= LAST) { setRun(false); if (!sel) wholeMap(); }     // end on every route at once
  }
  if (follow) { const d = people(year1).filter(d => !lit || lit.has(d.p.n) || d.p.n === 1), pts = d.flatMap(d => d.w.leg ? [d.w.xy, spotOf[d.w.leg.b]] : [d.w.xy]); if (pts.length) aim = fit(pts); }
  let still = true;
  if (aim) { const e = isCalm() ? 1 : 1 - Math.exp(-dt * (running ? 1.5 : 5)), ds = Math.log(aim.s / cam.s), dx = aim.x - cam.x, dy = aim.y - cam.y; cam.s *= Math.exp(ds * e); cam.x += dx * e; cam.y += dy * e; still = Math.abs(ds) < .002 && Math.hypot(dx, dy) * cam.s < .4; if (still && !follow) aim = null; }
  draw(); if (running || !still) requestAnimationFrame(frameTick); else tick = 0;
}
$('run').onclick = () => {
  if (running) return setRun(false);
  const from = sel ? P.get(sel).x - 2 : FIRST; if (year1 >= LAST - .5 || year1 < from) setYear(from);
  if (!sel) setFollow(true); setRun(true);
};
slider.min = FIRST; slider.max = LAST; slider.oninput = () => { setRun(false); setYear(+slider.value); go(); };
$('follow').onclick = () => { setFollow(!follow); if (follow) go(); else aim = null; };
$('ticks').innerHTML = Array.from({ length: Math.floor(T1 / 100) - Math.ceil(FIRST / 100) + 1 }, (_, i) => (Math.ceil(FIRST / 100) + i) * 100).map(t => `<span style="left:${(t - FIRST) / (LAST - FIRST) * 100}%">${t}</span>`).join('');
{                                                           // one mark for each person on a long move, above the graduated border of a map
  const w = LAST - FIRST, unit = Math.min(4, 27 / Math.max(1, ...bins)), high = Array(bins.length).fill(0); let o = '';
  for (const m of BIG) { const i = Math.min(bins.length - 1, Math.floor((m.t1 - B0) / 10)); for (const p of m.who) o += `<rect class="m" x="${B0 + i * 10 - FIRST + .8}" width="8.4" y="${30 - ++high[i] * unit}" height="${unit * .72}" fill="var(${colour(p, mode)})"/>`; }
  o += `<rect class="box" x="0" y="33" width="${w}" height="8"/>`; for (let y = Math.ceil(FIRST / 20) * 20; y < LAST; y += 20) o += `<rect class="d" x="${y - FIRST}" y="33" width="${Math.min(10, LAST - y)}" height="8"/>`;
  $('bars').setAttribute('viewBox', `0 0 ${w} 42`); $('bars').innerHTML = `${o}<rect id="veil" y="0" width="${w}" height="31"/>`;
}
/* moving about */
$('in').onclick = () => zoomMap(1.6, W / 2, H / 2); $('out').onclick = () => zoomMap(1 / 1.6, W / 2, H / 2); $('all').onclick = wholeMap;
const fingers = new Map; let moved = 0, gap = 0;
const spot = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
$('names').parentNode.addEventListener('wheel', e => { e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) panMap(-e.deltaX, 0); else zoomMap(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.ctrlKey ? .01 : .0016)), ...spot(e)); }, { passive: false });
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, spot(e)); if (fingers.size === 1) moved = 0; gap = 0; });
cv.addEventListener('pointermove', e => {
  const at = spot(e), was = fingers.get(e.pointerId);
  if (!was) return e.pointerType === 'mouse' && pointMap(at);
  fingers.set(e.pointerId, at);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoomMap(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; moved = 99; return; }
  moved += Math.hypot(at[0] - was[0], at[1] - was[1]);
  if (moved > 5) { pointMap(); panMap(at[0] - was[0], at[1] - was[1]); }
});
const lift = e => { fingers.delete(e.pointerId); gap = 0; };
cv.addEventListener('pointerup', e => { const tap = moved <= 5 && fingers.size === 1; lift(e); if (tap) { const p = nearMap(...spot(e), e.pointerType === 'mouse' ? 9 : 20); location.hash = p ? `map-${real(p.n)}` : 'map'; } });
cv.addEventListener('pointercancel', lift); cv.addEventListener('pointerleave', () => pointMap());

const size = () => { D = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * D; cv.height = H * D; g.setTransform(D, 0, 0, D, 0, 0); view = null; stamps.clear(); measureFixed(); draw(); };   // finer than two pixels to a point is lost on a moving map
const watch = new ResizeObserver(size), dark = matchMedia('(prefers-color-scheme: dark)'), recolour = () => { readInk(); choose(); view = null; stamps.clear(); ask(); };
dark.addEventListener('change', recolour); readInk(); choose(); size(); watch.observe(cv); setRun(false); setYear(LAST);
let first = true;
return {
  show(next) {
    const moved = next.n !== sel; sel = next.n ?? null; mode = next.mode; only = next.only; choose(); shownLog = null; for (const [n, el] of nameOf) el.classList.toggle('sel', n === sel);
    if (sel && moved) frameMap(P.get(sel));
    else if (first && !isCalm()) { setYear(FIRST); cam = null; draw(); setRun(true); }     // open by playing the family's journeys
    first = false; setYear(year1); go(); ask();
  },
  end() { alive = false; clearTimeout(resting); watch.disconnect(); dark.removeEventListener('change', recolour); },
};
}

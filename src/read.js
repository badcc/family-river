/* Turns a family's files into what the page draws, and says what is wrong with them. The browser and the checks both
   use this, so a family that passes the checks opens. FORMAT.md describes the files. */

export const NEEDED = ['ancestors.csv'];
export const OPTIONAL = ['places.csv', 'life.csv', 'stories.md', 'bios.md', 'crossings.csv', 'arrivals.md', 'river.json', 'borders.csv'];

const COLUMNS = {
  'ancestors.csv': ['Ahnentafel', 'Relation', 'Name / Title', 'Same As', 'Called', 'Born', 'Died', 'Married', 'Origin', 'Status', 'Confidence', 'Summary', 'Warming Evidence Needed'],
  'life.csv': ['Ahnentafel', 'Year', 'Place', 'What', 'Note'],
  'places.csv': ['Place', 'Lat', 'Lon', 'Kind', 'Area', 'Since'],
  'crossings.csv': ['Ahnentafel', 'Year', 'Until', 'Sure', 'When', 'From', 'Journey', 'Section'],
  'borders.csv': ['Area', 'From', 'To', 'Country'],
};
const WORDS = { Status: ['living', 'complete', 'partial', 'cold', 'low_confidence'], Confidence: ['high', 'medium', 'low', 'unverified'] };
const COLORS = 6;                                             // --c0 to --c5 in style.css

function parseCsv(text) {                                     // [[line number, cells], ...]
  const out = []; let cells = [], cell = '', quoted = false, line = 1, at = 1;
  const endRow = () => { cells.push(cell); if (cells.length > 1 || cell) out.push([at, cells]); cells = []; cell = ''; };
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const c = text[i]; if (c === '\n') line++;
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === ',') { cells.push(cell); cell = ''; }
    else if (c === '\n') { endRow(); at = line; }
    else cell += c;
  }
  if (quoted) throw Error(`the quotation mark opened on line ${at} is never closed`);
  if (cell || cells.length) endRow();
  return out;
}

/* files: { 'ancestors.csv': text, ... }. Gives { data, errors, warnings }.
   data is null when there is too little to draw. */
export function read(files) {
  const errors = [], warnings = [], wrong = m => { errors.push(m); };

  function* rows(name) {
    if (files[name] === undefined) return;
    let table; try { table = parseCsv(files[name]); } catch (e) { return wrong(`${name}: ${e.message}`); }
    const [[, heads] = [0, []], ...rest] = table, missing = COLUMNS[name].filter(c => !heads.includes(c));
    if (missing.length) return wrong(`${name} has no column named ${missing.join(', ')}`);
    for (const [line, cells] of rest) {
      const where = `${name} line ${line}`;
      if (cells.length > heads.length) wrong(`${where}: more cells than columns. Text with a comma in it needs "quotation marks"`);
      yield [where, Object.fromEntries(heads.map((h, i) => [h, (cells[i] || '').trim()]))];
    }
  }
  const number = (text, where, what) => {
    if (!text) return null;
    if (/^\d+$/.test(text)) return +text;
    wrong(`${where}: ${what} should be a whole number, not "${text}"`); return null;
  };
  const sections = name => (files[name] || '').replace(/\r\n?/g, '\n').split(/^## /m).slice(1).map(part => {
    const cut = part.indexOf('\n'); return cut < 0 ? [part, ''] : [part.slice(0, cut), part.slice(cut + 1)];
  });

  /* river.json */
  let settings = {};
  if (files['river.json'] !== undefined) try { settings = JSON.parse(files['river.json']); } catch (e) { wrong(`river.json is not valid JSON: ${e.message}`); }
  const origins = Array.isArray(settings.origins) ? settings.origins : [];
  if (settings.origins && !Array.isArray(settings.origins)) wrong('river.json: "origins" should be a list');
  for (const key of Object.keys(settings)) if (!['title', 'origins', 'arrivals'].includes(key)) warnings.push(`river.json has a setting nobody reads: "${key}"`);
  if (origins.some(o => !o?.key || !o?.name)) wrong('river.json: each origin needs a key and a name');
  if (origins.filter(o => !o.home).length > COLORS) warnings.push(`river.json has more than ${COLORS} colored origins, so some share a color`);

  /* ancestors.csv */
  const people = new Map;
  for (const [where, r] of rows('ancestors.csv')) {
    const n = number(r.Ahnentafel, where, 'Ahnentafel'); if (!n) continue;
    if (people.has(n)) { wrong(`${where}: A-${n} appears twice`); continue; }
    if (r.Origin && !origins.some(o => o.key === r.Origin)) wrong(`${where}: the origin "${r.Origin}" is not in river.json`);
    const born = r.Born.match(/^(?:(about|before|after) )?(\d{4})$/);
    if (r.Born && !born) wrong(`${where}: Born should be a year, or "about", "before" or "after" one, not "${r.Born}"`);
    people.set(n, {
      n, name: r['Name / Title'], rel: r.Relation, gen: Math.floor(Math.log2(n)) + 1, status: r.Status, conf: r.Confidence,
      b: born ? +born[2] : null, how: born?.[1] || null, d: number(r.Died, where, 'Died'), m: number(r.Married, where, 'Married'),
      called: r.Called, origin: r.Origin || null, same: number(r['Same As'], where, 'Same As'), sum: r.Summary, need: r['Warming Evidence Needed'],
    });
    for (const [column, words] of Object.entries(WORDS)) if (!words.includes(r[column])) wrong(`${where}: ${column} should be ${words.join(', ')}, not "${r[column]}"`);
    if (!r['Name / Title']) wrong(`${where}: A-${n} has no name`);
  }
  if (!people.has(1)) {
    if (!errors.length) wrong(files['ancestors.csv'] === undefined ? 'There is no ancestors.csv' : 'ancestors.csv has no row with Ahnentafel 1, so the tree has nobody to lead to');
    return { data: null, errors, warnings };
  }
  const upward = [...people.keys()].sort((a, b) => a - b), half = n => Math.floor(n / 2);
  for (const n of upward) if (n > 1 && !people.has(half(n))) {    // a line must be unbroken to be drawn
    warnings.push(`A-${n} ${people.get(n).name} is left out, because A-${half(n)} (the child) has no row`); people.delete(n);
  }
  const ids = upward.filter(n => people.has(n)), all = ids.map(n => people.get(n));
  for (const p of all) if (p.same && (!people.has(p.same) || people.get(p.same).same)) {
    wrong(`A-${p.n} is the same person as A-${p.same}, which is not a usable row`); p.same = null;
  }
  const real = p => p.same ? people.get(p.same) : p;

  /* x is where someone's thread starts, in years. est means that no birth year is recorded. */
  for (const p of all.toReversed()) {
    if (p.status === 'living') {                              // forward from their parents
      const up = [2 * p.n, 2 * p.n + 1].map(q => people.get(q)?.x).filter(x => x !== undefined);
      p.x = p.b || (up.length ? Math.max(...up) + 28 : 1950); p.est = p.b === null;
    } else if (p.b) { p.x = p.b; p.est = false; }
  }
  for (const p of all) if (p.x === undefined) {               // back from their marriage or child
    p.x = p.m ? p.m - 23 : (people.get(half(p.n))?.x ?? 1950) - (p.n % 2 ? 27 : 30); p.est = true;
  }
  for (const p of all) if (p.same) { p.x = real(p).x; p.est = real(p).est; }
  for (const p of all.slice(1)) {
    const child = people.get(half(p.n));
    if (child.x - p.x < 13 && !p.same) {
      warnings.push(`A-${p.n} ${p.name} (${p.x}) is too close in age to their child A-${child.n} ${child.name} (${child.x}). Check the dates`);
      p.x = child.x - 25; p.est = true;
    }
  }

  /* places.csv, and borders.csv: for a place with an area, its name without the country, today's country, and [from, to, country] spans */
  const places = {}, areas = {}, borders = {};
  for (const [where, r] of rows('places.csv')) {
    if (!r.Place) wrong(`${where}: the place has no name`);
    if (!(Math.abs(parseFloat(r.Lat)) <= 90 && Math.abs(parseFloat(r.Lon)) <= 180)) { wrong(`${where}: ${r.Place} needs a latitude and a longitude`); continue; }
    if (!['town', 'area', 'region'].includes(r.Kind)) wrong(`${where}: Kind should be town, area or region, not "${r.Kind}"`);
    places[r.Place] = { at: [+r.Lat, +r.Lon], kind: r.Kind, since: number(r.Since, where, 'Since') || 0, area: r.Area };
  }
  for (const [where, r] of rows('borders.csv')) {
    const spans = areas[r.Area] ||= [], last = spans.at(-1);
    if (last && +r.From !== last[1]) wrong(`${where}: ${r.Area}: the row from ${r.From} should start where the last one ends`);
    spans.push([+r.From, +r.To || 9999, r.Country]);
  }
  for (const [area, spans] of Object.entries(areas)) if (spans.at(-1)[1] !== 9999) wrong(`borders.csv: ${area}: the last row should have no To`);
  for (const [name, { area }] of Object.entries(places)) if (area) {
    if (!areas[area]) { wrong(`places.csv: ${name} is in the area "${area}", which borders.csv does not have`); continue; }
    const spans = areas[area], now = spans.at(-1)[2], tail = [`, ${now}`, now].find(t => name.endsWith(t) && (t !== now || name === now));
    borders[name] = { base: tail ? name.slice(0, -tail.length) : name, now, spans };
  }

  /* life.csv: p.life is [year, place, what, note] in order, and p.start is where someone begins */
  for (const p of all) { p.life = []; p.start = null; }
  for (const [where, r] of rows('life.csv')) {
    const n = number(r.Ahnentafel, where, 'Ahnentafel'), p = people.get(n), what = r.What;
    if (!p) { wrong(`${where}: A-${n} is not in the tree`); continue; }
    if (p.same) { wrong(`${where}: A-${n} is the same person as A-${p.same}, so this row belongs to A-${p.same}`); continue; }
    if (!places[r.Place]) { wrong(`${where}: "${r.Place}" is not in places.csv`); continue; }
    let year = number(r.Year, where, 'Year');
    if (year === null && what === 'Died') year = p.d;
    else if (year === null) { p.start = r.Place; p.assumed = what === 'Assumed'; year = p.x; }
    if (year === null) { wrong(`${where}: A-${n} has no year of death in ancestors.csv`); continue; }
    if (what !== 'Assumed') p.life.push([year, r.Place, what, r.Note]);
  }
  for (const p of all) if (!p.same) {                         // nothing at birth: the first place known, or where the child starts
    p.life.sort((a, b) => a[0] - b[0]);
    if (!p.start) { p.start = p.life[0]?.[1] || people.get(half(p.n))?.start || null; p.assumed = true; }
    if (p.assumed && p.start) {                               // a guess cannot be older than the settlement itself
      const since = places[p.start].since || places[p.start.split(', ').at(-1)]?.since;
      if (since > p.x) p.since = since;
    }
  }
  for (const p of all) if (p.same) { p.start = real(p).start; p.life = real(p).life; }

  /* p.then: the country, at the time, of the place someone was born or is taken to have been */
  for (const p of all) {
    const q = real(p), at = q.start, sure = q.life.some(e => e[2] === 'Born');
    if (!at || (q.status === 'living' && !sure)) continue;
    if (q.since && !sure) { p.then = { at, known: false, why: '', lands: [], now: null, since: q.since }; continue; }
    const why = q.est ? 'estimated' : q.how || '', [before, after] = { estimated: [15, 15], before: [15, 0], after: [0, 15], about: [5, 5] }[why] || [0, 0];
    const spans = borders[at]?.spans || [[0, 9999, at.split(', ').at(-1)]];
    const lands = spans.filter(([from, to]) => from <= q.x + after && to >= q.x - before).map(([, to, country]) => [country, to]);
    p.then = { at, known: sure, why, lands, now: spans.at(-1)[2] };
  }

  /* stories.md, bios.md, and crossings.csv with its text in arrivals.md */
  const stories = [];
  for (const [head, body] of sections('stories.md')) {
    const m = head.match(/^(\d+)\. (.*)/); if (!m) continue;
    const id = +m[1], pin = body.match(/^\s*\*On the river: A-(\d+), (\d{4})\.\*\n/);
    if (stories.some(s => s.id === id)) wrong(`stories.md: two stories are numbered ${id}`);
    if (!pin || !people.has(+pin[1])) { wrong(`stories.md: story ${id} needs a line "*On the river: A-6, 1940.*" under its heading, naming someone in the tree`); continue; }
    stories.push({
      id, n: +pin[1], year: +pin[2], title: m[2].replace(/ \([\d-]+\)$/, ''), when: m[2].match(/ \(([^()]*\d{4}[^()]*)\)$/)?.[1] || '',
      html: markdown(body.slice(pin[0].length)).replace(/^<p>(?=<b>)/, '<p class="sure">'),    // "Confirmed. 4x great-grandfather"
    });
  }
  stories.sort((a, b) => a.year - b.year);
  const whole = body => body.split(/^(?:---|# )/m)[0];
  for (const [head, body] of sections('bios.md')) {
    const n = +head.match(/^A-(\d+)\b/)?.[1]; if (!n) continue;
    if (!people.has(n) || people.get(n).bio !== undefined) { warnings.push(`bios.md: A-${n} ${people.has(n) ? 'has two sections' : 'is not in the tree'}, so one is left out`); continue; }
    people.get(n).bio = markdown(whole(body));
  }
  const crossings = [], arrivals = sections('arrivals.md');
  for (const [where, r] of rows('crossings.csv')) {
    const n = number(r.Ahnentafel, where, 'Ahnentafel'), year = number(r.Year, where, 'Year'), p = people.get(n);
    if (!p || !year) { wrong(`${where}: ${p ? 'the year is missing' : `A-${n} is not in the tree`}`); continue; }
    if (!['confirmed', 'likely', 'possible'].includes(r.Sure)) wrong(`${where}: Sure should be confirmed, likely, possible, not "${r.Sure}"`);
    const text = arrivals.find(([h]) => h.startsWith(r.Section)); if (!text) warnings.push(`arrivals.md has no section starting "${r.Section}"`);
    crossings.push({ n: p.same || n, year, until: number(r.Until, where, 'Until') || year, sure: r.Sure, when: r.When, origin: r.From, how: r.Journey,
      title: text?.[0] || p.name, html: text ? markdown(whole(text[1])) : '' });
  }
  crossings.sort((a, b) => a.year - b.year);

  for (const p of all) { delete p.m; delete p.how; }
  const used = [...new Set(all.flatMap(p => [p.start, ...p.life.map(e => e[1])]))].filter(Boolean).sort(), pick = f => Object.fromEntries(used.map(f).filter(Boolean));
  let colored = 0;
  return { errors, warnings, data: {
    title: settings.title || `${people.get(1).name.split(' ').at(-1)} family river`,
    people: all, stories, crossings, arrivals: settings.arrivals || {},
    origins: origins.map(o => [o.key, o.name, o.home ? '--home' : `--c${colored++ % COLORS}`]),
    places: pick(q => [q, [...places[q].at, places[q].kind]]), borders: pick(q => borders[q] && [q, borders[q]]),
  } };
}

/* The Markdown these files use: ### headings, lists, tables, bold, italics and links. Everything else is escaped. */
const escape = t => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' })[c]);
const inline = t => escape(t)
  .replace(/!?\[((?:[^[\]]|\[[^\]]*\])+)\]\(((?:https?:\/\/|evidence\/)(?:[^\s()]|\([^\s()]*\))+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  .replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, '$1')         // the other files are not part of the page
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<i>$1</i>')
  .replace(/\bA-(\d+)\b/g, '<a class="ref" href="#a-$1">A-$1</a>');

export function markdown(text) {
  return text.trim().split(/\n\s*\n/).map(block => {
    const lines = block.split('\n');
    if (lines[0].startsWith('### ')) return `<h4>${inline(lines[0].slice(4))}</h4>`;
    if (lines[0].startsWith('- ')) return `<ul>${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    if (lines[0].startsWith('|')) {
      const [head, ...body] = lines.filter(l => !/^\|[-|\s]+$/.test(l)).map(l => l.replace(/^\|+|\|+$/g, '').split('|').map(c => c.trim()));
      const row = (cells, tag) => `<tr>${cells.map(c => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      return `<div class="wide"><table>${row(head, 'th')}${body.map(r => row(r, 'td')).join('')}</table></div>`;
    }
    return `<p${/^[^\p{L}\p{N}_]*Sources?(?![\p{L}\p{N}_])/u.test(lines[0]) ? ' class="from"' : ''}>${inline(lines.join(' '))}</p>`;
  }).join('');
}

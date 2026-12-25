import { useLayoutEffect, useRef } from 'react';
import { ALL, ARRIVALS, ME, P, PLACES, BORDERS, crossingsOf, dates, isCalm, known, landsAt, parents, placeThen, real, short, span, storiesOf, wayDown } from './data.js';

const RESEARCH = { complete: 'Research complete', partial: 'Partly researched', cold: 'Trail is cold', living: 'Living', low_confidence: 'Doubtful' };
const SURE = { confirmed: 'Confirmed', likely: 'Likely', possible: 'Possible or unsettled' };
const Html = ({ text }) => <div dangerouslySetInnerHTML={{ __html: text }} />;      // written and escaped by read.js

const Record = ({ text }) => text.split(/(https?:\/\/[^\s)]*[^\s).,;]|\bA-\d+\b)/).map((t, i) =>
  !(i % 2) ? t : t.startsWith('http') ? <a key={i} href={t} target="_blank" rel="noopener">record</a> : P.has(+t.slice(2)) ? <a key={i} className="ref" href={`#a-${t.slice(2)}`}>{t}</a> : t);

function BirthLand({ p }) {                                    // the country at the time, and today's when it differs
  const c = p.then; if (!c) return null;
  if (c.since) return <p><b>Country at birth:</b> Not known<br /><span className="sub">Their birthplace is not recorded. The map starts them at {c.at.split(',')[0]}, which was not settled until about {c.since}.</span></p>;
  const town = (BORDERS[c.at]?.base || c.at).split(',')[0], last = c.lands.length - 1, one = !last, moved = !one || c.lands[0]?.[0] !== c.now, sub = [];
  const land = !c.lands.length ? 'Not worked out for so early a year' : one ? c.lands[0][0] : 'Not certain: ' + c.lands.map(([l, to], i) => i < last ? `${l} until ${to}` : l).join(', then ');
  if (!c.known) sub.push(`Their birthplace is not recorded. This goes by ${town}, ${p.assumed ? 'where the map starts them' : 'the first place on record'}.`);
  else if (PLACES[c.at]?.[2] === 'region') sub.push('The record does not name the town.');
  if (!one) sub.push(c.why === 'estimated' ? 'The birth year is only an estimate.' : c.why ? 'The birth year is not exact.' : 'The country changed in the year of birth.');
  return <p><b>Country at birth:</b> {land}{moved && <><br /><b>Today:</b> {c.now}</>}{sub.length > 0 && <><br /><span className="sub">{sub.join(' ')}</span></>}</p>;
}

function Places({ p }) {
  if (!p.start) return null;
  const said = p.life.filter((e, i) => !i || e[1] !== p.life[i - 1][1] || e[2] !== p.life[i - 1][2]), born = p.then?.lands.map(l => l[0]) || [];
  return <><h3>Places</h3>
    {p.assumed && <p className="sub">No birthplace is recorded. The map starts them at {p.then ? placeThen(p.start, born, true) : p.start}, from {p.life.length ? 'the first place on record' : 'the family around them'}.</p>}
    {said.length > 0 && <table><tbody>{said.map(([y, at, what, note], i) => <tr key={i}><td>{p.est && y === p.x ? 'about ' : ''}{y}</td>
      <td>{what}: {placeThen(at, y === p.x && p.then?.at === at ? born : landsAt(at, y), y === p.x)}{note && <><br /><span className="sub">{note}</span></>}</td></tr>)}</tbody></table>}</>;
}

const Path = ({ n }) => <ul className="path">{wayDown(n).map(m => <li key={m}><a href={`#a-${real(m)}`}>{short(P.get(m))}<small>{P.get(m).status === 'living' ? 'living' : P.get(m).b}</small></a></li>)}</ul>;

export function Card({ n, onMap, arrival }) {
  const card = useRef(null), landing = useRef(null), p = P.get(n), stories = storiesOf(n), came = crossingsOf(n), folks = parents(n);
  const stay = e => { const m = onMap && e.target.closest('a[href^="#a-"]'); if (m) { e.preventDefault(); location.hash = m.getAttribute('href').replace('#a-', 'map-'); } };   // a person chosen on the map opens on the map
  /* on a small screen the card lies below the view, and scrolling the two brings it up over the view */
  useLayoutEffect(() => { card.current.parentNode.scrollTop = 0; if (arrival) landing.current?.scrollIntoView(); }, [arrival]);
  const lift = () => { const both = card.current.parentNode; both.scrollTo({ top: both.scrollTop > card.current.offsetTop / 2 ? 0 : card.current.offsetTop, behavior: isCalm() ? 'auto' : 'smooth' }); };
  return <aside className="card" ref={card} aria-label={p.name} onClick={stay}>
    <div className="paper">
      <header onClick={e => e.target.closest('a') || lift()}>
        {onMap && <a className="shut" href="#map" aria-label="Close">×</a>}
        <h2>{p.name}</h2>
        <p className="sub">{p === ME ? `${known} known ancestors across ${span} years. Tap anyone to follow their line.` : <>{p.rel}, {dates(p)}</>}</p>
      </header>
      <p className="sub">{RESEARCH[p.status] || p.status}, {p.conf}{p.conf === 'unverified' ? '' : ' confidence'}{p.est && p.status !== 'living' && '. No birth year is recorded, so the starting point on the river is an estimate.'}</p>
      <BirthLand p={p} />
      {p.bio && <><Html text={p.bio} /><h3>From the records</h3></>}
      <p><Record text={p.sum} /></p>
      {stories.length > 0 && <><h3>Stories</h3>{stories.map(s => <a key={s.id} className="go" href={`#story-${s.id}`}>{s.title}<small>{s.year}</small></a>)}</>}
      {came.length > 0 && <><h3 ref={landing} className="landing">{ARRIVALS.heading}</h3>{came.map((c, i) => <details key={i} open={arrival}><summary>{c.title}<small>{c.when}</small></summary>
        <table><tbody>{[['When', c.when], ['From', c.origin], ['Journey', c.how], ['How sure', SURE[c.sure]]].map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table><Html text={c.html} /></details>)}</>}
      <Places p={p} />
      {folks.length > 0 && <><h3>Parents</h3>{folks.map(m => <a key={m} className="go" href={`#a-${real(m)}`}>{P.get(m).name}<small>{P.get(m).rel}, {dates(P.get(real(m)))}</small></a>)}</>}
      {n > 1 && <><h3>The way down to {short(ME)}</h3><Path n={n} /></>}
      {ALL.filter(q => q.same === n).map(q => <div key={q.n}><h3>And by a second way</h3><Path n={q.n} /></div>)}
      {p.need && <><h3>What would help next</h3><p><Record text={p.need} /></p></>}
    </div>
  </aside>;
}

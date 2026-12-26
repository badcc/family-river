import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ALL, ARRIVALS, CROSSINGS, MODES, P, STORIES, UPDATED, WORLD, called, dates, real } from './data.js';
import { useRoute } from './hooks.js';
import { mountMap } from './map.js';
import { Ask, CAN_ASK } from './Ask.jsx';
import { Card } from './Card.jsx';
import { River } from './River.jsx';
import { Stories } from './Stories.jsx';
import './style.css';

function Search({ prefix }) {
  const [text, setText] = useState(null), box = useRef(null), words = (text || '').toLowerCase().split(/\s+/).filter(Boolean);
  const has = (t, w) => t.toLowerCase().includes(w), hits = text === null ? [] : ALL.filter(p => !p.same && words.every(w => has(`${p.name} ${p.rel} a-${p.n} ${p.sum}`, w)))
    .sort((a, b) => words.every(w => has(b.name, w)) - words.every(w => has(a.name, w)) || a.n - b.n);
  const done = () => { setText(null); document.activeElement?.blur(); };
  const keys = e => {
    const links = [...box.current.querySelectorAll('a')], i = links.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') done(); else if (e.key === 'Enter' && i < 0) links[0]?.click(); else if (step) { e.preventDefault(); (links[i + step] || box.current.querySelector('input')).focus(); }
  };
  return <div className="search" ref={box} onKeyDown={keys} onBlur={e => { if (!box.current.contains(e.relatedTarget)) setText(null); }}>
    <input type="search" placeholder="Find a person" aria-label="Find a person or place" autoComplete="off" value={text || ''} onFocus={() => setText(t => t || '')} onChange={e => setText(e.target.value)} />
    {text !== null && <div className="hits" tabIndex="-1">{hits.map(p => <a key={p.n} href={`#${prefix}${p.n}`} onClick={done}>{p.name}<small>{p.rel}, {dates(p)}</small></a>)}{!hits.length && <p>Nobody matches that.</p>}</div>}
  </div>;
}

function Key({ mode, only, set }) {
  const m = MODES[mode], count = v => new Set(ALL.filter(p => p.n > 1 && m.of(p) === v).map(p => real(p.n))).size, picked = m.key.find(k => k[0] === only);
  return <>
    <button className="open" popoverTarget="key">{only !== undefined && picked ? <><i style={{ '--k': `var(${picked[2]})` }} />{picked[1]}</> : 'Colors'}</button>
    <div id="key" popover="auto">
      <div className="tabs" role="group" aria-label="Color the threads by">{Object.entries(MODES).map(([k, { name }]) => <button key={k} aria-pressed={k === mode} onClick={() => set({ mode: k })}>{name}</button>)}</div>
      <div role="group" aria-label="Choose one to show only those threads">{m.key.map(([v, name, c]) => <button key={v} className="line" aria-pressed={only === v} onClick={() => set({ mode, only: only === v ? undefined : v })}><i style={{ '--k': `var(${c})` }} />{name}<small>{count(v)}</small></button>)}</div>
      <p>{m.note} Tap a color to pick out its threads. On the river, a pale dot is a story. {CROSSINGS.length > 0 && ARRIVALS.note} On the map, each dot is a person, sized by how many ancestors lead to them, and hollow where the place is assumed. The map’s borders are today’s.</p>
    </div>
  </>;
}

function MapView(props) {
  const box = useRef(null), map = useRef(null);
  useEffect(() => { map.current = mountMap(box.current); return () => map.current.end(); }, []);
  useEffect(() => map.current.show(props), [props.n, props.mode, props.only]);
  return <div className="map view" ref={box} />;
}

function App() {
  const { view, n, whole, story, arrival } = useRoute(), [paint, setPaint] = useState({ mode: 'line' });
  const who = P.has(n) ? real(n) : view === 'river' ? 1 : undefined, onMap = view === 'map' && !!WORLD, tab = (name, href, on) => <a href={href} aria-current={on ? 'page' : undefined}>{name}</a>;
  return <>
    <header className="bar">
      <div className="masthead">
        <h1>{document.title}</h1>
        {UPDATED && <time dateTime={UPDATED.toISOString()} title={UPDATED.toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' })}>Updated {UPDATED.toLocaleDateString('en-US', { dateStyle: 'medium' })}</time>}
      </div>
      <nav className="tabs" aria-label="View">{tab('River', '#river', view === 'river')}{WORLD && tab('Map', '#map', view === 'map')}{STORIES.length > 0 && tab('Stories', '#stories', view === 'stories')}</nav>
      {view === 'stories' ? story && <a className="contents" href="#stories">All stories</a> : <Key {...paint} set={setPaint} />}
      {CAN_ASK && <Ask />}
      <Search prefix={onMap ? 'map-' : 'a-'} />
    </header>
    <main>
      {view === 'stories' && STORIES.length ? <Stories story={story} /> : onMap ? <MapView n={who} {...paint} /> : <div className="tree view">
        <River n={who || 1} whole={!!whole} {...paint} />
        <div className="jump">{(whole || who > 1) && <a href="#river">Back to {called(P.get(1))}</a>}{!whole && <a href="#whole">Whole river</a>}</div>
      </div>}
      {view !== 'stories' && who && <Card key={who} n={who} onMap={onMap} arrival={arrival} />}
    </main>
  </>;
}
createRoot(document.getElementById('root')).render(<App />);

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { P, STORIES, called, colour, real, short } from './data.js';
import { useKept } from './hooks.js';

const PARENTS = [2, 3].filter(n => STORIES.some(s => s.sides.has(n))), whose = n => n ? `${called(P.get(n))}’s side` : 'All';
const textOf = s => s.text ||= `${s.year} ${s.title} ${short(s.p)} ${new DOMParser().parseFromString(s.html, 'text/html').body.textContent}`.toLowerCase();
const cap = t => t[0].toUpperCase() + t.slice(1);

/* Every story is on the page, one after another, so reading on is only scrolling. */
export function Stories({ story }) {
  const [side, setSide] = useKept('side', 0), [last, setLast] = useKept('story', STORIES[0].id), [seek, setSeek] = useState('');
  const asked = STORIES.find(s => s.id === story), fits = !side || !asked || asked.sides.has(side), shown = PARENTS.length > 1 && fits ? side : 0;
  const ours = useMemo(() => STORIES.filter(s => !shown || s.sides.has(shown)), [shown]);
  const page = useRef(null), index = useRef(null), now = ours.some(s => s.id === last) ? last : ours[0].id;
  const words = seek.toLowerCase().split(/\s+/).filter(Boolean), found = ours.filter(s => words.every(w => textOf(s).includes(w)));

  const goTo = id => { page.current.querySelector(`#story-${id}`)?.scrollIntoView(); };
  useLayoutEffect(() => { goTo(asked ? asked.id : now); }, [story, shown]);
  useEffect(() => { index.current.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [now, shown]);
  const onScroll = () => {                                    // the story under the top third of the page is the one being read
    const el = page.current, line = el.scrollTop + el.clientHeight / 3; if (!el.clientHeight) return;
    const at = [...el.children].findLast(a => a.offsetTop <= line), id = at && +at.id.slice(6);
    if (id && id !== now) { setLast(id); try { history.replaceState(null, '', `#story-${id}`); } catch { /* some previews refuse a new address */ } }
  };
  const pick = n => { setSide(n); if (asked && n && !asked.sides.has(n)) location.hash = 'stories'; };

  return <div className={`stories view${asked ? ' reading' : ''}`}>
    <nav className="index" ref={index} aria-label="All stories, oldest first">
      <div className="top">
        {PARENTS.length > 1 && <div className="tabs" role="group" aria-label="Whose family">{[0, ...PARENTS].map(n => <button key={n} aria-pressed={shown === n} onClick={() => pick(n)}>{whose(n)}</button>)}</div>}
        <input type="search" placeholder="Find a story" aria-label="Find a story" value={seek} onChange={e => setSeek(e.target.value)} />
      </div>
      {found.map(s => <a key={s.id} href={`#story-${s.id}`} aria-current={s.id === now || undefined} onClick={() => goTo(s.id)}><b>{s.year}</b><span>{s.bare}</span></a>)}
      {!found.length && <p>No story{shown ? ` on ${whose(shown)}` : ''} mentions that.</p>}
    </nav>
    <div className="page" ref={page} onScroll={onScroll}>
      {ours.map(s => <article key={s.id} id={`story-${s.id}`} style={{ '--k': `var(${colour(s.p, 'line')})` }}>
        <p className="when">{cap(s.when || `${s.year}`).replace(/(\d)-(\d)/g, '$1–$2')}</p><h2>{s.bare}</h2>
        <div dangerouslySetInnerHTML={{ __html: s.html }} />
        <p className="who"><a href={`#a-${real(s.n)}`}>See {short(s.p)} on the river</a></p>
      </article>)}
    </div>
  </div>;
}

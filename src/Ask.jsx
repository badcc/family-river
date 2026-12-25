import { useEffect, useRef, useState } from 'react';
import { P, STORIES, short } from './data.js';
import { parse, useKept } from './hooks.js';
import { markdown } from './read.js';

/* "Add or fix something": what people send goes to the server beside the page, and an assistant works on it and answers here.
   Only the website has such a server. A copy opened on someone's own computer shows no button. */
export const CAN_ASK = !!document.querySelector('meta[name=requests]');
const MAX_MB = 50, day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

async function call(path, body) {
  const r = await fetch(`requests${path}`, body === undefined ? {} : { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body) }).catch(() => null), answer = await r?.json().catch(() => null);
  if (!r?.ok || !answer) throw Error(answer?.error || 'That didn’t go through. What you wrote is still here, so please try again.');
  return answer;
}
function subject() {                                          // what is on the page behind the box
  const { view, n, story } = parse(), s = view === 'stories' && STORIES.find(x => x.id === story);
  return s ? { about: s.bare, link: `#story-${s.id}` } : n > 1 && P.has(n) ? { about: short(P.get(n)), link: `#a-${n}` } : null;
}

function Write({ to, about, onSent }) {
  const [text, setText] = useKept(`draft ${to || ''}`, ''), [name, setName] = useKept('name', ''), [files, setFiles] = useState([]), [on, setOn] = useState(about), [busy, setBusy] = useState(''), [wrong, setWrong] = useState('');
  const add = e => {
    const list = [...e.target.files], large = list.find(f => f.size > MAX_MB * 2 ** 20); e.target.value = '';
    setWrong(large ? `${large.name} is larger than ${MAX_MB} MB, so it was left out.` : ''); setFiles(f => [...f, ...list.filter(x => x.size <= MAX_MB * 2 ** 20)]);
  };
  const send = async e => {
    e.preventDefault(); setWrong('');
    try {
      const ids = []; for (const [i, f] of files.entries()) { setBusy(`Sending file ${i + 1} of ${files.length}…`); ids.push((await call(`/files/${encodeURIComponent(f.name.replace(/[/\\]/g, '-'))}`, f)).id); }
      setBusy('Sending…'); const sent = await call(to ? `/${to}` : '', { text, name, files: ids, ...on });
      setText(''); setFiles([]); await onSent(sent.n);
    } catch (e) { setWrong(e.message); }
    setBusy('');
  };
  return <form onSubmit={send}>
    {on && <p className="sub">About {on.about}. <button type="button" className="plain" onClick={() => setOn(null)}>It’s about something else</button></p>}
    <textarea rows={to ? 2 : 5} aria-label={to ? 'Your answer' : 'What you want to add or fix'} placeholder={to ? 'Write back' : 'A memory, a correction, a question…'} value={text} onChange={e => setText(e.target.value)} />
    {files.length > 0 && <ul>{files.map((f, i) => <li key={i}>{f.name} <button type="button" className="plain" aria-label={`Leave out ${f.name}`} onClick={() => setFiles(files.filter(x => x !== f))}>Remove</button></li>)}</ul>}
    <div className="send">
      <label className="plain">Add photos or files<input type="file" multiple onChange={add} /></label>
      <input required maxLength="40" placeholder="Your first name" aria-label="Your first name" autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} />
      <button className="do" disabled={!!busy || !(text.trim() || files.length)}>{busy || 'Send'}</button>
    </div>
    {wrong && <p role="alert">{wrong}</p>}
  </form>;
}

function Request({ r, owner, open, refresh }) {
  const [wrong, setWrong] = useState(''), [first] = r.messages, last = r.messages.at(-1);
  const state = r.working ? 'Being worked on' : r.undone ? 'Undone' : r.live ? 'Changed' : r.changed ? 'Changed, and here in a minute' : 'Answered';
  const undo = async () => { if (!confirm('Take back everything this request changed?')) return; try { await call(`/${r.n}/undo`, ''); await refresh(); } catch (e) { setWrong(e.message); } };
  return <details open={open}>
    <summary>{first.text.slice(0, 90)}{first.text.length > 90 && '…'}<small>{first.who}, {day(first.when)}. {state}</small></summary>
    {r.messages.map((m, i) => <div key={i} className={m.who ? 'said' : 'said back'}>
      <p className="sub">{m.who || 'The assistant'}, {day(m.when)}{m.about && `, about ${m.about}`}</p>
      {m.who ? <p className="own">{m.text}</p> : <div dangerouslySetInnerHTML={{ __html: markdown(m.text) }} />}
      {m.files.length > 0 && <p className="sub">Sent with it: {m.files.join(', ')}</p>}
    </div>)}
    {r.working && <p className="sub">The assistant is on it. That can take a few minutes, or up to an hour if there is much to look up. You can close this and come back.</p>}
    {r.live && new Date(last.when) > performance.timeOrigin && <p><button className="plain" onClick={() => location.reload()}>Load the page again to see it</button></p>}
    <Write to={r.n} onSent={refresh} />
    {owner && r.live && !r.working && <p><button className="plain" onClick={undo}>Undo this change</button></p>}
    {wrong && <p role="alert">{wrong}</p>}
  </details>;
}

export function Ask() {
  const box = useRef(null), [about, setAbout] = useState(), [list, setList] = useState(null), [wrong, setWrong] = useState(''), [sent, setSent] = useState(0), shown = about !== undefined;
  const refresh = () => call('').then(l => { setList(l); setWrong(''); }, () => setWrong('The earlier requests can’t be shown right now.'));
  useEffect(() => { if (!shown) return; box.current.showModal(); refresh(); const again = setInterval(refresh, 15_000); return () => clearInterval(again); }, [shown]);
  const close = () => box.current.close();
  return <>
    <button className="open add" onClick={() => setAbout(subject())}>Add<span> or fix something</span></button>
    {shown && <dialog ref={box} className="ask" aria-labelledby="ask" onClose={() => setAbout(undefined)} onClick={e => { if (e.target === box.current || e.target.closest('a[href^="#"]')) close(); }}>
      <div className="paper">
        <button className="shut" aria-label="Close" onClick={close}>×</button>
        <h2 id="ask">Add or fix something</h2>
        <p>Tell us what you know, what is wrong, or what you’d like to find out. An assistant, not a person, looks into it, changes the pages and answers here. Only people with your password, and whoever looks after this site, can read it here.</p>
        <Write about={about} onSent={async n => { setSent(n); await refresh(); }} />
        {list?.trouble && <p role="alert">{list.trouble}</p>}
        {wrong && <p className="sub">{wrong}</p>}
        {list?.requests.length > 0 && <><h3>Asked so far</h3>{list.requests.map(r => <Request key={r.n} r={r} owner={list.owner} open={r.n === sent} refresh={refresh} />)}</>}
      </div>
    </dialog>}
  </>;
}

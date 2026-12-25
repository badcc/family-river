// What people ask for on the website. Each request is an issue in the family's repository, and every message is a comment.
// GitHub keeps all of it, and the workflow there does the work. Here, everyone sees only what was sent with their own login, and the
// owner sees everything.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { api, contains, git, gitEnv, quiet, readMessage, writeMessage } from './github.mjs';

const MAX_MB = 50, MAX_FILES = 20, SEEN = 10_000;

export class Refused extends Error {}                          // its message is shown to the person
const refuse = message => { throw new Refused(message); };

const mayRead = ({ login, owner }, first) => owner || (!!login && first.login === login);   // user, and the message that a request began with

const line = (text, max) => String(text ?? '').replace(/[\s*[\]()<>`]+/g, ' ').trim().slice(0, max);

export function requests({ repo, folder, home, incoming }) {
  mkdirSync(incoming, { recursive: true });
  let seen, seenAt = 0;
  const forget = () => { seenAt = 0; };

  async function list(user) {
    if (Date.now() - seenAt > SEEN) {
      seenAt = Date.now();
      seen = Promise.all([api(`${repo}/issues?state=all&per_page=30`), api(`${repo}/issues/comments?sort=created&direction=desc&per_page=100`)]);
      seen.catch(forget);
    }
    const [issues, comments] = await seen, out = [];
    for (const issue of issues) if (!issue.pull_request) {
      const own = comments.filter(c => c.issue_url.endsWith(`/issues/${issue.number}`)).reverse(), messages = [issue, ...own].map(readMessage), last = messages.at(-1);
      if (!mayRead(user, messages[0])) continue;
      const change = messages.findLastIndex(m => m.changed), undone = change >= 0 && messages.slice(change).some(m => m.undone);
      const live = change >= 0 && !undone && await contains(folder, messages[change].changed);
      out.push({ n: issue.number, messages: messages.map(({ changed, undone, login, ...m }) => m), changed: change >= 0, live, undone, working: last.who !== null });
    }
    return out;
  }

  /* Files arrive one at a time and wait here until the request is sent */
  async function receive(req, name) {
    const safe = name.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+/, '').slice(-100) || 'file', id = randomBytes(12).toString('hex');
    const disk = statfsSync(incoming); if (disk.bavail * disk.bsize < 2 ** 30) refuse('There is no room for more files right now.');
    const large = `${safe} is larger than ${MAX_MB} MB`; if (+req.headers['content-length'] > MAX_MB * 2 ** 20) refuse(large);
    mkdirSync(join(incoming, id)); let size = 0;
    const measure = new Transform({ transform(chunk, _, next) { next((size += chunk.length) > MAX_MB * 2 ** 20 ? new Refused(large) : null, chunk); } });
    try { await pipeline(req, measure, createWriteStream(join(incoming, id, safe))); } catch (e) { rmSync(join(incoming, id), { recursive: true }); throw e; }
    return { id, name: safe };
  }
  const tidy = () => { for (const id of readdirSync(incoming)) if (Date.now() - statSync(join(incoming, id)).mtimeMs > 864e5) rmSync(join(incoming, id), { recursive: true }); };

  /* Files go to a branch of their own, so the originals are kept and the family's files change only through the workflow */
  async function keep(ids) {
    const folders = ids.map(id => /^[0-9a-f]{24}$/.test(id) && existsSync(join(incoming, id)) ? join(incoming, id) : refuse('A file got lost on the way. Please add the files again.'));
    const entries = new Map;
    for (const dir of folders) { let [name] = readdirSync(dir); const path = join(dir, name); for (let i = 2; entries.has(name); i++) name = `${i}-${readdirSync(dir)[0]}`; entries.set(name, await git(folder, 'hash-object', '-w', '--no-filters', path)); }
    const made = execFile('git', ['-C', folder, 'mktree', '-z'], { env: gitEnv }), tree = new Promise((done, fail) => { let out = ''; made.stdout.on('data', d => { out += d; }); made.on('close', code => code ? fail(Error('git mktree failed')) : done(out.trim())); });
    made.stdin.end([...entries].map(([name, blob]) => `100644 blob ${blob}\t${name}\0`).join(''));
    const commit = await git(folder, '-c', 'user.name=Website', '-c', 'user.email=website@localhost', 'commit-tree', await tree, '-m', 'Files sent on the website');
    const branch = `uploads/${new Date().toISOString().slice(0, 10)}-${commit.slice(0, 8)}`;
    await git(folder, 'push', '--quiet', 'origin', `${commit}:refs/heads/${branch}`);
    for (const dir of folders) rmSync(dir, { recursive: true });
    return { branch, files: [...entries.keys()] };
  }

  /* from is the view it was sent from, such as a-4/, so that its link opens for whoever sent it */
  async function send(user, from, { text, name, about, link, files = [] }, n) {
    const message = { text: String(text ?? '').trim(), name: line(name, 40), login: user.login, about: line(about, 100), link: home + from + (/^#[a-z0-9-]{0,40}$/.test(link) ? link : '') };
    if (!message.name) refuse('Please add your first name.');
    if (!message.text && !files.length) refuse('Please write something, or add a file.');
    if (message.text.length > 20_000) refuse('That is too long for one message. Please send it as a file.');
    if (!Array.isArray(files) || files.length > MAX_FILES) refuse(`Please send at most ${MAX_FILES} files at a time.`);
    if (n && !mayRead(user, readMessage(await api(`${repo}/issues/${n}`)))) refuse('That request can’t be found.');
    const kept = files.length ? await keep(files.map(String)) : {}, body = writeMessage({ ...message, text: message.text || 'See the files.', files: kept.files }, repo, kept.branch);
    if (n) await api(`${repo}/issues/${n}/comments`, { body });
    else ({ number: n } = await api(`${repo}/issues`, { title: quiet(`${message.name}: ${line(message.text, 60) || kept.files.join(', ').slice(0, 60)}`), body }));
    forget(); return { n };
  }
  const undo = async n => { await api(`${repo}/issues/${n}/comments`, { body: '/undo' }); forget(); return { n }; };
  return { list, receive, send, undo, tidy };
}

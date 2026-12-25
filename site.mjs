// The website: every family in FAMILIES, kept up to date from GitHub. It expects a login in front of it, which decides who may
// open which address and gives their name as X-User. Settings are in .env.example.
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { check } from './check.mjs';
import { contains, git, GITHUB } from './github.mjs';
import { Refused, requests } from './requests.mjs';
import { partsOf, reply, serveFamily } from './serve.mjs';

const { FAMILIES = '', SITE = '', BASE = '', OWNER = '', HEAD = '', DATA = '/data', PORT = '8000', PULL_SECONDS = '60' } = process.env;
const families = new Map(FAMILIES.split(/\s+/).filter(Boolean).map(entry => {
  const [name, repo] = entry.split('='), folder = join(DATA, name), home = `${BASE}/${name}/`;
  return [name, { name, repo, folder, home, trouble: '', ...requests({ repo, folder, home: SITE + home, incoming: join(DATA, 'incoming', name) }) }];
}));
if (!families.size) { console.error('FAMILIES is empty. See .env.example'); process.exit(1); }

/* Take what is new on GitHub, if it passes the checks. It is never forced: if someone rewrote the history there, this copy
   stays as it was, whole, and says so. Nothing is served between the merge and the check, because both hold up the server. */
async function pull(f) {
  let trouble = '';
  try {
    if (!existsSync(f.folder)) {                              // copied aside first, so that there is never half a copy
      const aside = `${f.folder}.new`; rmSync(aside, { recursive: true, force: true }); mkdirSync(DATA, { recursive: true });
      await git(DATA, 'clone', '--quiet', '--single-branch', '--branch', 'main', `${GITHUB}/${f.repo}.git`, aside); renameSync(aside, f.folder);
    }
    await git(f.folder, 'fetch', '--quiet', 'origin', 'main');
    const [now, next] = [await git(f.folder, 'rev-parse', 'HEAD'), await git(f.folder, 'rev-parse', 'FETCH_HEAD')];
    if (next !== now && next !== f.bad) {
      if (!await contains(f.folder, now, next)) trouble = 'The history on GitHub was rewritten. This site still has all of it: see "If the history is rewritten" in the README of family-river.';
      else {
        const sync = (...args) => execFileSync('git', ['-C', f.folder, ...args], { stdio: 'pipe' });
        sync('merge', '--quiet', '--ff-only', next);
        const { errors } = check(f.folder);
        if (errors.length) { sync('reset', '--quiet', '--hard', now); f.bad = next; f.badWhy = `The newest version on GitHub has a problem, so this is the one before it. ${errors.slice(0, 5).join('. ')}`; }
        else { f.bad = null; console.log(`${f.name} is now at ${next.slice(0, 8)}`); }
      }
    }
    if (next === f.bad) trouble = f.badWhy;
    f.tidy();
  } catch (e) { trouble = 'GitHub could not be reached.'; console.error(`${f.name}: ${e.message}`); }
  if (trouble && trouble !== f.trouble) console.error(`${f.name}: ${trouble}`);
  f.trouble = trouble;
}
for (const f of families.values()) (async function again() { await pull(f); setTimeout(again, PULL_SECONDS * 1000); })();

async function json(req) {
  let text = ''; for await (const chunk of req.setEncoding('utf8')) if ((text += chunk).length > 1e5) throw new Refused('That is too long. Please send it as a file.');
  try { const v = JSON.parse(text); if (v && typeof v === 'object') return v; } catch { /* below */ } throw new Refused('That did not arrive in one piece. Please try again.');
}
async function handleRequests(req, f, from, [first, second]) {
  const login = req.headers['x-user'] || '', owner = !!OWNER && login === OWNER, user = { login, owner };
  if (req.method === 'GET' && !first) return { requests: await f.list(user), owner, trouble: owner ? f.trouble : '' };
  if (req.method !== 'POST' || req.headers['sec-fetch-site'] !== 'same-origin') throw new Refused('That is not possible from here.');   // another site can't send in someone's name
  if (first === 'files' && second) return f.receive(req, second);
  if (!first) return f.send(user, from, await json(req));
  if (/^\d+$/.test(first) && !second) return f.send(user, from, await json(req), +first);
  if (/^\d+$/.test(first) && second === 'undo' && owner) return f.undo(+first);
  throw new Refused('That is not possible from here.');
}

createServer(async (req, res) => {
  const parts = partsOf(req), base = BASE.split('/').filter(Boolean);
  if (!parts || base.some((b, i) => parts[i] !== b)) return reply(res, parts ? 404 : 400, 'Not found');
  const [name, ...rest] = parts.slice(base.length), f = families.get(name);
  if (!f || !rest.length) return f ? res.writeHead(302, { Location: f.home }).end() : reply(res, 404, 'Not found');
  if (!existsSync(join(f.folder, 'ancestors.csv'))) return reply(res, 503, 'Fetching the family from GitHub. Try again in a minute.');
  try {
    const from = /^a-[1-9]\d*$/.test(rest[0]) ? `${rest[0]}/` : '', [what, ...more] = from ? rest.slice(1) : rest;
    if (what !== 'requests') return serveFamily(req, res, f.folder, rest.join('/'), `${HEAD}<meta name="requests">`);
    reply(res, 200, JSON.stringify(await handleRequests(req, f, from, more)), 'application/json');
  } catch (e) {
    if (!(e instanceof Refused)) console.error(`${f.name}: ${e.message}`);
    if (!res.headersSent) reply(res, e instanceof Refused ? 400 : 502, JSON.stringify({ error: e instanceof Refused ? e.message : 'GitHub did not answer. Please try again in a minute.' }), 'application/json');
  }
}).listen(+PORT, () => console.log(`Serving ${[...families.keys()].join(' and ')} on port ${PORT}`));

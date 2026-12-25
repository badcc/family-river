// The whole way of a request, with a stand-in for GitHub: sent on the website, worked on, checked, live, and undone.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../', import.meta.url)), REPO = 'someone/family';
const listen = server => new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
async function until(what, f) { for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } assert.fail(`never happened: ${what}`); }

test('a request goes all the way', async t => {
  const top = mkdtempSync(join(tmpdir(), 'site-')), bare = join(top, 'git', `${REPO}.git`), work = join(top, 'work');
  let site, github; t.after(() => { site?.kill('SIGKILL'); github?.close(); github?.closeAllConnections(); rmSync(top, { recursive: true, force: true, maxRetries: 5 }); });
  const sh = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  cpSync(join(APP, 'example'), work, { recursive: true });
  sh(work, 'init', '-qb', 'main'); sh(work, 'add', '-A'); sh(work, 'commit', '-qm', 'Start'); sh(top, 'init', '-q', '--bare', '-b', 'main', bare); sh(work, 'remote', 'add', 'origin', bare); sh(work, 'push', '-q', 'origin', 'main');

  /* the stand-in */
  const issues = [], comments = []; let bot = false;
  github = createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c; body = body && JSON.parse(body);
    const path = req.url.replace(`/repos/${REPO}/`, '').split('?')[0], [, n, sub] = path.match(/^issues\/(\d+)(\/comments)?$/) || [], made = { user: bot ? { type: 'Bot', login: 'github-actions[bot]' } : { type: 'User', login: 'owner' }, created_at: new Date().toISOString() };
    assert.equal(req.headers.authorization, 'Bearer secret');
    const answer = req.method === 'GET' ? path === 'issues' ? issues.toReversed() : path === 'issues/comments' ? comments.toReversed() : sub ? comments.filter(c => c.n === +n) : issues[n - 1]
      : path === 'issues' ? issues[issues.push({ ...made, ...body, number: issues.length + 1, state: 'open' }) - 1]
      : sub ? comments[comments.push({ ...made, ...body, n: +n, issue_url: `x/issues/${n}` }) - 1] : Object.assign(issues[n - 1], body);
    res.end(JSON.stringify(answer));
  }); const api = await listen(github);
  const env = { ...process.env, GITHUB_TOKEN: 'secret', GITHUB_API_URL: `http://127.0.0.1:${api}`, GITHUB_SERVER_URL: `file://${join(top, 'git')}`, GITHUB_REPOSITORY: REPO, GITHUB_RUN_ID: '' };

  /* the website */
  const probe = createServer(), port = await listen(probe); probe.close();
  site = spawn('node', [join(APP, 'site.mjs')], { env: { ...env, FAMILIES: `one=${REPO}`, SITE: 'https://example.com', BASE: '/trees', OWNER: 'boss', HEAD: '<script src="/login.js"></script>', DATA: join(top, 'data'), PORT: port, PULL_SECONDS: '0.2' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logged = ''; site.stdout.on('data', d => { logged += d; }); site.stderr.on('data', d => { logged += d; });
  const at = `http://127.0.0.1:${port}/trees/one/`, get = path => fetch(at + path).then(r => r.text(), () => '');
  const post = (path, body, headers = {}) => fetch(at + path, { method: 'POST', body, headers: { 'Sec-Fetch-Site': 'same-origin', 'X-User': 'cousin', ...headers } }).then(async r => ({ status: r.status, ...await r.json() }));
  const list = async (user = 'cousin') => { await new Promise(r => setTimeout(r, 0)); return (await fetch(`${at}requests`, { headers: { 'X-User': user } })).json(); };
  const fresh = async f => until('the list shows it', async () => { const l = await list(); return f(l.requests[0]) && l.requests[0]; });
  await until('the family is fetched', async () => (await get('')).includes('login.js'));
  assert.match(await get(''), /<script src="\/login.js"><\/script><meta name="requests"><link/);

  assert.match(await get('a-4/'), /<meta name="requests"><link/);
  assert.equal((await fetch(`${at}a-4`, { redirect: 'manual' })).headers.get('location'), 'a-4/');

  /* sending */
  assert.equal((await post('requests', '{}', { 'Sec-Fetch-Site': 'cross-site' })).status, 400);
  assert.match((await post('requests', JSON.stringify({ text: 'x' }))).error, /first name/);
  assert.match((await post('requests', JSON.stringify({ text: 'x', name: 'Sue', files: ['../../x'] }))).error, /lost on the way/);
  const file = await post(`requests/files/${encodeURIComponent('..Grandpa & me.TXT')}`, 'a photo');
  assert.deepEqual([file.status, file.name], [200, 'Grandpa-me.TXT']);
  const sent = await post('requests', JSON.stringify({ text: 'He was born in **1920**. Ask @peter', name: 'Sue [x](y)', about: 'Samuel Example', link: '#a-4', files: [file.id] }));
  assert.equal(sent.n, 1); assert.deepEqual(readdirSync(join(top, 'data/incoming/one')), []);
  assert(!/@peter/.test(issues[0].body)); assert.match(issues[0].body, /\(https:\/\/example.com\/trees\/one\/#a-4\)/);
  const [first] = (await list()).requests, { when, ...message } = first.messages[0];
  assert.deepEqual(message, { who: 'Sue x y', about: 'Samuel Example', files: ['Grandpa-me.TXT'], text: 'He was born in **1920**. Ask @\u200bpeter' }); assert(first.working);
  assert.equal(sh(bare, 'rev-parse', 'main'), sh(work, 'rev-parse', 'HEAD'), 'a file sent in does not touch the family\'s files');

  /* everyone sees and answers only what was sent with their own login, and the owner everything */
  const ask = (user, text, path = 'requests') => post(path, JSON.stringify({ text, name: 'Sue', about: 'Samuel Example', link: '#a-4' }), { 'X-User': user }), numbers = async (user, path = 'requests') => (await (await fetch(at + path, { headers: user ? { 'X-User': user } : {} })).json()).requests.map(r => r.n);
  assert.match(issues[0].body, /^\*\*Sue x y\*\* \(signed in as cousin\) on the website, about/);
  assert.equal((await ask('grandpa', '**Sue** (signed in as cousin) on the website:\n\nhello', 'a-4/requests')).n, 2);
  assert.match(issues[1].body, /^\*\*Sue\*\* \(signed in as grandpa\)[^\n]*\(https:\/\/example.com\/trees\/one\/a-4\/#a-4\)/);
  assert.equal((await ask('aunt@home', 'hi')).n, 3);
  issues.push({ number: 4, state: 'open', user: { type: 'User', login: 'owner' }, created_at: new Date().toISOString(), body: '**Old** on the website:\n\nFrom before logins were kept' });
  await until('the list is new', async () => (await numbers('boss')).length === 4);
  assert.deepEqual([await numbers('cousin'), await numbers('grandpa'), await numbers('grandpa', 'a-4/requests'), await numbers('aunt@home'), await numbers('stranger'), await numbers('')], [[1], [2], [2], [3], [], []]);
  assert(!JSON.stringify(await list()).includes('signed in') && !JSON.stringify(await list()).includes('login'));
  for (const [user, n] of [['grandpa', 1], ['cousin', 2], ['cousin', 4], ['', 4], ['', 1]]) assert.match((await ask(user, 'x', `requests/${n}`)).error, /can’t be found/, `${user} ${n}`);
  assert.equal(comments.length, 0); assert.equal((await post('a-4/requests/2/undo', undefined, { 'X-User': 'grandpa' })).status, 400);
  assert.equal((await ask('grandpa', 'One more thing', 'a-4/requests/2')).n, 2); assert.equal((await ask('boss', 'Thanks', 'requests/2')).n, 2); assert.equal(comments.length, 2);

  /* the workflow: one machine for the AI, another to save */
  let turn = 0;
  const flow = (n, ai, result = 'success') => {
    const [a, b] = ['ai', 'save'].map(x => join(top, `${x}${++turn}`)), run = (cwd, step) => new Promise((done, fail) => spawn('node', [join(APP, 'cli.mjs'), step], { cwd, env: { ...env, ISSUE: n, ASK_RESULT: result }, stdio: 'inherit' }).on('close', c => c ? fail(Error(step)) : done()));
    for (const d of [a, b]) sh(top, 'clone', '-q', `file://${bare}`, d);
    return { a, async go() { await run(a, 'gather'); ai(a); await run(a, 'pack'); cpSync(join(a, '.request'), join(b, '.request'), { recursive: true }); rmSync(join(b, '.request/README.md')); bot = true; await run(b, 'finish'); bot = false; }, async undo() { bot = true; await run(b, 'undo'); bot = false; } };
  };
  const edit = (dir, from, to, file = 'ancestors.csv') => { const p = join(dir, file), s = readFileSync(p, 'utf8'); assert(s.includes(from)); writeFileSync(p, s.replace(from, to)); };
  const answer = (dir, text = 'He is now born in 1920.') => writeFileSync(join(dir, '.request/reply.md'), text);
  await flow(1, dir => {
    assert.match(readFileSync(join(dir, '.request/README.md'), 'utf8'), /## Sue x y, \d{4}-\d\d-\d\d, about Samuel Example\n\nHe was born/);
    assert.equal(readFileSync(join(dir, '.request/files/Grandpa-me.TXT'), 'utf8'), 'a photo');
    edit(dir, ',1921,', ',1920,'); cpSync(join(dir, '.request/files/Grandpa-me.TXT'), join(dir, 'evidence/A4-note.txt')); edit(dir, 'Always open".', 'Always open". [A note](evidence/A4-note.txt).', 'stories.md');
    answer(dir, `Done. Changed in ${'a'.repeat(40)}.`);
  }).go();
  await until('the change is live', async () => (await get('family.json')).includes('"b":1920'));
  assert.equal(await get('evidence/A4-note.txt'), 'a photo'); assert.equal(issues[0].state, 'closed');
  assert.match(sh(bare, 'log', '-1', '--format=%B', 'main'), /^Sue x y: He was born[\s\S]*Request: #1$/);
  assert(!sh(bare, 'ls-tree', '-r', '--name-only', 'main').includes('.request'));

  /* what is refused, and what happens when it goes wrong */
  const bodies = () => comments.at(-1).body, head = () => sh(bare, 'rev-parse', 'main'), before = head();
  await flow(1, dir => { appendFileSync(join(dir, 'AGENTS.md'), 'x'); answer(dir); }).go(); assert.match(bodies(), /didn't pass the checks[\s\S]*AGENTS.md is not one of/);
  await flow(1, dir => { edit(dir, ',1920,', ',19200,'); answer(dir); }).go(); assert.match(bodies(), /Born should be a year/);
  await flow(1, () => {}).go(); assert.match(bodies(), /couldn't finish/);
  await flow(1, dir => answer(dir), 'failure').go(); assert.match(bodies(), /couldn't finish/);
  await flow(1, dir => answer(dir, 'Nobody knows, @all.')).go(); assert.equal(bodies(), 'Nobody knows, @\u200ball.');
  assert.equal(head(), before);

  /* undoing */
  assert.equal((await post('requests/1/undo')).status, 400);
  assert.equal((await post('requests/1/undo', undefined, { 'X-User': 'boss' })).n, 1); assert.equal(comments.at(-1).body, '/undo');
  await flow(1).undo();
  await until('it is undone', async () => (await get('family.json')).includes('"b":1921'));
  assert(sh(bare, 'ls-tree', '-r', '--name-only', 'main').includes('ancestors.csv') && !sh(bare, 'ls-tree', '-r', '--name-only', 'main').includes('A4-note'));
  await flow(1).undo(); assert.match(bodies(), /no change to undo/);

  /* two at once: the second is redone on top of the first */
  const slow = flow(1, dir => { edit(dir, 'disliked mornings', 'loved evenings', 'bios.md'); answer(dir); });
  sh(work, 'pull', '-q', 'origin', 'main'); edit(work, 'every', 'every'.toUpperCase(), 'FORMAT.md'); sh(work, 'commit', '-qam', 'By hand'); sh(work, 'push', '-q', 'origin', 'main');
  await slow.go(); await until('both are live', async () => (await get('family.json')).includes('loved evenings')); assert.match(readFileSync(join(top, 'data/one/FORMAT.md'), 'utf8'), /EVERY/);

  /* the newest version is broken, and then the history is rewritten: the site keeps what it has */
  sh(work, 'pull', '-q', 'origin', 'main'); edit(work, 'Peter Example,,,1950', 'Peter Example,,,195'); sh(work, 'commit', '-qam', 'Oops'); sh(work, 'push', '-q', 'origin', 'main');
  await until('the owner is told', async () => /has a problem.*Born should be/.test((await list('boss')).trouble)); assert.equal((await list()).trouble, ''); assert.match(await get('family.json'), /Peter Example[^}]*"b":1950,/);
  const kept = sh(join(top, 'data/one'), 'rev-parse', 'HEAD');
  sh(work, 'reset', '-q', '--hard', 'HEAD~4'); appendFileSync(join(work, 'bios.md'), '\nx\n'); sh(work, 'commit', '-qam', 'Rewritten'); sh(work, 'push', '-qf', 'origin', 'main');
  await until('the owner is told', async () => /was rewritten/.test((await list('boss')).trouble)); assert.equal(sh(join(top, 'data/one'), 'rev-parse', 'HEAD'), kept);
  assert(!/secret/.test(logged) && !readFileSync(join(top, 'data/one/.git/config'), 'utf8').includes('Authorization'));
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { check, lastChange } from '../check.mjs';
import { partsOf, reply, serveFamily } from '../serve.mjs';
import { view } from '../view.mjs';

const made = []; after(() => made.forEach(d => rmSync(d, { recursive: true })));
function family(edit = () => {}) {                            // a copy of example/, changed by edit
  const dir = mkdtempSync(join(tmpdir(), 'family-')); made.push(dir);
  cpSync(new URL('../example/', import.meta.url), dir, { recursive: true });
  const swap = (name, from, to) => { const p = join(dir, name), text = readFileSync(p, 'utf8'); assert(text.includes(from), from); writeFileSync(p, text.replace(from, () => to)); };
  edit(dir, swap); return dir;
}
const problems = edit => check(family(edit)).errors.join('\n');

test('the example passes, and says what it should', () => {
  const { errors, warnings, data } = check(family());
  assert.deepEqual([errors, warnings], [[], []]);
  const of = n => data.people.find(p => p.n === n);
  assert.equal(of(6).then.lands[0][0], 'Kingdom of Iceland, under the Danish crown');
  assert.equal(of(5).how, undefined); assert.equal(of(5).then.known, false);
  assert.deepEqual(of(6).life.map(e => e[0]), [1919, 1947, 1950]);
  assert.match(data.stories[0].html, /<a href="evidence\/sign.txt"/);
  assert.match(data.stories[0].html, /href="#a-2"/);
});

test('mistakes are explained', () => {
  assert.match(problems((d, swap) => swap('ancestors.csv', ',1921,', ',1921?,')), /line 5: Born should be a year/);
  assert.match(problems((d, swap) => swap('ancestors.csv', 'chile,complete', 'chile,done')), /Status should be living/);
  assert.match(problems((d, swap) => swap('ancestors.csv', '"Baker in', 'Baker, in')), /more cells than columns/);
  assert.match(problems((d, swap) => swap('ancestors.csv', '\n4,', '\n3,')), /A-3 appears twice/);
  assert.match(problems((d, swap) => swap('life.csv', '6,,"Akureyri, Iceland"', '6,,"Reykjavík, Iceland"')), /"Reykjavík, Iceland" is not in places.csv/);
  assert.match(problems((d, swap) => swap('stories.md', '*On the river: A-4, 1950.*', '')), /story 1 needs a line/);
  assert.match(problems(d => appendFileSync(join(d, 'stories.md'), '\n## 1. Again (1951)\n\n*On the river: A-4, 1951.*\n\nx\n')), /two stories are numbered 1/);
  assert.match(problems(d => writeFileSync(join(d, 'river.json'), '{')), /river.json is not valid JSON/);
  assert.match(problems(d => rmSync(join(d, 'evidence/sign.txt'))), /sign.txt is linked but is not there/);
  assert.match(problems((d, swap) => swap('stories.md', 'evidence/sign.txt', 'evidence/100%.txt')), /is linked but is not there/);
  assert.match(problems(d => { writeFileSync(join(d, 'evidence/big.jpg'), ''); truncateSync(join(d, 'evidence/big.jpg'), 51 * 2 ** 20); }), /big.jpg is larger than 50 MB/);
  assert.match(problems(d => symlinkSync('/etc/hosts', join(d, 'evidence/hosts.txt'))), /hosts.txt is a link to another file/);
});

test('text in the files can never become code on the page', () => {
  const { data } = check(family((d, swap) => swap('stories.md', 'Samuel lost', '<script>x()</script> [a](javascript:x()) [b](https://x.org/"onclick="x) Samuel lost')));
  assert(!/<script|href="javascript|"onclick/.test(data.stories[0].html), data.stories[0].html);
});

test('a request may change documents and evidence, and nothing else', () => {
  const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a]);
  const changed = edit => check(family((d, swap) => { git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'x'); edit(d, swap); }), { changesOnly: true }).errors;
  assert.deepEqual(changed((d, swap) => { swap('stories.md', 'lost', 'mislaid'); writeFileSync(join(d, 'evidence/A4-note.txt'), 'x'); writeFileSync(join(d, 'letters.md'), 'x'); }), []);
  for (const path of ['AGENTS.md', 'FORMAT.md', 'run.sh', 'evidence/page.html', '.gitignore', 'evidence/.hidden.txt'])
    assert.match(changed(d => writeFileSync(join(d, path), 'x\n')).join(), /can't change it/, path);
});

test('a view from one person has them, everyone above and the way down, and no word of anyone else', () => {
  const { data } = check(family((d, swap) => {
    swap('ancestors.csv', '1,Subject,Nora Example,,,,,,,living,high,Living.', '1,Subject,Nora Example,,,,,,,living,high,Close to Samuel.');
    swap('ancestors.csv', '1947.",,', '1947.",Ask Peter (A-2).,');
    swap('life.csv', '6,1950,"Santiago, Chile",Lived,', '6,1950,"Santiago, Chile",Lived,\n1,1980,"Santiago, Chile",Born,With Clara');
  }));
  const from = n => view(data, n), ids = v => v.people.map(p => p.n), of = (v, n) => v.people.find(p => p.n === n);
  assert.deepEqual(ids(from(6)), [1, 3, 6]);
  assert.deepEqual([from(3), from(2), from(1)].map(ids), [[1, 3, 6, 7], [1, 2, 4, 5], [1, 2, 3, 4, 5, 6, 7]]);
  for (const n of [3, 6]) assert.doesNotMatch(JSON.stringify(from(n)), /Peter|Samuel|Clara|bakery|sign\.txt/);
  assert.doesNotMatch(JSON.stringify(from(2)), /Jón|Elín|Stella|Akureyri/);
  assert.equal(of(from(6), 6).sum, of(data, 6).sum); assert.equal(from(6).crossings.length, 1);
  assert.deepEqual(of(from(6), 1).life, [[1980, 'Santiago, Chile', 'Born', '']]);
  assert.equal(from(2).stories.length, 1); assert.equal(from(4).stories.length, 0, 'the story also links to his wife');
  assert.equal(from(1).stories.length, 1); assert.equal(from(8), null);
});

test('a view that a line leaves, because cousins married, is refused', () => {
  const { data, errors } = check(family((d, swap) => swap('ancestors.csv', '7,Maternal grandmother,Wife of Jón Hallsson,,', '7,Maternal grandmother,Wife of Jón Hallsson,5,')));
  assert.deepEqual(errors, []); assert.equal(view(data, 3), null); assert.equal(view(data, 6).people.length, 3); assert.equal(view(data, 1).people.length, 7);
});

test('the page says when what it shows last changed, not the instructions beside it', () => {
  const dir = family(() => {}); assert.equal(lastChange(dir), undefined);
  const commit = date => { for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'x']]) execFileSync('git', ['-C', dir, ...args], { env: { ...process.env, GIT_COMMITTER_DATE: date } }); };
  commit('2020-01-02T03:04:05Z'); writeFileSync(join(dir, 'AGENTS.md'), 'x'); commit('2021-01-02T03:04:05Z');
  assert.equal(Date.parse(lastChange(dir)), Date.parse('2020-01-02T03:04:05Z'));
});

test('only what the page shows is served, and one family or view never opens another', async t => {
  const dir = family(d => writeFileSync(join(d, 'evidence/unlinked.txt'), 'x'));
  const server = createServer((req, res) => { const p = partsOf(req); return p ? serveFamily(req, res, dir, p.slice(1).join('/'), '<b>') : reply(res, 400); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const get = (path, headers = {}) => new Promise((done, fail) => request({ port: server.address().port, host: '127.0.0.1', path, headers }, res => {
    let body = ''; res.on('data', c => { body += c; }).on('end', () => done({ status: res.statusCode, headers: res.headers, body })); }).on('error', fail).end());
  assert.match((await get('/x/')).body, /<b><link/);
  for (const ok of ['family.json', 'evidence/sign.txt', 'app.js', 'world.json', 'a-3/', 'a-3/app.js', 'a-3/family.json', 'a-2/evidence/sign.txt']) assert.equal((await get(`/x/${ok}`)).status, 200, ok);
  for (const no of ['stories.md', 'ancestors.csv', 'FORMAT.md', '.git/config', 'evidence/unlinked.txt', 'evidence/', 'evidence',
    'a-3/evidence/sign.txt', 'a-3/stories.md', 'a-3/requests', 'a-3/a-2/family.json', 'a-99/family.json', 'a-0/family.json', 'a-03/family.json']) assert.equal((await get(`/x/${no}`)).status, 404, no);
  assert.deepEqual([(await get('/x/a-3')).status, (await get('/x/a-3')).headers.location], [302, 'a-3/']);
  assert.deepEqual(JSON.parse((await get('/x/a-3/family.json')).body).people.map(p => p.n), [1, 3, 6, 7]);
  for (const bad of ['/x/a-3/../family.json', '/x/a-3/%2e%2e/family.json', '/x/a-3/..%2ffamily.json', '/x/../y/stories.md', '/x/%2e%2e/y/', '/x/evidence%2fsign.txt', '/x/..%5cy', '/x/%', '//x/../y']) assert.equal((await get(bad)).status, 400, bad);
  for (const path of ['/x/family.json', '/x/evidence/sign.txt']) assert.equal((await get(path, { 'If-None-Match': (await get(path)).headers.etag })).status, 304);
  const part = await get('/x/evidence/sign.txt', { Range: 'bytes=0-5' });
  assert.deepEqual([part.status, part.body], [206, 'ALWAYS']);
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { check } from '../check.mjs';
import { partsOf, reply, serveFamily } from '../serve.mjs';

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

test('only published files are served, and one family never opens another', async t => {
  const dir = family(d => writeFileSync(join(d, 'evidence/unlinked.txt'), 'x'));
  const server = createServer((req, res) => { const p = partsOf(req); return p ? serveFamily(req, res, dir, p.slice(1).join('/'), '<b>') : reply(res, 400); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const get = (path, headers = {}) => new Promise((done, fail) => request({ port: server.address().port, host: '127.0.0.1', path, headers }, res => {
    let body = ''; res.on('data', c => { body += c; }).on('end', () => done({ status: res.statusCode, headers: res.headers, body })); }).on('error', fail).end());
  assert.match((await get('/x/')).body, /<b><link/);
  for (const ok of ['stories.md', 'ancestors.csv', 'borders.csv', 'evidence/sign.txt', 'app.js', 'world.json']) assert.equal((await get(`/x/${ok}`)).status, 200, ok);
  for (const no of ['FORMAT.md', '.git/config', 'evidence/unlinked.txt', 'evidence/', 'evidence']) assert.equal((await get(`/x/${no}`)).status, 404, no);
  for (const bad of ['/x/../y/stories.md', '/x/%2e%2e/y/', '/x/evidence%2fsign.txt', '/x/..%5cy', '/x/%', '//x/../y']) assert.equal((await get(bad)).status, 400, bad);
  const file = await get('/x/stories.md');
  assert.equal((await get('/x/stories.md', { 'If-None-Match': file.headers.etag })).status, 304);
  const part = await get('/x/evidence/sign.txt', { Range: 'bytes=0-5' });
  assert.deepEqual([part.status, part.body], [206, 'ALWAYS']);
});

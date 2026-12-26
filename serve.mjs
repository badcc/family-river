// Serves the app on top of each family's folder: /example/ is the page, and /example/family.json is all it draws. /example/a-4/ is the
// same page with only what may be seen from A-4. The family's own files are never served.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { read } from './src/read.js';
import { lastChange, readFamily } from './check.mjs';
import { view } from './view.mjs';

const DIST = fileURLToPath(new URL('dist/', import.meta.url)), APP = ['app.js', 'app.css', 'world.json'];
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/markdown', '.txt': 'text/plain',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mov': 'video/quicktime' };

export function reply(res, status, body = '', type = 'text/plain') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }).end(body);
}

function sendJson(req, res, data) {                           // the browser keeps its copy until something changes
  const body = JSON.stringify(data), etag = `"${createHash('sha256').update(body).digest('base64url')}"`; res.setHeader('ETag', etag);
  if (req.headers['if-none-match']?.includes(etag)) return res.writeHead(304).end();
  reply(res, 200, body, 'application/json');
}

/* The address asked for, in parts. A path with ".." in it is refused and never tidied up: whoever checks the login has seen
   the path as it was sent, so tidying it could open another family. */
export function partsOf(req) {
  let parts; try { parts = req.url.split(/[?#]/)[0].split('/').slice(1).map(decodeURIComponent); } catch { return null; }
  return req.url[0] !== '/' || parts.some(p => p === '.' || p === '..' || /[/\\\0]/.test(p)) ? null : parts;
}

/* The evidence that the page links to. Nothing else in the folder is published. */
const plain = t => t.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const evidenceOn = ({ people, stories, crossings }) => new Set([...people.map(p => p.bio || ''), ...[...stories, ...crossings].map(s => s.html)]
  .flatMap(html => [...html.matchAll(/href="(evidence\/[^"]+)"/g)].map(m => { const path = plain(m[1]); try { return decodeURI(path); } catch { return path; } })));

/* path is what follows the family's address. head is HTML to load before the app. */
export function serveFamily(req, res, folder, path, head = '') {
  const [, who, inside] = path.match(/^a-([1-9]\d*)(?:\/(.*))?$/) || [];
  if (who && inside === undefined) return res.writeHead(302, { Location: `a-${who}/` }).end();
  if (who) path = inside;
  if (!path) return reply(res, 200, readFileSync(join(DIST, 'index.html'), 'utf8').replace('<link', () => `${head}<link`), 'text/html');
  let file;
  if (APP.includes(path)) file = join(DIST, path);
  else if (path === 'family.json' || path.startsWith('evidence/')) {
    const { data: all, errors } = read(readFamily(folder)); if (!all) return reply(res, 500, errors.join('\n'));
    const data = who ? view(all, +who) : all; if (!data) return reply(res, 404, `There is no view from A-${who}.`);
    if (path === 'family.json') return sendJson(req, res, { ...data, updated: lastChange(folder) });
    if (evidenceOn(data).has(path)) file = join(folder, path);
  }
  if (!file || !existsSync(file)) return reply(res, 404, 'Not found');
  if (!APP.includes(path) && !realpathSync(file).startsWith(realpathSync(folder) + sep)) return reply(res, 404, 'Not found');

  const { size, mtimeMs } = statSync(file), etag = `"${size}-${Math.round(mtimeMs)}"`, type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { ETag: etag, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
  if (req.headers['if-none-match']?.includes(etag)) return res.writeHead(304, headers).end();
  headers['Content-Type'] = /^text|json/.test(type) ? `${type}; charset=utf-8` : type;
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/), from = range ? +range[1] : 0, to = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;   // Safari asks for recordings in parts
  if (from > to && size) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
  if (range) headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
  res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !size) return res.end();
  createReadStream(file, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
}

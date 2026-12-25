// Serves the app on top of each family's folder: /example/ is the page, and /example/stories.md is that family's file.
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NEEDED, OPTIONAL } from './src/read.js';
import { evidenceIn, readFamily } from './check.mjs';

const DIST = fileURLToPath(new URL('dist/', import.meta.url)), APP = ['app.js', 'app.css', 'world.json'], FILES = [...NEEDED, ...OPTIONAL];
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.md': 'text/markdown', '.txt': 'text/plain',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mov': 'video/quicktime' };

export function reply(res, status, body = '', type = 'text/plain') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }).end(body);
}

/* The address asked for, in parts. A path with ".." in it is refused and never tidied up: whoever checks the login has seen
   the path as it was sent, so tidying it could open another family. */
export function partsOf(req) {
  let parts; try { parts = req.url.split(/[?#]/)[0].split('/').slice(1).map(decodeURIComponent); } catch { return null; }
  return req.url[0] !== '/' || parts.some(p => p === '.' || p === '..' || /[/\\\0]/.test(p)) ? null : parts;
}

/* path is what follows the family's address. head is HTML to load before the app. */
export function serveFamily(req, res, folder, path, head = '') {
  if (!path) return reply(res, 200, readFileSync(join(DIST, 'index.html'), 'utf8').replace('<link', () => `${head}<link`), 'text/html');
  let file;
  if (APP.includes(path)) file = join(DIST, path);
  else if (FILES.includes(path) || (path.startsWith('evidence/') && evidenceIn(readFamily(folder)).has(path))) file = join(folder, path);   // nothing else in the folder is published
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

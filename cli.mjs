#!/usr/bin/env node
// family-river FOLDER...          opens one or more families in the browser
// family-river check FOLDER...    says what is wrong with their files, if anything
import { existsSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { check } from './check.mjs';
import { partsOf, reply, serveFamily } from './serve.mjs';

if (process.argv.length === 3 && ['gather', 'pack', 'finish', 'undo'].includes(process.argv[2])) {   // for the workflow on GitHub
  await (await import('./workflow.mjs'))[process.argv[2]](); process.exit();
}
const args = process.argv.slice(2), checking = args[0] === 'check', changesOnly = args.includes('--changes');
const folders = args.slice(checking ? 1 : 0).filter(a => a !== '--changes');
if (!folders.length || folders.some(f => f.startsWith('-'))) {
  console.log('family-river FOLDER...          open families in the browser\nfamily-river check FOLDER...    check their files (--changes: and that only documents changed)');
  process.exit(folders.length ? 1 : 0);
}
for (const f of folders) if (!existsSync(join(f, 'ancestors.csv'))) { console.error(`There is no ancestors.csv in ${f}`); process.exit(1); }

if (checking) {
  for (const f of folders) {
    const { errors, warnings, data } = check(f, { changesOnly });
    for (const w of warnings) console.log(`Note: ${w}`);
    for (const e of errors) console.log(`Problem: ${e}`);
    if (errors.length) process.exitCode = 1; else console.log(`${data.title}: ${data.people.length} people and ${data.stories.length} ${data.stories.length === 1 ? 'story' : 'stories'}, all fine`);
  }
} else {
  const families = new Map(folders.map(f => [basename(realpathSync(f)), f]));
  const server = createServer((req, res) => {
    const parts = partsOf(req); if (!parts) return reply(res, 400, 'Bad address');
    const [name, ...rest] = parts, folder = families.get(name);
    if (!name) return families.size === 1 ? res.writeHead(302, { Location: `/${encodeURIComponent([...families.keys()][0])}/` }).end()
      : reply(res, 200, `<!doctype html><title>Families</title><body style="font:20px Georgia;margin:3rem">${[...families.keys()].map(k => `<p><a href="/${encodeURIComponent(k)}/">${k.replace(/[&<]/g, '')}</a>`).join('')}`, 'text/html');
    if (!folder) return reply(res, 404, 'Not found');
    if (!rest.length) return res.writeHead(302, { Location: `/${encodeURIComponent(name)}/` }).end();
    serveFamily(req, res, folder, rest.join('/'));
  });
  const listen = port => server.listen(port, '127.0.0.1');
  let port = +process.env.PORT || 8000;
  server.on('error', e => { if (e.code !== 'EADDRINUSE' || port > 8050) throw e; listen(++port); });
  server.on('listening', () => console.log(`Open http://localhost:${port}/ (Ctrl-C to stop)`));
  listen(port);
}
